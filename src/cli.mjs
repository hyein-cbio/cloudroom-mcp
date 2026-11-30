import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { cliEnvironment } from './config.mjs';

export class GatewayError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'GatewayError';
    this.code = code;
    this.details = details;
  }
}

export function safeSlice(text, limit) {
  if (text.length <= limit) return text;
  let end = limit;
  if (end > 0) {
    const high = text.charCodeAt(end - 1);
    const low = text.charCodeAt(end);
    if (high >= 0xd800 && high <= 0xdbff && low >= 0xdc00 && low <= 0xdfff) end--;
  }
  return text.slice(0, end);
}

export function createCli(config) {
  const env = cliEnvironment(config);
  return function run(args, { signal, mutating = false } = {}) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        const timedOut = signal.reason?.name === 'TimeoutError';
        reject(new GatewayError(timedOut ? 'timeout' : 'cancelled',
          timedOut ? 'Request timed out before CLI launch' : 'Request cancelled before CLI launch',
          { outcome_unknown: false }));
        return;
      }
      const child = spawn(config.cliPath, args, {
        shell: false, env, cwd: homedir(), windowsHide: true,
        detached: process.platform !== 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const chunks = { stdout: [], stderr: [] };
      const sizes = { stdout: 0, stderr: 0 };
      let launched = Boolean(child.pid);
      let settled = false;
      let failure;
      function finish(fn, value) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        fn(value);
      }
      function terminate(code, message) {
        failure ??= new GatewayError(code, message, {
          outcome_unknown: mutating && launched,
          guidance: mutating ? 'Do not blindly retry. Inspect the thread/queue; for spawn reuse the same request_id and identical inputs.' : undefined,
        });
        // Kill only the short-lived CLI process group, never the remote agent.
        try {
          if (child.pid && process.platform !== 'win32') process.kill(-child.pid, 'SIGKILL');
          else child.kill('SIGKILL');
        } catch (error) {
          if (error.code !== 'ESRCH') child.kill('SIGKILL');
        }
      }
      const abort = () => {
        const timedOut = signal?.reason?.name === 'TimeoutError';
        terminate(timedOut ? 'timeout' : 'cancelled',
          timedOut ? 'CLI execution timed out; a remote submission may already have happened'
            : 'CLI call interrupted; a remote submission may already have happened');
      };
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted) abort();
      const timer = setTimeout(() => terminate('timeout', 'CLI execution timed out'), config.timeoutMs);
      child.once('spawn', () => { launched = true; });
      for (const stream of ['stdout', 'stderr']) {
        child[stream].on('data', chunk => {
          sizes[stream] += chunk.length;
          if (sizes[stream] > 1_048_576) terminate('output_limit', 'CLI output exceeded the 1 MiB per-stream limit');
          else chunks[stream].push(chunk);
        });
      }
      child.once('error', error => {
        failure ??= new GatewayError('cli_start_failed', 'Could not execute room-cli: ' + error.message, { outcome_unknown: launched && mutating });
        if (!launched) finish(reject, failure);
      });
      child.once('close', (code, exitSignal) => {
        if (failure) { finish(reject, failure); return; }
        const stdout = Buffer.concat(chunks.stdout).toString('utf8');
        const stderr = Buffer.concat(chunks.stderr).toString('utf8');
        if (code !== 0) {
          finish(reject, new GatewayError('cli_failed', safeSlice(stderr, 8_000) || 'room-cli exited unsuccessfully', {
            exit_code: code, signal: exitSignal, stderr_truncated: stderr.length > 8_000,
            // A failed transport can conceal a successful remote mutation. Never retry writes automatically.
            outcome_unknown: mutating,
          }));
          return;
        }
        try { finish(resolve, JSON.parse(stdout)); }
        catch {
          finish(reject, new GatewayError('invalid_cli_json', 'room-cli did not return valid JSON', { outcome_unknown: mutating }));
        }
      });
    });
  };
}

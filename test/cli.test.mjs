import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createCli, safeSlice } from '../src/cli.mjs';
import { tempConfig } from './helpers.mjs';

const fixture = fileURLToPath(new URL('./fixtures/room-cli.mjs', import.meta.url));
await chmod(fixture, 0o755);

test('CLI runner executes argv without a shell and strips inherited controller context', async t => {
  const config = await tempConfig(t, { CLOUDROOM_CLI_PATH: fixture });
  const old = {
    ROOM_CLI: process.env.ROOM_CLI,
    ROOM_THREAD_ID: process.env.ROOM_THREAD_ID,
    BB_AUTOMATION_RUN_ID: process.env.BB_AUTOMATION_RUN_ID,
    HERDR_ENV: process.env.HERDR_ENV,
  };
  process.env.ROOM_CLI = '/do/not/run';
  process.env.ROOM_THREAD_ID = 'thr_controller';
  process.env.BB_AUTOMATION_RUN_ID = 'auto_123';
  process.env.HERDR_ENV = '1';
  const run = createCli(config);
  for (const [key, value] of Object.entries(old)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  const prompt = '; $(touch /tmp/cloudroom-mcp-should-not-exist) \n --help';
  const result = await run(['test_echo', prompt]);
  assert.deepEqual(result.args, ['test_echo', prompt]);
  assert.deepEqual(result.env, { ROOM_SERVER_URL: 'http://127.0.0.1:39886' });
});

test('nonzero exits, malformed JSON and oversized output are explicit errors', async t => {
  const run = createCli(await tempConfig(t, { CLOUDROOM_CLI_PATH: fixture }));
  await assert.rejects(run(['test_failure'], { mutating: true }), error =>
    error.code === 'cli_failed' && error.details.exit_code === 7 && error.details.outcome_unknown === true &&
    error.details.stderr_truncated === false);
  await assert.rejects(run(['test_failure'], { mutating: false }), error =>
    error.code === 'cli_failed' && error.details.exit_code === 7 && error.details.outcome_unknown === false);
  await assert.rejects(run(['test_empty_failure']), error =>
    error.code === 'cli_failed' && error.message === 'room-cli exited unsuccessfully' &&
    error.details.exit_code === 3 && error.details.stderr_truncated === false);
  await assert.rejects(run(['test_long_stderr']), error =>
    error.code === 'cli_failed' && error.message.length === 8_000 &&
    error.details.exit_code === 2 && error.details.stderr_truncated === true);
  await assert.rejects(run(['test_sigkill'], { mutating: true }), error =>
    error.code === 'cli_failed' && error.details.exit_code === null &&
    error.details.signal === 'SIGKILL' && error.details.outcome_unknown === true);
  await assert.rejects(run(['test_bad_json']), error =>
    error.code === 'invalid_cli_json' && error.details.outcome_unknown === false);
  await assert.rejects(run(['test_bad_json'], { mutating: true }), error =>
    error.code === 'invalid_cli_json' && error.details.outcome_unknown === true);
  await assert.rejects(run(['test_big_output']), error =>
    error.code === 'output_limit' && error.details.outcome_unknown === false);
  await assert.rejects(run(['test_big_stderr'], { mutating: true }), error =>
    error.code === 'output_limit' && error.details.outcome_unknown === true &&
    typeof error.details.guidance === 'string');
});

test('timeouts and cancellation terminate only the CLI and flag ambiguous writes', async t => {
  const run = createCli(await tempConfig(t, { CLOUDROOM_CLI_PATH: fixture, CLOUDROOM_TIMEOUT_MS: '150' }));
  await assert.rejects(run(['test_hang'], { mutating: true }), error =>
    error.code === 'timeout' && error.details.outcome_unknown === true && typeof error.details.guidance === 'string');
  await assert.rejects(run(['test_hang'], { mutating: false }), error =>
    error.code === 'timeout' && error.details.outcome_unknown === false && error.details.guidance === undefined);
  await assert.rejects(run(['test_hang'], { signal: AbortSignal.timeout(50), mutating: true }), error =>
    error.code === 'timeout' && error.details.outcome_unknown === true);
  const controller = new AbortController();
  const pending = run(['test_hang'], { signal: controller.signal, mutating: true });
  setTimeout(() => controller.abort(), 50);
  await assert.rejects(pending, error =>
    error.code === 'cancelled' && error.details.outcome_unknown === true);
  await assert.rejects(run(['test_echo'], { signal: AbortSignal.abort() }), error =>
    error.code === 'cancelled' && error.details.outcome_unknown === false);
  await assert.rejects(run(['test_echo'], { signal: AbortSignal.abort(new DOMException('timed out', 'TimeoutError')) }), error =>
    error.code === 'timeout' && error.details.outcome_unknown === false);
});

test('safeSlice preserves UTF-16 surrogate pairs across truncation boundaries', () => {
  assert.equal(safeSlice('a😀b', 2), 'a');
  assert.equal(safeSlice('a😀b', 3), 'a😀');
  assert.equal(safeSlice('😀', 1), '');
  assert.equal(safeSlice('plain', 10), 'plain');
});

test('missing executable is a start failure, not a successful/unknown remote submission', async t => {
  const run = createCli(await tempConfig(t, { CLOUDROOM_CLI_PATH: '/nonexistent/room-cli' }));
  await assert.rejects(run(['thread', 'spawn'], { mutating: true }), error =>
    error.code === 'cli_start_failed' && error.details.outcome_unknown === false);
});

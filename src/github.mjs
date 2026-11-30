import { GatewayError, safeSlice } from './cli.mjs';
import { githubRepo, projectId, PERSONAL_PROJECT_ID } from './schemas.mjs';

// This is an internal Cloudroom app endpoint, not a GitHub API or a room-cli command.
export const GITHUB_REGISTRATION_PATH = '/api/v1/cloudroom/account/repo-suggestions/github';

export function repositoryFromRemote(remote) {
  if (typeof remote !== 'string') return null;
  const trimmed = remote.trim();
  let slug;
  const ssh = /^git@github\.com:(.+)$/i.exec(trimmed);
  if (ssh) slug = ssh[1].replace(/\/$/, '');
  else {
    let url;
    try { url = new URL(trimmed); } catch { return null; }
    const isHttps = url.protocol === 'https:' && !url.username && !url.password && !url.port;
    const isSsh = url.protocol === 'ssh:' && url.username === 'git' && !url.password && (!url.port || url.port === '22');
    if ((!isHttps && !isSsh) || url.hostname !== 'github.com' ||
        url.search || url.hash) return null;
    slug = url.pathname.slice(1).replace(/\/$/, '');
  }
  const parsed = githubRepo.safeParse(slug.replace(/\.git$/i, ''));
  return parsed.success ? parsed.data : null;
}

async function boundedBody(response) {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 65_536) {
        await reader.cancel();
        throw new GatewayError('github_response_limit', 'GitHub project registration response exceeded 64 KiB', { outcome_unknown: true });
      }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks).toString('utf8');
}

export function createGithubRegistration(config, fetchImpl = globalThis.fetch) {
  return async function register(repo, { signal } = {}) {
    repo = githubRepo.parse(repo);
    let requestSignal = signal;
    try {
      if (signal?.aborted) {
        const timedOut = signal.reason?.name === 'TimeoutError';
        throw new GatewayError(timedOut ? 'timeout' : 'cancelled',
          timedOut ? 'Timed out before GitHub project registration' : 'Cancelled before GitHub project registration',
          { outcome_unknown: false });
      }
      const deadline = AbortSignal.timeout(config.timeoutMs);
      requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
      const response = await fetchImpl(config.serverUrl + GITHUB_REGISTRATION_PATH, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ repo }), signal: requestSignal, redirect: 'error', credentials: 'omit',
      });
      const body = await boundedBody(response);
      if (response.status === 401) {
        let rejection;
        try { rejection = JSON.parse(body); } catch { /* Non-JSON failures keep the generic HTTP error. */ }
        if (rejection?.code === 'caller_proof_required') {
          throw new GatewayError('github_registration_requires_approval',
            'Cloudroom refused GitHub registration because host caller approval is required. No retry or fallback was attempted.',
            { http_status: 401, outcome_unknown: true,
              guidance: 'Register the repository in the trusted Cloudroom app yourself, then inspect projects before resubmitting the same spawn UUID and inputs. This adapter does not supply caller proof or bypass sandbox access controls.' });
        }
      }
      if (!response.ok) {
        throw new GatewayError('github_registration_failed',
          'Cloudroom GitHub registration returned HTTP ' + response.status + ': ' + safeSlice(body, 2_000),
          { http_status: response.status, outcome_unknown: true });
      }
      let data;
      try { data = JSON.parse(body); }
      catch { throw new GatewayError('invalid_github_response', 'GitHub registration did not return JSON', { outcome_unknown: true }); }
      if (!projectId.safeParse(data?.projectId).success || data.projectId === PERSONAL_PROJECT_ID) {
        throw new GatewayError('invalid_github_response', 'GitHub registration returned an invalid project ID', { outcome_unknown: true });
      }
      return data.projectId;
    } catch (error) {
      const failure = error instanceof GatewayError ? error : new GatewayError(
        requestSignal.aborted ? (requestSignal.reason?.name === 'TimeoutError' ? 'timeout' : 'cancelled') : 'github_registration_failed',
        'Cloudroom GitHub registration failed: ' + error.message, { outcome_unknown: true });
      failure.details = {
        ...failure.details, phase: 'repository_registration', github_repo: repo,
        ...(failure.details.outcome_unknown === false ? {} : {
          guidance: failure.details.guidance ?? 'No automatic retry. Inspect Cloudroom projects before resubmitting an uncertain registration. No local checkout fallback.',
        }),
      };
      throw failure;
    }
  };
}

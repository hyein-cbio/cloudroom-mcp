import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkExecutable, loadConfig, cliEnvironment } from '../src/config.mjs';
import { branch, githubRepo, reasoningLevel, schemas } from '../src/schemas.mjs';

test('Personal is the default; no repository or branch configuration is required', () => {
  const defaults = loadConfig({});
  assert.equal(defaults.githubRepo, null);
  assert.deepEqual([...defaults.allowedGithubRepos], []);
  assert.equal(loadConfig({ CLOUDROOM_GITHUB_REPO: '   ' }).githubRepo, null);
  assert.equal(loadConfig({ CLOUDROOM_DEFAULT_BASE_BRANCH: '' }).defaults.base_branch, null);
  assert.deepEqual(defaults.defaults, {
    machine: 'cloud', base_branch: null, provider: 'pi',
    model: 'openai/gpt-6.2-sol', reasoning_level: 'high',
  });
  assert.throws(() => loadConfig({ CLOUDROOM_CLI_PATH: 'room-cli' }));
  assert.throws(() => loadConfig({ CLOUDROOM_SERVER_URL: 'http://example.com' }));
  assert.throws(() => loadConfig({ CLOUDROOM_SERVER_URL: 'http://user:pass@localhost' }));
  assert.throws(() => loadConfig({ CLOUDROOM_TIMEOUT_MS: 'NaN' }));
});

test('unset, empty and whitespace-only lock directories use the default path', () => {
  const expected = join(homedir(), '.local/state/cloudroom-mcp/locks');
  assert.equal(loadConfig({}).lockDir, expected);
  for (const value of ['', '   ', '\t\n']) {
    assert.equal(loadConfig({ CLOUDROOM_LOCK_DIR: value }).lockDir, expected);
  }
});

test('lock directories are trimmed before validation and use', () => {
  const path = join(tmpdir(), 'cloudroom-mcp-custom-locks');
  assert.equal(loadConfig({ CLOUDROOM_LOCK_DIR: path }).lockDir, path);
  assert.equal(loadConfig({ CLOUDROOM_LOCK_DIR: ` \t${path}\n ` }).lockDir, path);
});

test('relative lock directories are rejected after trimming', () => {
  for (const value of ['locks', './locks', '../locks', '  locks  ', '/tmp/bad\0lock']) {
    assert.throws(() => loadConfig({ CLOUDROOM_LOCK_DIR: value }), /CLOUDROOM_LOCK_DIR must be an absolute path/);
  }
  assert.throws(() => loadConfig({ CLOUDROOM_CLI_PATH: '/usr/bin/room\0cli' }), /CLOUDROOM_CLI_PATH must be an absolute executable path/);
});

test('repository defaults and allowlist use canonical GitHub owner/repository identifiers only', () => {
  const config = loadConfig({
    CLOUDROOM_GITHUB_REPO: 'Owner/Test', CLOUDROOM_ALLOWED_GITHUB_REPOS: 'owner/Other, owner/third',
    CLOUDROOM_DEFAULT_PROVIDER: 'codex', CLOUDROOM_DEFAULT_MODEL: 'gpt-6.1-sol',
    CLOUDROOM_DEFAULT_REASONING_LEVEL: 'xhigh', CLOUDROOM_DEFAULT_BASE_BRANCH: 'feature/cloud',
    CLOUDROOM_SERVER_URL: 'http://localhost:39886',
  });
  assert.equal(config.githubRepo, 'owner/test');
  assert.equal(config.defaults.provider, 'codex');
  assert.equal(config.defaults.base_branch, 'feature/cloud');
  assert.deepEqual([...config.allowedGithubRepos], ['owner/test', 'owner/other', 'owner/third']);
  const clean = cliEnvironment(config, {
    HOME: '/home/test', PATH: '/bin', ROOM_CLI: '/evil', ROOM_CLI_REEXEC: '1',
    ROOM_SERVER_URL: 'http://evil', ROOM_THREAD_ID: 'thr_controller',
    ROOM_PROJECT_ID: 'proj_controller', BB_AUTOMATION_RUN_ID: 'link-me', HERDR_ENV: '1',
  });
  assert.deepEqual(clean, { HOME: '/home/test', PATH: '/bin', ROOM_SERVER_URL: 'http://localhost:39886' });
});

test('legacy project ID configuration is rejected instead of silently changing scope', () => {
  assert.throws(() => loadConfig({ CLOUDROOM_PROJECT_ID: 'proj_test' }), /no longer supported/);
  assert.throws(() => loadConfig({ CLOUDROOM_ALLOWED_PROJECT_IDS: 'proj_test' }), /no longer supported/);
  assert.throws(() => loadConfig({ CLOUDROOM_GITHUB_REPO: 'https://github.com/owner/test.git' }));
  assert.throws(() => loadConfig({ CLOUDROOM_ALLOWED_GITHUB_REPOS: '/local/repo' }));
});

test('GitHub identifiers reject URLs, local paths, IDs, names, suffixes and ambiguous segments', () => {
  for (const value of [
    'https://github.com/owner/repo', 'git@github.com:owner/repo.git', '/home/user/repo',
    './repo', '../repo', 'C:\\repo', 'proj_test', 'repo', 'owner/repo.git',
    'owner/.', 'owner/..', '-owner/repo', 'owner/repo/extra', 'owner/repo?x=1', 'owner/repo#main', ' owner/repo ',
  ]) assert.equal(githubRepo.safeParse(value).success, false, value);
  assert.equal(githubRepo.parse('Owner/Repository'), 'owner/repository');
});

test('strict tool schemas reject project selectors and unsupported flags', () => {
  const base = { prompt: 'hello', request_id: '7de7f6e0-8149-4a5b-b9c5-8b06882ab320' };
  for (const patch of [
    { project: 'proj_test' }, { project_id: 'proj_test' }, { name: 'test' }, { root: '/tmp/repo' },
    { github_repo: 'https://github.com/owner/repo.git' },
    { machine: 'local' }, { provider: '--help' }, { model: '--help' }, { prompt: '   ' },
    { prompt: 'x\0y' }, { request_id: 'not-a-uuid' }, { arbitrary_flags: '--yes' },
    { base_branch: '../secret' }, { base_branch: 'main; rm -rf /' }, { base_branch: 'main~1' },
    { prompt: '한'.repeat(20_000) },
  ]) assert.equal(schemas.thread_spawn.safeParse({ ...base, ...patch }).success, false, JSON.stringify(patch).slice(0, 150));
  assert(schemas.thread_spawn.safeParse({ ...base, github_repo: 'owner/repo', prompt: '--help', base_branch: 'feature/safe' }).success);
  assert(schemas.thread_spawn.safeParse({ ...base, provider: 'pi', model: 'openai-codex/gpt-6.1-sol' }).success);
  assert.equal(schemas.thread_get.safeParse({ thread_id: 'thr_test', event_limit: 101 }).success, false);
});

test('spawn title validation permits leading dashes while retaining text limits', () => {
  const base = { prompt: 'hello', request_id: '7de7f6e0-8149-4a5b-b9c5-8b06882ab320' };
  for (const title of ['--machine=local', '-lead', '-', '- TODO', '--help 사용법', 'note --machine=local', 'x'.repeat(200)]) {
    assert.equal(schemas.thread_spawn.parse({ ...base, title: `  ${title}  ` }).title, title);
  }
  for (const title of ['', '   ', 'x'.repeat(201), 'x\0y', 'x\ny', 'x\ty', 'x\x7fy']) {
    assert.equal(schemas.thread_spawn.safeParse({ ...base, title }).success, false, JSON.stringify(title));
  }
});

test('server URL accepts loopback HTTP origins only and rejects credentials, paths, queries and hashes', () => {
  for (const url of ['http://127.0.0.1:39886', 'http://localhost:39886', 'http://[::1]:39886', 'http://127.0.0.1:8080/']) {
    assert.equal(loadConfig({ CLOUDROOM_SERVER_URL: url }).serverUrl, new URL(url).origin);
  }
  for (const url of [
    'https://127.0.0.1:39886', 'http://127.0.0.1:39886/api', 'http://127.0.0.1:39886/?a=1',
    'http://127.0.0.1:39886/#frag', 'http://user@localhost:39886', 'http://user:pass@127.0.0.1:39886',
    'http://127.0.0.1.evil.test:39886', 'not-a-url',
  ]) {
    assert.throws(() => loadConfig({ CLOUDROOM_SERVER_URL: url }), /loopback HTTP origin|Invalid URL/, url);
  }
});

test('timeout boundaries, allowlist deduplication and blank legacy vars are handled cleanly', () => {
  assert.equal(loadConfig({ CLOUDROOM_TIMEOUT_MS: '100' }).timeoutMs, 100);
  assert.equal(loadConfig({ CLOUDROOM_TIMEOUT_MS: '120000' }).timeoutMs, 120_000);
  for (const value of ['99', '120001', '100.5', '0', '-1', 'Infinity']) {
    assert.throws(() => loadConfig({ CLOUDROOM_TIMEOUT_MS: value }), /CLOUDROOM_TIMEOUT_MS/, value);
  }
  const deduped = loadConfig({
    CLOUDROOM_GITHUB_REPO: 'Owner/Repo',
    CLOUDROOM_ALLOWED_GITHUB_REPOS: ' , owner/repo , OWNER/Second , , ',
    CLOUDROOM_PROJECT_ID: '   ',
    CLOUDROOM_ALLOWED_PROJECT_IDS: '',
  });
  assert.deepEqual([...deduped.allowedGithubRepos], ['owner/repo', 'owner/second']);

  // Blank or whitespace-only optional env vars consistently fall back to defaults
  const blankDefaults = loadConfig({
    CLOUDROOM_CLI_PATH: '   ',
    CLOUDROOM_SERVER_URL: '  ',
    CLOUDROOM_TIMEOUT_MS: '  ',
    CLOUDROOM_DEFAULT_PROVIDER: '',
    CLOUDROOM_DEFAULT_MODEL: '  ',
    CLOUDROOM_DEFAULT_REASONING_LEVEL: '\t',
  });
  assert.deepEqual(blankDefaults, loadConfig({}));
  assert.equal(loadConfig({ CLOUDROOM_CLI_PATH: '  /usr/local/bin/room-cli  ' }).cliPath, '/usr/local/bin/room-cli');
  assert.equal(loadConfig({ CLOUDROOM_SERVER_URL: '  http://localhost:39886  ' }).serverUrl, 'http://localhost:39886');
  assert.equal(loadConfig({ CLOUDROOM_TIMEOUT_MS: ' 250 ' }).timeoutMs, 250);
});

test('checkExecutable verifies executable permissions and rejects missing or non-executable files', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'cloudroom-exec-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const execFile = join(dir, 'room-cli');
  const plainFile = join(dir, 'not-exec');
  await writeFile(execFile, '#!/bin/sh\n');
  await chmod(execFile, 0o755);
  await writeFile(plainFile, 'text\n');
  await chmod(plainFile, 0o644);
  await checkExecutable(loadConfig({ CLOUDROOM_CLI_PATH: execFile }));
  await assert.rejects(checkExecutable(loadConfig({ CLOUDROOM_CLI_PATH: plainFile })));
  await assert.rejects(checkExecutable(loadConfig({ CLOUDROOM_CLI_PATH: join(dir, 'missing') })));
});

test('branch, reasoning, prompt byte-limit and thread tool schemas enforce strict bounds', () => {
  for (const ref of ['main', 'feature/cloud-1', 'release/v1.0.0', 'a/b/c']) {
    assert.equal(branch.parse(ref), ref);
  }
  for (const bad of [
    '', '@', 'main@{0}', 'a..b', 'a.lock', 'a/.hidden', 'a//b', '.lead', '-lead',
    'trail/', 'trail.', 'a~1', 'a^2', 'a:b', 'a?b', 'a*b', 'a[0]', 'a\\b', 'a\nb', 'x'.repeat(257),
  ]) {
    assert.equal(branch.safeParse(bad).success, false, JSON.stringify(bad));
  }
  for (const level of ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'ultracode']) {
    assert.equal(reasoningLevel.parse(level), level);
  }
  assert.equal(reasoningLevel.safeParse('extreme').success, false);
  const base = { request_id: '7de7f6e0-8149-4a5b-b9c5-8b06882ab320' };
  assert(schemas.thread_spawn.safeParse({ ...base, prompt: 'a'.repeat(48_000) }).success);
  assert.equal(schemas.thread_spawn.safeParse({ ...base, prompt: 'a'.repeat(48_001) }).success, false);
  assert(schemas.thread_spawn.safeParse({ ...base, prompt: '한'.repeat(16_000) }).success);
  assert.equal(schemas.thread_spawn.safeParse({ ...base, prompt: '한'.repeat(16_001) }).success, false);
  for (const mode of ['queue', 'steer', 'auto']) {
    assert(schemas.thread_tell.safeParse({ thread_id: 'thr_ok', prompt: 'hi', mode }).success);
  }
  assert.equal(schemas.thread_tell.safeParse({ thread_id: 'thr_ok', prompt: 'hi', mode: 'force' }).success, false);
  assert.equal(schemas.thread_tell.safeParse({ thread_id: 'bad_id', prompt: 'hi' }).success, false);
  assert.equal(schemas.thread_tell.safeParse({ thread_id: 'thr_' + 'a'.repeat(125), prompt: 'hi' }).success, false);
  assert.equal(schemas.thread_tell.safeParse({ thread_id: 'thr_ok', prompt: 'hi', extra: 1 }).success, false);
  assert(schemas.thread_get.safeParse({ thread_id: 'thr_ok', after_seq: 0, event_limit: 1 }).success);
  assert(schemas.thread_get.safeParse({ thread_id: 'thr_ok', after_seq: 10, event_limit: 100 }).success);
  assert.equal(schemas.thread_get.safeParse({ thread_id: 'thr_ok', after_seq: -1 }).success, false);
  assert.equal(schemas.thread_get.safeParse({ thread_id: 'thr_ok', after_seq: 1.5 }).success, false);
  assert.equal(schemas.thread_get.safeParse({ thread_id: 'thr_ok', event_limit: 0 }).success, false);
  assert.equal(schemas.thread_stop.safeParse({ thread_id: 'bad' }).success, false);
  assert.equal(schemas.thread_stop.safeParse({ thread_id: 'thr_ok', force: true }).success, false);
});

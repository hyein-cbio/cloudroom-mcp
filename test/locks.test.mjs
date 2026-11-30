import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { GatewayError } from '../src/cli.mjs';
import { createLocks } from '../src/locks.mjs';
import { tempConfig } from './helpers.mjs';

test('independent controllers cannot mutate the same thread concurrently; failures release the lock', async t => {
  const config = await tempConfig(t);
  const first = createLocks(config);
  const second = createLocks(config);
  let entered;
  const ready = new Promise(resolve => { entered = resolve; });
  let release;
  const blocked = new Promise(resolve => { release = resolve; });
  const running = first('thread:thr_test', async () => { entered(); await blocked; });
  await ready;
  await assert.rejects(second('thread:thr_test', () => assert.fail('Must not enter')), { code: 'operation_locked' });
  assert.equal((await readdir(config.lockDir)).length, 1);
  release();
  await running;
  await assert.rejects(second('thread:thr_test', () => { throw new Error('test error'); }), /test error/);
  assert.deepEqual(await readdir(config.lockDir), []);
  assert.equal(await first('thread:thr_test', () => 'ok'), 'ok');
});

test('missing lock during cleanup does not replace a successful remote operation result', async t => {
  const config = await tempConfig(t);
  const withLock = createLocks(config);
  const accepted = { delivery: 'sent', thread_id: 'thr_test' };
  const result = await withLock('thread:thr_test', async () => {
    const [name] = await readdir(config.lockDir);
    await unlink(join(config.lockDir, name));
    return accepted;
  });
  assert.strictEqual(result, accepted);
  assert.deepEqual(await readdir(config.lockDir), []);
});

test('missing lock during cleanup preserves the original error and uncertain outcome', async t => {
  const config = await tempConfig(t);
  const withLock = createLocks(config);
  const failure = new GatewayError('timeout', 'Submission may have been accepted', { outcome_unknown: true });
  await assert.rejects(withLock('thread:thr_test', async () => {
    const [name] = await readdir(config.lockDir);
    await unlink(join(config.lockDir, name));
    throw failure;
  }), error => error === failure && error.details.outcome_unknown === true);
});

test('failed lock removal preserves the result while the leftover lock fails closed', async t => {
  const config = await tempConfig(t);
  const withLock = createLocks(config);
  const result = await withLock('thread:thr_test', async () => {
    const [name] = await readdir(config.lockDir);
    const path = join(config.lockDir, name);
    await unlink(path);
    await mkdir(path);
    return 'accepted';
  });
  assert.equal(result, 'accepted');
  await assert.rejects(withLock('thread:thr_test', () => assert.fail('Must not enter')), { code: 'operation_locked' });
});

test('lock files record diagnostics and scope locks by key and server URL', async t => {
  const configA = await tempConfig(t, { CLOUDROOM_SERVER_URL: 'http://127.0.0.1:39886' });
  const configB = { ...configA, serverUrl: 'http://127.0.0.1:39887' };
  const locksA = createLocks(configA);
  const locksB = createLocks(configB);
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  let entered;
  const ready = new Promise(resolve => { entered = resolve; });
  const running = locksA('thread:thr_one', async () => { entered(); await hold; return 'a'; });
  await ready;
  try {
    const [fileName] = await readdir(configA.lockDir);
    const lockPath = join(configA.lockDir, fileName);
    const meta = JSON.parse(await readFile(lockPath, 'utf8'));
    assert.equal(meta.pid, process.pid);
    assert.equal(meta.key, 'thread:thr_one');
    assert.equal(meta.server_url, 'http://127.0.0.1:39886');
    assert(!Number.isNaN(Date.parse(meta.created_at)));

    await assert.rejects(locksA('thread:thr_one', () => assert.fail('Must not enter')), error =>
      error.code === 'operation_locked' && error.details.lock_path === lockPath && error.details.outcome_unknown === false);
    // Equivalent loopback aliases on the same port must share the lock
    for (const alias of ['http://localhost:39886', 'http://[::1]:39886']) {
      const aliasLock = createLocks({ ...configA, serverUrl: alias });
      await assert.rejects(aliasLock('thread:thr_one', () => assert.fail('Must not enter')), { code: 'operation_locked' });
    }
    assert.equal(await locksA('thread:thr_two', () => 'other-key'), 'other-key');
    assert.equal(await locksB('thread:thr_one', () => 'other-server'), 'other-server');
  } finally {
    release();
  }
  assert.equal(await running, 'a');
});

test('non-EEXIST lock filesystem errors propagate instead of reporting operation_locked', async t => {
  const config = await tempConfig(t);
  const notADir = join(config.lockDir, 'regular-file');
  await writeFile(notADir, 'not a directory\n');
  const withLock = createLocks({ ...config, lockDir: notADir });
  await assert.rejects(withLock('thread:thr_test', () => 'never'), error => error.code !== 'operation_locked');
});

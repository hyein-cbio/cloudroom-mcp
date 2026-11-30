import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createService } from '../src/service.mjs';
import { GatewayError } from '../src/cli.mjs';
import { tempConfig, fakeCli, info, threadCalls } from './helpers.mjs';

test('spawn forces Cloud and explicit Pi defaults, omitting an unconfigured branch', async t => {
  const config = await tempConfig(t);
  const cli = fakeCli();
  const service = createService(config, cli.run);
  const request_id = randomUUID();
  const result = await service.call('thread_spawn', { request_id, prompt: '--help; $(touch /tmp/not-run)' });
  const args = threadCalls(cli)[0].args;
  assert.deepEqual(args.slice(0, 12), ['thread', 'spawn', '--machine', 'cloud', '--project', 'proj_test',
    '--provider', 'pi', '--model', 'openai/gpt-6.2-sol', '--reasoning-level', 'high']);
  assert(!args.includes('--base-branch'));
  assert.equal(result.requested_execution.base_branch, null);
  assert(args.includes('--prompt=--help; $(touch /tmp/not-run)'));
  assert(args.includes(request_id));
  assert.equal(result.request_id, request_id);
  assert.equal(result.completion_verified, false);
});

test('spawn binds option-like titles to --title= without changing Cloud argv', async t => {
  const config = await tempConfig(t);
  const cli = fakeCli();
  const service = createService(config, cli.run);
  for (const title of [
    '--machine=local', '-machine', '-', '- TODO', '--help 사용법',
    '--title=--machine=local', 'note --machine=local', 'note "quoted" = --machine=local',
  ]) {
    const request_id = randomUUID();
    await service.call('thread_spawn', { request_id, prompt: 'hi', title: `  ${title}  ` });
    const args = threadCalls(cli).filter(call => call.args[1] === 'spawn').at(-1).args;
    assert.deepEqual(args, [
      'thread', 'spawn', '--machine', 'cloud', '--project', 'proj_test',
      '--provider', 'pi', '--model', 'openai/gpt-6.2-sol', '--reasoning-level', 'high',
      '--request-id', request_id, '--prompt=hi', '--json', '--title=' + title,
    ]);
    assert.equal(args.includes('--title'), false);
    assert.equal(args.includes('--machine=local'), false);
    assert.equal(args.includes(title), false);
  }
});

test('spawn accepts explicit option overrides only for allowlisted GitHub repositories', async t => {
  const config = await tempConfig(t, { CLOUDROOM_ALLOWED_GITHUB_REPOS: 'owner/other' });
  const cli = fakeCli(info({ thread: { ...info().thread, projectId: 'proj_other' } }));
  const service = createService(config, cli.run);
  const result = await service.call('thread_spawn', {
    request_id: randomUUID(), prompt: 'hi', github_repo: 'owner/other', provider: 'codex',
    model: 'gpt-6.1-sol', reasoning_level: 'xhigh', base_branch: 'feature/x', title: 'Title',
  });
  assert.equal(result.requested_execution.provider, 'codex');
  assert(threadCalls(cli)[0].args.includes('feature/x'));
  const before = cli.calls.length;
  await assert.rejects(service.call('thread_spawn', { request_id: randomUUID(), prompt: 'hi', github_repo: 'outsider/denied' }), { code: 'repository_not_allowed' });
  assert.equal(cli.calls.length, before);
});

test('tell switches an idle Devin thread to the Pi defaults and verifies them before sending', async t => {
  const cli = fakeCli(info({
    thread: { ...info().thread, providerId: 'acp-devin' },
    execution: { model: 'gpt-6-1-sol-high', reasoningLevel: 'high' },
  }));
  const service = createService(await tempConfig(t), cli.run);
  const result = await service.call('thread_tell', { thread_id: 'thr_test', prompt: '--help' });
  const calls = threadCalls(cli);
  assert.deepEqual(calls.map(call => call.args[1]), ['show', 'interactions', 'update', 'show', 'tell']);
  assert.deepEqual(calls[2].args, ['thread', 'update', 'thr_test', '--model', 'openai/gpt-6.2-sol',
    '--reasoning-level', 'high', '--json', '--provider', 'pi']);
  assert.deepEqual(cli.calls.at(-1).args, ['thread', 'tell', 'thr_test', '--model', 'openai/gpt-6.2-sol',
    '--reasoning-level', 'high', '--mode', 'queue', '--json', '--', '--help']);
  assert.equal(result.settings_updated, true);
  assert.equal(result.native_session_may_have_changed, true);
});

test('tell does not update matching settings and permits steer on a busy matching thread', async t => {
  const cli = fakeCli(info({ thread: { ...info().thread, status: 'active' } }));
  const service = createService(await tempConfig(t), cli.run);
  await service.call('thread_tell', { thread_id: 'thr_test', prompt: 'hi', mode: 'steer' });
  assert.deepEqual(threadCalls(cli).map(call => call.args[1]), ['show', 'tell']);
  assert(threadCalls(cli)[1].args.includes('steer'));
});

test('tell can explicitly switch provider, but never while busy, queued or awaiting interaction', async t => {
  const config = await tempConfig(t);
  const cli = fakeCli();
  const service = createService(config, cli.run);
  await service.call('thread_tell', { thread_id: 'thr_test', prompt: 'hi', provider: 'codex', model: 'gpt-6.1-sol', reasoning_level: 'xhigh' });
  assert(cli.calls.find(call => call.args[1] === 'update').args.includes('--provider'));
  for (const state of [
    info({ thread: { ...info().thread, status: 'active' } }),
    info({ queuedMessageCount: 1 }),
    info({ thread: { ...info().thread, hasPendingInteraction: true } }),
  ]) {
    const other = fakeCli(state);
    await assert.rejects(createService(config, other.run).call('thread_tell', {
      thread_id: 'thr_test', prompt: 'hi', model: 'different',
    }), { code: 'settings_change_blocked' });
    assert.deepEqual(threadCalls(other).map(call => call.args[1]), ['show']);
  }
});

test('thread tools reject Local and unallowlisted repository threads before any further thread command', async t => {
  const config = await tempConfig(t);
  for (const thread of [
    { ...info().thread, executionTarget: 'local' },
    { ...info().thread, projectId: 'proj_other' },
    { ...info().thread, id: 'thr_wrong' },
  ]) for (const tool of ['thread_tell', 'thread_get', 'thread_stop']) {
    const cli = fakeCli(info({ thread }));
    await assert.rejects(createService(config, cli.run).call(tool, {
      thread_id: 'thr_test', ...(tool === 'thread_tell' ? { prompt: 'hello' } : {}),
    }));
    assert.equal(threadCalls(cli).length, 1);
  }
});

test('tell fails closed on unverifiable updates without delivering a message', async t => {
  const config = await tempConfig(t);
  const cli = fakeCli(info({ execution: { model: 'medium', reasoningLevel: 'medium' } }));
  const run = (args, opts) => args[1] === 'update' ? Promise.resolve({}) : cli.run(args, opts);
  await assert.rejects(createService(config, run).call('thread_tell', { thread_id: 'thr_test', prompt: 'hi' }), error => {
    assert.equal(error.code, 'settings_mismatch');
    assert.equal(error.details.settings_updated, true);
    assert.equal(error.details.phase, 'settings_verification');
    return true;
  });
  assert(!cli.calls.some(call => call.args[1] === 'tell'));
});

test('write errors are never automatically retried; request ID and partial settings are retained', async t => {
  const config = await tempConfig(t);
  let calls = 0;
  const request_id = randomUUID();
  const creationCli = fakeCli();
  await assert.rejects(createService(config, async (args, options) => {
    if (args[0] === 'thread' && args[1] === 'spawn') {
      calls++;
      throw new GatewayError('timeout', 'timeout', { outcome_unknown: true });
    }
    return creationCli.run(args, options);
  }).call('thread_spawn', { prompt: 'hello', request_id }), error => {
    assert.equal(error.details.request_id, request_id);
    assert.equal(error.details.outcome_unknown, true);
    return true;
  });
  assert.equal(calls, 1);
  const cli = fakeCli(info({ execution: { model: 'medium', reasoningLevel: 'medium' } }));
  let sends = 0;
  const run = async (args, opts) => {
    if (args[1] === 'tell') { sends++; throw new GatewayError('cli_failed', 'HTTP 409'); }
    return cli.run(args, opts);
  };
  await assert.rejects(createService(config, run).call('thread_tell', { thread_id: 'thr_test', prompt: 'hi' }),
    error => error.details.settings_updated && error.details.phase === 'message_submission');
  assert.equal(sends, 1);
});

test('get returns bounded cursor pages, warns about stale output and exposes errors', async t => {
  const cli = fakeCli();
  cli.setEvents([{ id: 'evt_one', seq: 11, type: 'client/turn/requested', data: { requestId: 'creq_new', text: 'x'.repeat(30_000) } }]);
  const result = await createService(await tempConfig(t), cli.run).call('thread_get', { thread_id: 'thr_test', after_seq: 10, event_limit: 1 });
  assert.equal(result.next_after_seq, 11);
  assert.equal(result.possibly_more_events, true);
  assert.equal(result.events[0].data_truncated, true);
  assert.equal(result.events[0].request_id, 'creq_new');
  assert.equal(result.latest_available_output.text, 'previous turn output');
  assert.equal(result.completion_verified, false);
  assert.equal(result.snapshot_changed, false);
  assert.deepEqual(threadCalls(cli).map(call => call.args[1]), ['show', 'output', 'log', 'show']);
});

test('get rejects malformed or out-of-order event pages', async t => {
  const cli = fakeCli();
  cli.setEvents([{ seq: 1 }, { seq: 1 }]);
  await assert.rejects(createService(await tempConfig(t), cli.run).call('thread_get', { thread_id: 'thr_test' }), { code: 'invalid_cli_response' });
});

test('stop propagates process-unavailable rather than claiming success', async t => {
  const cli = fakeCli();
  const config = await tempConfig(t);
  await createService(config, cli.run).call('thread_stop', { thread_id: 'thr_test' });
  const run = (args, opts) => args[1] === 'stop' ? Promise.reject(new GatewayError('cli_failed', 'process unavailable')) : cli.run(args, opts);
  await assert.rejects(createService(config, run).call('thread_stop', { thread_id: 'thr_test' }), /process unavailable/);
});

test('cancelled operations and invalid input do not launch CLI commands', async t => {
  const cli = fakeCli();
  const service = createService(await tempConfig(t), cli.run);
  await assert.rejects(service.call('thread_get', { thread_id: 'thr_test' }, AbortSignal.abort()), error =>
    error.code === 'cancelled' && error.details.outcome_unknown === false);
  const request_id = randomUUID();
  await assert.rejects(service.call('thread_spawn', { prompt: 'hello', request_id },
    AbortSignal.abort(new DOMException('timed out', 'TimeoutError'))), error =>
    error.code === 'timeout' && error.details.outcome_unknown === false && error.details.request_id === request_id);
  await assert.rejects(service.call('thread_spawn', { prompt: 'hello', request_id: randomUUID(), machine: 'local' }));
  await assert.rejects(service.call('nonexistent_tool', {}), { code: 'unknown_tool' });
  assert.equal(cli.calls.length, 0);
});

test('archived and deleted threads reject tell and stop while still allowing thread_get inspection', async t => {
  const config = await tempConfig(t);
  for (const patch of [{ archivedAt: '2026-11-01T00:00:00Z' }, { deletedAt: '2026-11-01T00:00:00Z' }]) {
    const cli = fakeCli(info({ thread: { ...info().thread, ...patch } }));
    const service = createService(config, cli.run);
    await assert.rejects(service.call('thread_tell', { thread_id: 'thr_test', prompt: 'hi' }), error =>
      error.code === 'thread_not_writable' && error.details.outcome_unknown === false);
    await assert.rejects(service.call('thread_stop', { thread_id: 'thr_test' }), error =>
      error.code === 'thread_not_writable' && error.details.outcome_unknown === false);
    const got = await service.call('thread_get', { thread_id: 'thr_test' });
    assert.equal(got.thread_id, 'thr_test');
    assert(!threadCalls(cli).some(call => ['tell', 'stop', 'update'].includes(call.args[1])));
  }
});

test('spawn rejects malformed or mismatched thread creation payloads with outcome_unknown', async t => {
  const config = await tempConfig(t);
  for (const badThread of [
    null,
    { id: 'bad_id', executionTarget: 'cloud', projectId: 'proj_test', providerId: 'pi' },
    { id: 'thr_' + 'a'.repeat(125), executionTarget: 'cloud', projectId: 'proj_test', providerId: 'pi' },
    { id: 'thr_test', executionTarget: 'local', projectId: 'proj_test', providerId: 'pi' },
    { id: 'thr_test', executionTarget: 'cloud', projectId: 'proj_wrong', providerId: 'pi' },
    { id: 'thr_test', executionTarget: 'cloud', projectId: 'proj_test', providerId: 'codex' },
  ]) {
    const cli = fakeCli();
    const request_id = randomUUID();
    const run = (args, opts) => args[0] === 'thread' && args[1] === 'spawn' ? Promise.resolve(badThread) : cli.run(args, opts);
    await assert.rejects(createService(config, run).call('thread_spawn', { request_id, prompt: 'hi' }), error =>
      error.code === 'invalid_cli_response' && error.details.outcome_unknown === true &&
      error.details.request_id === request_id && error.details.phase === 'thread_creation' &&
      error.details.returned_thread_id === (badThread?.id ?? null));
  }
});

test('tell handles reasoning-only and model-only updates, error-state threads, and resolved/interrupted interactions', async t => {
  const config = await tempConfig(t);
  // Reasoning-only change on an error thread with resolved/interrupted interactions: no --provider flag, session unchanged
  const reasoningCli = fakeCli(info({
    thread: { ...info().thread, status: 'error' },
    execution: { model: 'openai/gpt-6.2-sol', reasoningLevel: 'low' },
  }));
  const runWithHistory = (args, opts) => args[1] === 'interactions'
    ? Promise.resolve([{ status: 'resolved' }, { status: 'interrupted' }])
    : reasoningCli.run(args, opts);
  const reasoningResult = await createService(config, runWithHistory).call('thread_tell', {
    thread_id: 'thr_test', prompt: 'continue', mode: 'auto',
  });
  const updateArgs = threadCalls(reasoningCli).find(call => call.args[1] === 'update').args;
  assert.equal(updateArgs.includes('--provider'), false);
  assert.equal(reasoningResult.settings_updated, true);
  assert.equal(reasoningResult.native_session_may_have_changed, false);
  assert(threadCalls(reasoningCli).find(call => call.args[1] === 'tell').args.includes('auto'));

  // Model-only change: no --provider flag, native_session_may_have_changed is true
  const modelCli = fakeCli(info({ execution: { model: 'openai/gpt-6.1-sol', reasoningLevel: 'high' } }));
  const modelResult = await createService(config, modelCli.run).call('thread_tell', { thread_id: 'thr_test', prompt: 'hi' });
  const modelUpdateArgs = threadCalls(modelCli).find(call => call.args[1] === 'update').args;
  assert.equal(modelUpdateArgs.includes('--provider'), false);
  assert.equal(modelResult.settings_updated, true);
  assert.equal(modelResult.native_session_may_have_changed, true);
});

test('tell rejects unknown execution state, malformed delivery responses, and rethrows non-GatewayError', async t => {
  const config = await tempConfig(t);
  for (const execution of [null, {}, { model: 123, reasoningLevel: 'high' }, { model: 'm', reasoningLevel: 42 }, { model: 'm' }]) {
    const cli = fakeCli(info({ execution }));
    await assert.rejects(createService(config, cli.run).call('thread_tell', { thread_id: 'thr_test', prompt: 'hi' }), error =>
      error.code === 'execution_unknown' && error.details.outcome_unknown === false);
  }
  // A thread whose reasoningLevel is explicitly null can safely update to the requested reasoning_level
  const nullReasoningCli = fakeCli(info({ execution: { model: 'openai/gpt-6.2-sol', reasoningLevel: null } }));
  const updatedFromNull = await createService(config, nullReasoningCli.run).call('thread_tell', { thread_id: 'thr_test', prompt: 'hi' });
  assert.equal(updatedFromNull.settings_updated, true);
  assert.equal(updatedFromNull.native_session_may_have_changed, false);

  // Uncertain failure during thread update marks settings_updated as unknown and flags possible native session replacement
  const updateTimeoutCli = fakeCli(info({
    thread: { ...info().thread, providerId: 'acp-devin' },
    execution: { model: 'other-model', reasoningLevel: 'high' },
  }));
  const failingUpdateRun = (args, opts) => args[1] === 'update'
    ? Promise.reject(new GatewayError('timeout', 'update timed out', { outcome_unknown: true }))
    : updateTimeoutCli.run(args, opts);
  await assert.rejects(createService(config, failingUpdateRun).call('thread_tell', { thread_id: 'thr_test', prompt: 'hi' }), error =>
    error.code === 'timeout' && error.details.phase === 'settings_update' &&
    error.details.outcome_unknown === true && error.details.settings_updated === 'unknown' &&
    error.details.native_session_may_have_changed === true);

  for (const badDelivery of [null, { ok: false, threadId: 'thr_test', delivery: 'sent' },
    { ok: true, threadId: 'thr_other', delivery: 'sent' }, { ok: true, threadId: 'thr_test', delivery: 'dropped' }]) {
    const cli = fakeCli();
    const run = (args, opts) => args[1] === 'tell' ? Promise.resolve(badDelivery) : cli.run(args, opts);
    await assert.rejects(createService(config, run).call('thread_tell', { thread_id: 'thr_test', prompt: 'hi' }), error =>
      error.code === 'invalid_cli_response' && error.details.outcome_unknown === true && error.details.phase === 'message_submission');
  }
  const cli = fakeCli();
  const unexpected = new TypeError('unexpected failure');
  const run = (args, opts) => args[1] === 'tell' ? Promise.reject(unexpected) : cli.run(args, opts);
  await assert.rejects(createService(config, run).call('thread_tell', { thread_id: 'thr_test', prompt: 'hi' }),
    error => error === unexpected);
});

test('get clips oversized output and errors, flags snapshot changes, and validates output/events strictly', async t => {
  const config = await tempConfig(t);
  let showCount = 0;
  const cli = fakeCli(info({ lastError: 'L'.repeat(9_000) }));
  cli.setOutput({ output: 'O'.repeat(20_000), error: 'E'.repeat(9_000) });
  cli.setEvents([{ id: 'evt_1', seq: 5, type: 'turn/completed', createdAt: 100, data: { requestId: 'req_1', ok: true } }]);
  const run = async (args, opts) => {
    const result = await cli.run(args, opts);
    if (args[0] === 'thread' && args[1] === 'show') {
      showCount++;
      if (showCount === 2) result.thread.updatedAt = 2;
    }
    return result;
  };
  const got = await createService(config, run).call('thread_get', { thread_id: 'thr_test', after_seq: 4, event_limit: 5 });
  assert.equal(got.latest_available_output.truncated, true);
  assert.equal(got.latest_available_output.text.length, 16_000);
  assert.equal(got.latest_available_output.original_chars, 20_000);
  assert.equal(got.output_error.truncated, true);
  assert.equal(got.output_error.text.length, 8_000);
  assert.equal(got.last_error.truncated, true);
  assert.equal(got.last_error.text.length, 8_000);
  assert.equal(got.snapshot_changed, true);
  assert.equal(got.possibly_more_events, false);
  assert.equal(got.next_after_seq, 5);
  assert.equal(got.events[0].data_truncated, false);
  assert.deepEqual(got.events[0].data, { requestId: 'req_1', ok: true });
  assert.equal('data_preview' in got.events[0], false);

  // Empty event page keeps after_seq as next_after_seq
  const emptyCli = fakeCli();
  emptyCli.setEvents([]);
  const emptyGot = await createService(config, emptyCli.run).call('thread_get', { thread_id: 'thr_test', after_seq: 42 });
  assert.equal(emptyGot.next_after_seq, 42);
  assert.equal(emptyGot.possibly_more_events, false);

  // Large event_limit with few actual events uses actual returned count for per-event budget,
  // and event requestId is type-checked and bounded.
  const sparseCli = fakeCli();
  sparseCli.setEvents([
    { id: 'evt_big', seq: 1, type: 'message', createdAt: 1, data: { requestId: 'r'.repeat(500), text: 'a'.repeat(1_000) } },
    { id: 'evt_bad_req', seq: 2, type: 'message', createdAt: 2, data: { requestId: { nested: true } } },
  ]);
  const sparseGot = await createService(config, sparseCli.run).call('thread_get', { thread_id: 'thr_test', event_limit: 100 });
  assert.equal(sparseGot.events[0].data_truncated, false);
  assert.equal(sparseGot.events[0].data.text.length, 1_000);
  assert.equal(sparseGot.events[0].request_id.length, 256);
  assert.equal(sparseGot.events[1].request_id, null);

  // Concurrent archive during settings update blocks tell at settings_verification
  let archiveShows = 0;
  const archCli = fakeCli(info({ execution: { model: 'openai/gpt-6.2-sol', reasoningLevel: 'low' } }));
  const archRun = async (args, opts) => {
    const result = await archCli.run(args, opts);
    if (args[0] === 'thread' && args[1] === 'show' && ++archiveShows === 2) result.thread.archivedAt = '2026-11-30T00:00:00Z';
    return result;
  };
  await assert.rejects(createService(config, archRun).call('thread_tell', { thread_id: 'thr_test', prompt: 'hi' }), error =>
    error.code === 'thread_not_writable' && error.details.phase === 'settings_verification' && error.details.settings_updated === true);
  assert(!threadCalls(archCli).some(call => call.args[1] === 'tell'));

  // Snapshot change is detected even when updatedAt/status stay identical (e.g. queuedMessageCount changes)
  let qShows = 0;
  const qCli = fakeCli();
  const qRun = async (args, opts) => {
    const result = await qCli.run(args, opts);
    if (args[0] === 'thread' && args[1] === 'show' && ++qShows === 2) result.queuedMessageCount = 1;
    return result;
  };
  const qGot = await createService(config, qRun).call('thread_get', { thread_id: 'thr_test' });
  assert.equal(qGot.snapshot_changed, true);

  // Malformed output payloads
  for (const badOutput of [null, {}, { output: 'ok' }, { error: null }, { output: 123, error: null }]) {
    const outCli = fakeCli();
    outCli.setOutput(badOutput);
    await assert.rejects(createService(config, outCli.run).call('thread_get', { thread_id: 'thr_test' }),
      { code: 'invalid_cli_response' });
  }

  // Malformed event pages (non-array, over limit, seq <= after_seq, non-integer seq, non-object entry)
  for (const badEvents of [
    'not-array',
    [{ seq: 1 }, { seq: 2 }, { seq: 3 }],
    [{ seq: 5 }],
    [{ seq: 6.5 }],
    [null],
  ]) {
    const evtCli = fakeCli();
    evtCli.setEvents(badEvents);
    await assert.rejects(createService(config, evtCli.run).call('thread_get', {
      thread_id: 'thr_test', after_seq: 5, event_limit: 2,
    }), { code: 'invalid_cli_response' });
  }

  // Malformed thread show response
  const badShowRun = async args => args[0] === 'thread' && args[1] === 'show' ? null : {};
  await assert.rejects(createService(config, badShowRun).call('thread_get', { thread_id: 'thr_test' }),
    { code: 'invalid_cli_response' });
});

test('stop rejects malformed responses with outcome_unknown and shares thread locks with tell', async t => {
  const config = await tempConfig(t);
  for (const badStop of [null, { ok: false, threadId: 'thr_test' }, { ok: true, threadId: 'thr_other' }]) {
    const cli = fakeCli();
    const run = (args, opts) => args[1] === 'stop' ? Promise.resolve(badStop) : cli.run(args, opts);
    await assert.rejects(createService(config, run).call('thread_stop', { thread_id: 'thr_test' }), error =>
      error.code === 'invalid_cli_response' && error.details.outcome_unknown === true);
  }

  // Concurrent tell + stop on the same thread collide on the same lock
  const cli = fakeCli();
  let entered;
  const ready = new Promise(resolve => { entered = resolve; });
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  const run = async (args, opts) => {
    if (args[1] === 'tell') { entered(); await hold; }
    return cli.run(args, opts);
  };
  const service = createService(config, run);
  const running = service.call('thread_tell', { thread_id: 'thr_test', prompt: 'slow' });
  await ready;
  try {
    await assert.rejects(service.call('thread_stop', { thread_id: 'thr_test' }), { code: 'operation_locked' });
  } finally {
    release();
  }
  await running;
});

test('concurrent spawn calls with the same request_id fail closed with operation_locked', async t => {
  const config = await tempConfig(t, { CLOUDROOM_GITHUB_REPO: undefined });
  const cli = fakeCli(info({ thread: { ...info().thread, projectId: 'proj_personal' } }));
  let entered;
  const ready = new Promise(resolve => { entered = resolve; });
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  const run = async (args, opts) => {
    if (args[1] === 'spawn') { entered(); await hold; }
    return cli.run(args, opts);
  };
  const service = createService(config, run);
  const request_id = randomUUID();
  const running = service.call('thread_spawn', { request_id, prompt: 'first' });
  await ready;
  try {
    await assert.rejects(service.call('thread_spawn', { request_id, prompt: 'first' }), error =>
      error.code === 'operation_locked' && error.details.request_id === request_id);
  } finally {
    release();
  }
  await running;
});

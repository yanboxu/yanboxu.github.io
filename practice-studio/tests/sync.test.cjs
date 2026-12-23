'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {runtimeFile} = require('./paths.cjs');
const Sync = require(runtimeFile('sync.js'));
const Engine = require(runtimeFile('engine.js'));
const q1 = 'amc8-2024-01', q2 = 'amc8-2024-02';
const bank = [q1, q2].map((id, i) => ({id, year: 2024, number: i + 1, answer: 'A', topic: 'Arithmetic', band: 1}));
const config = {owner: 'example-parent', repo: 'private-practice'};
const token = 'test-only-credential';
const sha = 'a'.repeat(40), nextSha = 'b'.repeat(40);
const clone = value => JSON.parse(JSON.stringify(value));
function validate(value) {
  const result = Engine.validateImport(value, bank);
  if (!result.ok) throw new Error(result.errors.join(' '));
  return result.state;
}
function sample() {
  const state = Engine.defaultState();
  state.profile.name = 'Synthetic 学习 🧮';
  state.activeSession = {
    id: 'active-test', kind: 'year', label: 'Synthetic timing fixture',
    questionIds: [q1, q2], answers: {[q1]: 'B'}, guesses: {[q1]: true, [q2]: false},
    flags: [q2], startedAt: '2026-12-22T15:00:00.000Z', durationSeconds: 0,
    questionSeconds: {[q1]: 12.125, [q2]: 0}, timed: true, currentIndex: 1,
    deadline: Date.parse('2026-12-22T15:40:00.000Z'), lastTickAt: 123
  };
  state.notes[q1] = 'Try drawing a diagram. 图形';
  return state;
}
function json(value, status = 200) { return new Response(JSON.stringify(value), {status, headers: {'Content-Type': 'application/json'}}); }
function file(value, overrides = {}) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return {type: 'file', encoding: 'base64', size: Buffer.byteLength(text), sha,
    content: Buffer.from(text).toString('base64').replace(/(.{64})/g, '$1\n'), ...overrides};
}
function mock(responses, options = {}) {
  const calls = [];
  const client = Sync.createClient({validate, now: () => Date.parse('2026-12-22T16:00:00.000Z'),
    fetchImpl: async (url, init) => {
      calls.push({url, init});
      const response = responses.shift();
      if (response instanceof Error) throw response;
      assert.ok(response, 'unexpected additional network request');
      return response;
    }, ...options});
  return {client, calls};
}
const privateRepo = () => json({private: true, default_branch: 'main'});

test('canonical compares sorted state while retaining meaningful question data and ignoring only lastTickAt', () => {
  const first = sample(), reordered = Object.fromEntries(Object.entries(clone(first)).reverse());
  reordered.activeSession.lastTickAt = 999;
  reordered.activeSession.answers = {[q1]: 'B'};
  assert.equal(Sync.canonical(first), Sync.canonical(reordered));
  const different = clone(first);
  different.activeSession.guesses[q1] = false;
  assert.notEqual(Sync.canonical(first), Sync.canonical(different));
  assert.notEqual(Sync.canonical([q1, q2]), Sync.canonical([q2, q1]), 'question order is significant');
  const timeChanged = clone(first);
  timeChanged.activeSession.questionSeconds[q1] += 0.125;
  assert.notEqual(Sync.canonical(first), Sync.canonical(timeChanged));
});

test('sync planner downloads for a new device and refuses differing histories without a baseline', () => {
  const empty = Engine.defaultState(), remote = sample();
  assert.equal(Sync.planSync(empty, remote, null).action, 'pull');
  assert.equal(Sync.planSync(empty, null, null).action, 'push');
  assert.equal(Sync.planSync(remote, clone(remote), null).action, 'none');
  const edited = clone(remote); edited.notes[q1] = 'Different note';
  assert.equal(Sync.planSync(edited, remote, null).action, 'conflict');
  const notesOnly = Engine.defaultState(); notesOnly.notes[q1] = 'Local work';
  assert.equal(Sync.planSync(notesOnly, remote, null).action, 'conflict');
});

test('sync planner permits only one-sided changes and detects removal of previously synced remote data', () => {
  const baseline = sample(), local = clone(baseline), remote = clone(baseline);
  local.activeSession.answers[q2] = 'C';
  assert.equal(Sync.planSync(local, remote, baseline).action, 'push');
  assert.equal(Sync.planSync(baseline, local, baseline).action, 'pull');
  remote.notes[q2] = 'Work from the laptop';
  assert.equal(Sync.planSync(local, remote, baseline).action, 'conflict');
  assert.equal(Sync.planSync(baseline, null, baseline).action, 'conflict');
  assert.equal(Sync.planSync(Engine.defaultState(), remote, baseline).action, 'conflict', 'local reset is not an automatic remote reset');
});

test('recomparing after a network request detects edits made during the request and keeps later edits dirty', () => {
  const baseline = sample(), local = clone(baseline), remote = clone(baseline);
  remote.notes[q1] = 'Remote changed';
  assert.equal(Sync.planSync(local, remote, baseline).action, 'pull');
  local.activeSession.answers[q2] = 'D';
  assert.equal(Sync.planSync(local, remote, baseline).action, 'conflict');
  const sent = clone(local);
  local.activeSession.guesses[q2] = true;
  assert.equal(Sync.planSync(local, sent, sent).action, 'push', 'the captured upload, not live state, becomes the baseline');
});

test('read validates private repository, decodes UTF-8, and preserves guesses, timing, deadlines and notes', async () => {
  const state = sample(), envelope = {format: 'amc8-studio-progress', syncVersion: 1, updatedAt: '2026-12-22T16:00:00.000Z', state};
  const {client, calls} = mock([privateRepo(), json(file(envelope))]);
  const result = await client.read(config, token);
  assert.deepEqual(result, {state: validate(state), sha, updatedAt: envelope.updatedAt, branch: 'main'});
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, 'https://api.github.com/repos/example-parent/private-practice/contents/progress.json?ref=main');
  for (const call of calls) {
    assert.equal(call.init.credentials, 'omit'); assert.equal(call.init.redirect, 'error');
    assert.equal(call.init.referrerPolicy, 'no-referrer');
    assert.equal(call.init.headers.Authorization, 'Bearer ' + token);
    assert.ok(!call.url.includes(token));
  }
});

test('raw backups and legacy absent guess reports remain compatible', async () => {
  const state = sample(); delete state.activeSession.guesses;
  const {client} = mock([privateRepo(), json(file(state))]);
  const result = await client.read(config, token);
  assert.equal(result.updatedAt, null);
  assert.equal(Object.hasOwn(result.state.activeSession, 'guesses'), false);
  assert.equal(result.state.activeSession.questionSeconds[q1], 12.125);
});

test('missing file returns an explicit empty result only after private repository access succeeds', async () => {
  const {client, calls} = mock([privateRepo(), json({message: 'Not found'}, 404)]);
  assert.deepEqual(await client.read(config, token), {state: null, sha: null, updatedAt: null, branch: 'main'});
  assert.equal(calls.length, 2);
  const denied = mock([json({message: 'Not found'}, 404)]);
  await assert.rejects(denied.client.read(config, token), error => error.code === 'not-found' && error.status === 404);
  assert.equal(denied.calls.length, 1);
});

test('public repositories are rejected before progress reads or writes', async () => {
  for (const operation of ['read', 'write']) {
    const {client, calls} = mock([json({private: false, default_branch: 'main'})]);
    await assert.rejects(operation === 'read' ? client.read(config, token) : client.write(config, token, sample(), null),
      error => error.code === 'private-required');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].init.body, undefined, 'no learner data sent with privacy check');
  }
});

test('write uses a sanitized snapshot, fixed private path and compare-and-swap SHA without credentials in the content', async () => {
  const state = sample(); state.connection = {token};
  const {client, calls} = mock([privateRepo(), json({content: {sha: nextSha}})]);
  const result = await client.write({...config, branch: 'learning/one'}, token, state, sha);
  const put = calls[1], body = JSON.parse(put.init.body);
  assert.equal(put.url, 'https://api.github.com/repos/example-parent/private-practice/contents/progress.json');
  assert.equal(put.init.method, 'PUT'); assert.equal(body.sha, sha); assert.equal(body.branch, 'learning/one');
  const text = Buffer.from(body.content, 'base64').toString('utf8'), envelope = JSON.parse(text);
  assert.ok(!text.includes(token)); assert.ok(!body.message.includes(state.profile.name));
  assert.deepEqual(envelope.state, validate(state));
  assert.equal(envelope.format, 'amc8-studio-progress'); assert.equal(envelope.syncVersion, 1);
  assert.deepEqual(result, {sha: nextSha, branch: 'learning/one', updatedAt: envelope.updatedAt});
});

test('an ended GPT mock round-trips through private sync with partial answers and time but no score, content, or token', async () => {
  const mockBank = Array.from({length: 25}, (_, index) => ({
    id: 'amc8-original-01-' + String(index + 1).padStart(2, '0'),
    contest: 'GPT', sourceType: 'gpt-generated', generated: true,
    mockNumber: 1, number: index + 1, answer: 'A', topic: 'Arithmetic', band: Math.ceil((index + 1) / 5),
    statement: 'Synthetic problem content must stay in the bank: ' + index,
    solution: 'Synthetic worked solution must stay in the bank: ' + index
  }));
  const ids = mockBank.map(q => q.id);
  const validateMock = value => {
    const checked = Engine.validateImport(value, mockBank);
    if (!checked.ok) throw new Error(checked.errors.join(' '));
    return checked.state;
  };
  const state = Engine.defaultState();
  state.profile.name = 'Synthetic mock learner';
  state.activeSession = {
    id: 'partial-generated-mock', kind: 'mock', mockNumber: 1, label: 'GPT-generated Mock 01',
    questionIds: ids, answers: {[ids[0]]: 'A', [ids[1]]: 'C'},
    guesses: {[ids[0]]: true, [ids[1]]: false}, flags: [ids[1]],
    startedAt: '2026-12-22T15:00:00.000Z', durationSeconds: 43.75,
    questionSeconds: {[ids[0]]: 15.125, [ids[1]]: 28.625},
    timed: true, timerVersion: 2, paused: true, currentIndex: 2
  };
  const endedAt = '2026-12-22T15:02:00.000Z';
  const ended = Engine.endSession(state, state.activeSession, endedAt);
  const expected = validateMock(ended);
  const writer = mock([privateRepo(), json({content: {sha: nextSha}})], {validate: validateMock});
  await writer.client.write(config, token, ended, sha);
  const putBody = JSON.parse(writer.calls[1].init.body);
  const text = Buffer.from(putBody.content, 'base64').toString('utf8');
  const envelope = JSON.parse(text);
  assert.ok(!text.includes(token));
  assert.doesNotMatch(text, /Synthetic problem content|Synthetic worked solution|"statement"|"solution"|"diagramSvg"|"questionHtml"/);
  const reader = mock([privateRepo(), json(file(envelope, {sha: nextSha}))], {validate: validateMock});
  const restored = (await reader.client.read(config, token)).state;
  assert.deepEqual(restored, expected);
  assert.equal(restored.activeSession, null);
  assert.equal(restored.sessions.length, 1);
  const partial = restored.sessions[0];
  assert.equal(partial.endedAt, endedAt);
  assert.equal(Object.hasOwn(partial, 'submittedAt'), false);
  assert.equal(partial.paused, true);
  assert.deepEqual(partial.answers, state.activeSession.answers);
  assert.deepEqual(partial.guesses, state.activeSession.guesses);
  assert.deepEqual(partial.flags, [ids[1]]);
  assert.deepEqual(partial.questionSeconds, state.activeSession.questionSeconds);
  assert.equal(partial.durationSeconds, 43.75);
  assert.equal(partial.currentIndex, 2);
  const summary = Engine.summarize(mockBank, restored);
  assert.equal(summary.sessionCount, 0);
  assert.equal(summary.attempts, 0);
  assert.equal(summary.placementComplete, false);
});

test('a new file omits SHA only when expectedSha is explicitly null; writes recheck privacy', async () => {
  const {client, calls} = mock([privateRepo(), json({content: {sha: nextSha}}, 201), json({private: false, default_branch: 'main'})]);
  await client.write(config, token, sample(), null);
  assert.equal(Object.hasOwn(JSON.parse(calls[1].init.body), 'sha'), false);
  await assert.rejects(client.write(config, token, sample(), nextSha), error => error.code === 'private-required');
  assert.equal(calls.length, 3);
  await assert.rejects(client.write(config, token, sample(), undefined), error => error.code === 'invalid-config');
  assert.equal(calls.length, 3, 'undefined cannot accidentally create a file');
});

test('concurrent writes and validation conflicts never trigger blind retries or expose response text', async () => {
  for (const status of [409, 422]) {
    const {client, calls} = mock([privateRepo(), json({message: 'private response ' + token}, status)]);
    await assert.rejects(client.write(config, token, sample(), sha), error =>
      error.code === 'conflict' && error.status === status && !error.message.includes(token) && !error.message.includes('private response'));
    assert.equal(calls.length, 2);
  }
});

test('invalid configurations and tokens never send credentials to arbitrary endpoints', async () => {
  const {client, calls} = mock([]);
  for (const badConfig of [{owner: 'https://other.test', repo: 'x'}, {owner: 'ok', repo: '../x'}, {...config, branch: 'main?token=secret'}]) {
    await assert.rejects(client.read(badConfig, token), error => error.code === 'invalid-config');
  }
  await assert.rejects(client.read(config, 'bad\ncredential'), error => error.code === 'invalid-token');
  assert.equal(calls.length, 0);
});

test('corrupt or unsupported remote content is rejected without following a download URL', async () => {
  const cases = [
    file('{broken'), file('not base64', {content: '%%%'}), file('{}'),
    file({format: 'amc8-studio-progress', syncVersion: 99, state: sample()}),
    file(sample(), {type: 'symlink', download_url: 'https://elsewhere.test/private'})
  ];
  for (const record of cases) {
    const {client, calls} = mock([privateRepo(), json(record)]);
    await assert.rejects(client.read(config, token), error => error.code === 'invalid-data');
    assert.equal(calls.length, 2);
  }
});

test('size limits apply to remote metadata, encoded bytes and outgoing UTF-8 snapshots', async () => {
  for (const record of [file(sample(), {size: Sync.MAX_BYTES + 1}), file('x'.repeat(Sync.MAX_BYTES + 1), {size: 10})]) {
    const {client} = mock([privateRepo(), json(record)]);
    await assert.rejects(client.read(config, token), error => error.code === 'too-large');
  }
  const {client, calls} = mock([], {validate: value => value});
  await assert.rejects(client.write(config, token, {text: '学'.repeat(Sync.MAX_BYTES / 2)}, null), error => error.code === 'too-large');
  assert.equal(calls.length, 0, 'oversized local data does not leave this device');
});

test('authentication and network errors disclose no token or remote response body', async () => {
  const denied = mock([json({message: token}, 401)]);
  await assert.rejects(denied.client.read(config, token), error => error.code === 'auth' && error.status === 401 && !error.message.includes(token));
  const offline = mock([new Error('upstream included ' + token)]);
  await assert.rejects(offline.client.read(config, token), error => error.code === 'network' && !error.message.includes(token));
});

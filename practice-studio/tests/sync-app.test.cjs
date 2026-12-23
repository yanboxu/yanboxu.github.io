'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const {runtimeFile} = require('./paths.cjs');
const Engine = require(runtimeFile('engine.js'));
const Sync = require(runtimeFile('sync.js'));

// Controller regression harness: real app state transitions with only network,
// storage, clock, and display surfaces replaced. No learner data or browser is used.
const KEY = 'albert-amc8-studio-v1';
const SYNC_KEY = KEY + '-github-sync';
const TOKEN_KEY = SYNC_KEY + '-token';
const NOW = Date.parse('2026-12-22T18:00:00.000Z');
const q1 = 'amc8-2024-01', q2 = 'amc8-2024-02';
const clone = value => JSON.parse(JSON.stringify(value));
const source = name => fs.readFileSync(runtimeFile(name), 'utf8');
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return {promise, resolve, reject};
}
function progress(active = false) {
  const state = Engine.defaultState();
  state.profile.name = 'Synthetic learner';
  if (active) state.activeSession = {
    id: 'synthetic-active', kind: 'practice', label: 'Synthetic study',
    questionIds: [q1, q2], answers: {[q1]: 'B'}, guesses: {[q1]: true, [q2]: false},
    flags: [], startedAt: '2026-12-22T17:00:00.000Z', durationSeconds: 0,
    questionSeconds: {[q1]: 12.125}, timed: false, currentIndex: 0
  };
  return state;
}
function storage(values = {}) {
  const data = new Map(Object.entries(values)), calls = [];
  return {
    getItem(key) { calls.push({kind: 'read', key}); return data.has(key) ? data.get(key) : null; },
    failWrites: false,
    setItem(key, value) { calls.push({kind: 'write', key}); if (this.failWrites) throw new Error('Synthetic storage quota error'); data.set(key, String(value)); },
    removeItem(key) { calls.push({kind: 'remove', key}); data.delete(key); }, data, calls
  };
}
function element(id, document) {
  const listeners = new Map(), children = new Map(), attributes = new Map();
  return {id, listeners, innerHTML: '', textContent: '', value: '', disabled: false,
    dataset: {}, isConnected: true, values: {}, classList: {add() {}, remove() {}, toggle() {}},
    addEventListener(type, fn) { listeners.set(type, fn); },
    querySelector(selector) { if (!children.has(selector)) children.set(selector, element(selector, document)); return children.get(selector); },
    appendChild() {}, prepend() {}, append() {}, replaceChildren() {},
    setAttribute(name, value) { attributes.set(name, String(value)); },
    getAttribute(name) { return attributes.get(name) ?? null; },
    focus() {}, scrollIntoView() {}, setSelectionRange() {}, click() {},
    showModal() { document.dialog = this; }, close() { if (document.dialog === this) document.dialog = null; }, remove() {},
    fire(type, event) { const fn = listeners.get(type); return fn && fn(event); },
    dispatchEvent(event) { return this.fire(event.type, event); }
  };
}
function harness({local = progress(), baseline = local, remote = local, qa = '', read, write,
  connected = true, fullUI = false, fullBank = false, hash = '#home', startAt = NOW,
  preload, renderQuestion, values = {}} = {}) {
  const suffix = qa ? '-qa-' + qa : '';
  const localKey = KEY + suffix, metaKey = localKey + '-github-sync', tokenKey = metaKey + '-token';
  const meta = {config: {owner: 'example-parent', repo: 'private-practice', branch: 'main'},
    baseline: clone(baseline), sha: 'a'.repeat(40), lastSyncedAt: '2026-12-22T17:00:00.000Z'};
  const localStorage = storage({...values, ...(local ? {[localKey]: JSON.stringify(local)} : {}), ...(connected ? {[metaKey]: JSON.stringify(meta)} : {})});
  const sessionStorage = storage(connected ? {[tokenKey]: 'synthetic-test-token'} : {});
  const elements = new Map(), events = [], intervals = [], listeners = new Map(), outbound = [], preloads = [], renderCalls = [];
  let wallTime = startAt, monotonicTime = 0, nextId = 1, hashValue = hash;
  const document = {
    hidden: false, title: '', activeElement: null, dialog: null,
    getElementById(id) { if (!elements.has(id)) elements.set(id, element(id, document)); return elements.get(id); },
    querySelector(selector) { return selector === 'dialog[open]' ? this.dialog : this.getElementById(selector); },
    querySelectorAll() { return []; },
    createElement(tag) { return element(tag, document); },
    addEventListener(type, fn) { listeners.set(type, fn); },
    body: {appendChild() {}}
  };
  const network = {reads: [], writes: [], remote: clone(remote), sha: 'a'.repeat(40)};
  const transport = {
    async read(config, token) {
      network.reads.push({config: JSON.parse(config), token});
      const result = read ? await read(network) : {state: clone(network.remote), sha: network.sha, updatedAt: null, branch: 'main'};
      return JSON.stringify(result);
    },
    async write(config, token, payload, expectedSha) {
      const sent = JSON.parse(payload);
      network.writes.push({config: JSON.parse(config), token, sent, expectedSha});
      const result = write ? await write(network, sent, expectedSha) : {sha: 'b'.repeat(40), updatedAt: '2026-12-22T18:00:00.000Z', branch: 'main'};
      network.remote = clone(sent); network.sha = result.sha;
      return JSON.stringify(result);
    }
  };
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [wallTime])); }
    static now() { return wallTime; }
  }
  const location = {search: qa ? '?qa=' + qa : '', pathname: '/practice-studio/',
    get hash() { return hashValue; }, set hash(value) { hashValue = value.startsWith('#') ? value : '#' + value; },
    reload() { events.push('reload'); }};
  const prohibited = type => (...args) => { outbound.push({type, args}); throw new Error('Unexpected outbound ' + type); };
  const sandbox = {document, localStorage, sessionStorage, location, URLSearchParams,
    Date: FixedDate, performance: {now: () => monotonicTime}, __transport: transport, __events: events,
    crypto: {randomUUID: () => 'synthetic-session-' + nextId++},
    fetch: prohibited('fetch'), navigator: {sendBeacon: prohibited('beacon')},
    XMLHttpRequest: prohibited('XMLHttpRequest'), WebSocket: prohibited('WebSocket'), Blob, URL, Event,
    setInterval(fn, ms) { intervals.push({fn, ms}); return intervals.length; },
    clearInterval() {}, setTimeout() { return 1; }, clearTimeout() {},
    FormData: class { constructor(form) { this.values = form.values; } get(name) { return this.values[name] ?? null; } },
    history: {replaceState(_state, _title, url) { location.hash = url; }},
    addEventListener(type, fn) { listeners.set('window:' + type, fn); }, scrollTo() {}}
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  for (const file of ['engine.js', 'timing.js', 'sync.js']) vm.runInContext(source(file), context, {filename: file});
  if (fullBank) for (const file of ['data.js', 'amc10-data.js']) vm.runInContext(source(file), context, {filename: file});
  else vm.runInContext(`
    window.AMC8_BANK = {questions: ${JSON.stringify([q1, q2].map((id, i) => ({id, year: 2024, number: i + 1, answer: 'A', topic: 'Arithmetic', band: 1})))}, meta: {papers: []}};
    window.AMC10_BANK = {questions: [{id: 'amc10-2024A-10', contest: 'AMC10', exam: '2024A', year: 2024, number: 10, answer: 'B', topic: 'Arithmetic', band: 3, practiceTier: 'core'}], meta: {papers: []}};
  `, context);
  for (const file of ['gpt-data.js', 'gpt-questions.js']) vm.runInContext(source(file), context, {filename: file});
  context.AMC8Viewer = {
    async preload(questions) { preloads.push(clone(questions)); if (preload) await preload(); return {done: 1, total: 1}; },
    async render(question) { renderCalls.push(question.id); if (renderQuestion) await renderQuestion(question); return {ok: true}; },
    getCacheStatus: async () => [], clearCache: async () => {}, cacheAll: async () => ({done: 0, total: 0})
  };
  vm.runInContext(`
    window.AMC8Sync.createClient = function () { return {
      read: async (config, token) => JSON.parse(await __transport.read(JSON.stringify(config), token)),
      write: async (config, token, state, sha) => JSON.parse(await __transport.write(JSON.stringify(config), token, JSON.stringify(state), sha))
    }; };
  `, context);
  // These hooks exist only in this in-memory source string, never in the app.
  const marker = '  boot();\n})();';
  const app = source('app.js');
  assert.ok(app.includes(marker), 'app startup hook was located');
  const displayStubs = fullUI ? '' : `
    shell = function (content, current) { root.innerHTML = content; __events.push('render:' + current); };
    renderHome = function () { __events.push('render:home'); };
    renderSession = function () { __events.push('render:session'); };
    render = function () { if (route().name === 'settings') renderSettings(); else __events.push('render:' + route().name); };
  `;
  const exposed = displayStubs + `
    window.__controller = {
      get state() { return state; }, get meta() { return syncMeta; }, get token() { return syncToken; },
      get conflict() { return syncConflict; }, get pending() { return startupPending; },
      get message() { return syncMessage; }, get inFlight() { return syncInFlight; },
      syncNow, syncDirty, renderSettings, importBackup, saveState, clearSyncConnection, studyBlocked,
      render, startSession, submitSession, chooseAnswer, jumpQuestion, pauseQuestionTime,
      pauseSession, resumeSession, sessionTimer, questionTimer,
      placementIds: () => E.buildPlacement(bank, {year: 2024})
    };
    window.__bootPromise = boot();
  })();`;
  vm.runInContext(app.replace(marker, exposed), context, {filename: 'app.js'});
  return {api: context.__controller, boot: context.__bootPromise, network, events, intervals,
    localStorage, sessionStorage, document, elements, location, context, preloads, renderCalls, outbound,
    get html() { return document.getElementById('app').innerHTML; },
    async settle() { for (let i = 0; i < 20; i++) await Promise.resolve(); },
    advance(ms) { wallTime += ms; monotonicTime += ms; },
    tick(ms = 1000) { for (const interval of intervals) if (interval.ms === ms) interval.fn(); },
    navigate(route) { location.hash = route; return listeners.get('window:hashchange')?.(); },
    emit(type, event = {}) { return listeners.get(type)?.(event); },
    click(action, data = {}) { const button = {disabled: false, dataset: {action, ...data}}; return listeners.get('click')({target: {closest: () => button}}); },
    confirm() { assert.ok(document.dialog, 'a confirmation is open'); document.dialog.querySelector('[data-modal="confirm"]').fire('click'); },
    cancel() { assert.ok(document.dialog, 'a confirmation is open'); document.dialog.querySelector('[data-modal="cancel"]').fire('click'); }
  };
}
async function settleUntil(predicate) {
  for (let i = 0; i < 40 && !predicate(); i++) await Promise.resolve();
  assert.ok(predicate(), 'the expected asynchronous stage was reached');
}

test('startup fetches the newer completed session before a stale active test can expire locally', async () => {
  const local = progress(true);
  Object.assign(local.activeSession, {kind: 'year', timed: true, deadline: NOW - 1000});
  const remote = clone(local);
  remote.sessions = [{...remote.activeSession, submittedAt: '2026-12-22T17:40:00.000Z', durationSeconds: 2400}];
  remote.activeSession = null;
  const gate = deferred();
  const h = harness({local, remote, read: () => gate.promise});
  assert.equal(h.api.pending, true);
  h.intervals.find(x => x.ms === 1000).fn();
  assert.equal(h.api.state.sessions.length, 0, 'stale expiry did not submit during the initial pull');
  assert.equal(h.network.writes.length, 0);
  gate.resolve({state: remote, sha: 'c'.repeat(40), updatedAt: null, branch: 'main'});
  await h.boot;
  assert.equal(h.api.state.activeSession, null);
  assert.equal(h.api.state.sessions.length, 1);
  assert.equal(h.api.state.sessions[0].submittedAt, remote.sessions[0].submittedAt);
  assert.equal(h.network.writes.length, 0, 'opening the stale device did not create a second completion');
});

test('successful upload records its sent snapshot as baseline when another answer changes during the request', async () => {
  const gate = deferred();
  const h = harness({local: progress(true), write: () => gate.promise});
  await h.boot;
  h.api.state.activeSession.answers[q2] = 'C'; h.api.saveState();
  const upload = h.api.syncNow('manual');
  await settleUntil(() => h.network.writes.length === 1);
  h.api.state.activeSession.answers[q2] = 'D'; h.api.state.activeSession.guesses[q2] = true; h.api.saveState();
  gate.resolve({sha: 'd'.repeat(40), updatedAt: null, branch: 'main'});
  assert.equal(await upload, true);
  assert.equal(h.api.meta.baseline.activeSession.answers[q2], 'C');
  assert.equal(h.api.state.activeSession.answers[q2], 'D');
  assert.equal(h.api.state.activeSession.guesses[q2], true);
  assert.equal(h.api.syncDirty(), true, 'newer work remains pending');
  assert.equal(JSON.parse(h.localStorage.getItem(KEY)).activeSession.answers[q2], 'D');
});

test('network failure leaves local work available and preserves a pending sync state', async () => {
  const h = harness({local: progress(true), write: async () => { throw new Error('Synthetic offline failure'); }});
  await h.boot;
  h.api.state.notes[q1] = 'A local insight'; h.api.saveState();
  const before = h.localStorage.getItem(KEY);
  const baselineBefore = Sync.canonical(clone(h.api.meta.baseline));
  assert.equal(await h.api.syncNow('manual'), false);
  assert.equal(h.localStorage.getItem(KEY), before);
  assert.equal(h.api.state.notes[q1], 'A local insight');
  assert.equal(h.api.studyBlocked(), false);
  assert.equal(h.api.syncDirty(), true);
  assert.equal(Sync.canonical(clone(h.api.meta.baseline)), baselineBefore, 'a failed upload cannot advance the baseline');
  assert.equal(h.network.remote.notes[q1], undefined);
});

test('saving the study plan retains the connection and marks the profile change pending', async () => {
  const h = harness(); await h.boot;
  h.api.renderSettings();
  const form = h.document.getElementById('settings-form');
  form.fire('submit', {preventDefault() {}, target: {values: {name: 'Updated synthetic learner', contestDate: '2027-01-22', dailyCount: '12', reserveRecent: 'on'}}});
  assert.equal(h.api.state.profile.name, 'Updated synthetic learner');
  assert.equal(h.api.state.profile.dailyCount, 12);
  assert.ok(h.api.meta);
  assert.equal(h.api.token, 'synthetic-test-token');
  assert.ok(h.localStorage.getItem(SYNC_KEY));
  assert.equal(h.sessionStorage.getItem(TOKEN_KEY), 'synthetic-test-token');
  assert.equal(h.api.syncDirty(), true);
});

test('confirmed backup import disconnects before replacing state and keeps the old cloud copy intact', async () => {
  const h = harness({local: progress(true)}); await h.boot;
  const imported = progress(); imported.notes[q2] = 'Imported practice note';
  const target = {files: [{size: 1000, text: async () => JSON.stringify(imported)}], value: 'chosen-file'};
  const pending = h.api.importBackup({target});
  await settleUntil(() => h.document.dialog !== null);
  h.confirm(); await pending;
  assert.equal(h.api.meta, null); assert.equal(h.api.token, '');
  assert.equal(h.localStorage.getItem(SYNC_KEY), null); assert.equal(h.sessionStorage.getItem(TOKEN_KEY), null);
  assert.equal(h.api.state.notes[q2], imported.notes[q2]);
  assert.equal(h.api.state.activeSession, null);
  assert.equal(h.network.writes.length, 0);
  assert.equal(h.network.remote.activeSession.id, 'synthetic-active');
  assert.equal(target.value, '');
});

test('an isolated QA workspace cannot contact GitHub even when matching stored credentials exist', async () => {
  const h = harness({qa: 'synthetic-sync-test', local: progress(true)}); await h.boot;
  assert.equal(h.api.meta, null); assert.equal(h.api.token, '');
  h.intervals.find(x => x.ms === 60000).fn();
  assert.equal(await h.api.syncNow('manual'), false);
  assert.equal(h.network.reads.length, 0); assert.equal(h.network.writes.length, 0);
});

test('save-and-switch waits for an in-flight upload then sends the latest local snapshot before confirming', async () => {
  const firstPut = deferred();
  const h = harness({local: progress(true), write: async network => network.writes.length === 1 ? firstPut.promise : {sha: 'e'.repeat(40), updatedAt: null, branch: 'main'}});
  await h.boot;
  h.api.state.activeSession.answers[q2] = 'C'; h.api.saveState();
  const first = h.api.syncNow('interval');
  await settleUntil(() => h.network.writes.length === 1);
  h.api.state.activeSession.answers[q2] = 'E'; h.api.saveState();
  const switching = h.click('sync-switch');
  await Promise.resolve();
  assert.equal(h.network.writes.length, 1, 'requests are serialized');
  assert.ok(!h.document.getElementById('toast').textContent.includes('You can continue'));
  firstPut.resolve({sha: 'd'.repeat(40), updatedAt: null, branch: 'main'});
  await first; await switching;
  assert.equal(h.network.writes.length, 2);
  assert.equal(h.network.remote.activeSession.answers[q2], 'E');
  assert.equal(h.api.syncDirty(), false);
  assert.equal(h.location.hash, '#home');
  assert.match(h.document.getElementById('toast').textContent, /You can continue on the other connected device/);
  assert.equal(Sync.canonical(h.network.remote), Sync.canonical(clone(h.api.state)));
});

function allQuestions(h) {
  return [...h.context.AMC8_BANK.questions, ...h.context.AMC10_BANK.questions, ...h.context.GPT_BANK.questions];
}

function changeTarget(h, practiceTarget) {
  h.navigate('#settings');
  const form = h.document.getElementById('settings-form');
  form.values = {
    name: h.api.state.profile.name, contestDate: h.api.state.profile.contestDate,
    dailyCount: String(h.api.state.profile.dailyCount),
    reserveRecent: h.api.state.profile.reserveRecent ? 'on' : null, practiceTarget
  };
  let prevented = false;
  form.fire('submit', {target: form, preventDefault() { prevented = true; }});
  assert.equal(prevented, true, 'the settings form never navigates or submits learner data');
  h.api.render();
}

async function personalStudio(options = {}) {
  const h = harness({local: null, connected: false, fullUI: true, fullBank: true, ...options});
  await h.boot; await h.settle();
  return h;
}

async function runningPlacement(options = {}) {
  const h = await personalStudio(options);
  await h.api.startSession('placement', h.api.placementIds(), 'Synthetic placement', {year: 2024});
  h.api.render(); await h.settle();
  assert.ok(h.api.state.activeSession, 'the full AMC 8 placement started');
  return h;
}

async function placedLearner(confidentThrough = 0, guessedThrough = 0) {
  const h = await runningPlacement();
  const session = h.api.state.activeSession;
  for (const id of session.questionIds) {
    const q = h.context.AMC8_BANK.questions.find(question => question.id === id);
    if (q.number <= confidentThrough) {
      session.answers[id] = q.answer;
      session.guesses[id] = q.number <= guessedThrough;
    }
  }
  await h.api.submitSession(true); h.api.render(); await h.settle();
  return h;
}

async function resume(h) {
  await h.click('resume-session'); h.api.render(); await h.settle();
}

test('Albert keeps his personal defaults and can use practice without a new name or placement gate', async () => {
  const foreign = 'Synthetic shared studio data';
  const h = await personalStudio({values: {'amc-practice-studio-v1': foreign}, hash: '#library'});
  assert.equal(h.api.state.profile.name, 'Albert');
  assert.equal(h.api.state.profile.practiceTarget, 'auto');
  assert.equal(h.location.hash, '#library');
  assert.doesNotMatch(h.html, /id="welcome-form"/);
  assert.equal(h.api.studyBlocked(), false);
  assert.equal(h.context.AMC10_BANK.questions.length, 396);
  assert.equal(h.context.AMC8_BANK.questions.length, 375);
  h.navigate('#daily');
  assert.match(h.html, /data-action="start-daily"/);
  const question = h.context.AMC10_BANK.questions.find(q => q.number === 1);
  await h.click('practice-question', {id: question.id}); await h.settle();
  assert.equal(h.api.state.activeSession.questionIds.length, 2);
  assert.ok(h.api.state.activeSession.questionIds.includes(question.id));
  assert.equal(h.api.state.activeSession.questionIds.filter(id => h.context.GPT_BANK.questions.some(q => q.id === id)).length, 1);
  assert.equal(h.localStorage.data.get('amc-practice-studio-v1'), foreign);
  assert.ok(h.localStorage.calls.every(call => call.key !== 'amc-practice-studio-v1'), 'the personal studio never reads the separate shared learner store');
  assert.deepEqual(h.outbound, []);
  assert.equal(h.network.reads.length, 0); assert.equal(h.network.writes.length, 0);
});

test('legacy personal history, plans, notes and question IDs survive migration while unfinished timers resume paused', async () => {
  const local = progress(true);
  local.profile.name = 'Albert'; delete local.profile.practiceTarget;
  local.activeSession.currentIndex = 1;
  local.activeSession.flags = [q2];
  local.activeSession.answers[q2] = 'E';
  local.activeSession.questionSeconds[q2] = 10;
  local.activeSession.deadline = NOW - 1000;
  local.activeSession.lastTickAt = NOW - 3600000;
  local.sessions = [{...clone(local.activeSession), id: 'synthetic-historical',
    submittedAt: '2026-12-22T17:20:00.000Z', durationSeconds: 800,
    startedAt: '2026-12-22T17:00:00.000Z'}];
  local.dailyPlans['2026-12-21'] = {date: '2026-12-21', questionIds: [q1, q2],
    reasons: {[q1]: 'Synthetic saved review'}, targetBand: 2, count: 2, summary: 'Synthetic saved plan'};
  local.notes[q1] = 'Synthetic long division note';
  local.notes[q2] = {text: 'Synthetic diagram note', mistakeType: 'setup', updatedAt: '2026-12-22T17:30:00.000Z'};
  const before = clone(local);
  const h = await personalStudio({local, startAt: NOW + 86400000});
  assert.equal(h.api.state.profile.name, 'Albert');
  assert.equal(h.api.state.profile.practiceTarget, 'auto');
  assert.deepEqual(clone(h.api.state.sessions), before.sessions, 'completed timing/history is never recalculated');
  assert.deepEqual(clone(h.api.state.notes), before.notes);
  assert.deepEqual(clone(h.api.state.dailyPlans), before.dailyPlans);
  const s = h.api.state.activeSession;
  for (const key of ['id', 'questionIds', 'answers', 'guesses', 'flags', 'currentIndex', 'startedAt']) {
    assert.deepEqual(clone(s[key]), before.activeSession[key], key + ' is preserved');
  }
  assert.equal(s.timerVersion, 2); assert.equal(s.paused, true);
  assert.equal(s.durationSeconds, 22.125);
  assert.equal(s.deadline, undefined); assert.equal(s.lastTickAt, undefined);
  h.advance(3600000); h.tick();
  assert.equal(s.durationSeconds, 22.125);
  assert.equal(h.api.state.sessions.length, 1, 'a legacy wall deadline never auto-submits during migration');
});

test('placement recommendations use confident answers and retain correct guesses in the raw score', async () => {
  for (const [through, expected] of [[0, 'amc8-1-10'], [10, 'amc8-10-15'], [15, 'amc8-15-20'], [20, 'amc8-20-25']]) {
    const h = await placedLearner(through);
    assert.equal(h.context.AMC8Engine.resolvePracticeTarget(allQuestions(h), h.api.state).id, expected);
    assert.equal(h.api.state.profile.practiceTarget, 'auto');
    assert.equal(h.api.state.sessions.length, 1);
  }
  const h = await placedLearner(10, 10);
  const score = h.context.AMC8Engine.scoreSession(allQuestions(h), h.api.state.sessions[0]);
  assert.equal(score.correct, 10, 'correct guesses still count in the official raw score');
  assert.equal(h.context.AMC8Engine.resolvePracticeTarget(allQuestions(h), h.api.state).id, 'amc8-1-10', 'guessed correctness does not advance the recommended range');
});

test('all manual practice targets filter the 396-question browser and survive reload without clearing placement', async () => {
  const cases = [['amc8-1-10', 1, 3], ['amc8-10-15', 4, 6], ['amc8-15-20', 7, 10], ['amc8-20-25', 10, 18]];
  const h = await placedLearner(10);
  const sessions = clone(h.api.state.sessions);
  for (const [target, min, max] of cases) {
    changeTarget(h, target);
    const saved = JSON.parse(h.localStorage.data.get(KEY));
    assert.equal(saved.profile.practiceTarget, target);
    const reloaded = await personalStudio({local: saved, hash: '#library'});
    assert.deepEqual(clone(reloaded.api.state.sessions), sessions);
    const resolved = reloaded.context.AMC8Engine.resolvePracticeTarget(allQuestions(reloaded), reloaded.api.state);
    assert.equal(resolved.mode, 'manual'); assert.equal(resolved.id, target);
    const ids = [...reloaded.html.matchAll(/data-action="practice-question"\s+data-id="([^"]+)"/g)].map(match => match[1]);
    assert.ok(ids.length > 0);
    for (const id of ids) {
      const q = allQuestions(reloaded).find(question => question.id === id);
      assert.ok(q && reloaded.context.AMC8Engine.questionInPracticeTarget(q, resolved), 'the library never leaks questions outside ' + target);
    }
    const plan = reloaded.context.AMC8Engine.buildDailyPlan(allQuestions(reloaded), reloaded.api.state, '2026-12-23');
    assert.ok(plan.questionIds.length > 0);
    for (const id of plan.questionIds) {
      const q = allQuestions(reloaded).find(question => question.id === id);
      assert.ok(q && reloaded.context.AMC8Engine.questionInPracticeTarget(q, resolved), 'new daily practice follows ' + target);
    }
  }
  changeTarget(h, 'auto');
  assert.equal(h.context.AMC8Engine.resolvePracticeTarget(allQuestions(h), h.api.state).id, 'amc8-10-15');
  assert.deepEqual(clone(h.api.state.sessions), sessions);
});

test('a new target cannot bypass filtering or replace an already started daily set', async () => {
  const h = await placedLearner(0);
  changeTarget(h, 'amc8-1-10');
  const outside = h.context.AMC10_BANK.questions.find(q => q.number === 18);
  await h.click('practice-question', {id: outside.id});
  h.document.getElementById('stretch-count').value = '3';
  await h.click('start-stretch-set');
  assert.equal(h.api.state.activeSession, null);
  h.navigate('#daily'); await h.click('start-daily'); h.api.render(); await h.settle();
  const s = h.api.state.activeSession, beforeIds = clone(s.questionIds), id = beforeIds[0];
  h.api.chooseAnswer('B'); await h.click('guess-question'); h.advance(4500);
  changeTarget(h, 'amc8-20-25');
  assert.deepEqual(clone(s.questionIds), beforeIds);
  assert.equal(s.answers[id], 'B'); assert.equal(s.guesses[id], true);
  assert.equal(s.questionSeconds[id], 4.5); assert.equal(s.paused, true);
  const next = h.context.AMC8Engine.buildDailyPlan(allQuestions(h), h.api.state, '2026-12-23');
  for (const nextId of next.questionIds) {
    const q = allQuestions(h).find(question => question.id === nextId);
    assert.ok(q && h.context.AMC8Engine.questionInPracticeTarget(q, h.context.AMC8Engine.resolvePracticeTarget(allQuestions(h), h.api.state)));
  }
});

test('Home freezes the question and 40-minute clocks until Continue is clicked', async () => {
  const h = await runningPlacement();
  const s = h.api.state.activeSession, id = s.questionIds[0];
  h.advance(12250); h.api.chooseAnswer('B'); await h.click('guess-question');
  h.navigate('#home');
  assert.equal(s.paused, true); assert.equal(s.durationSeconds, 12.25);
  assert.equal(s.questionSeconds[id], 12.25);
  assert.equal(h.api.sessionTimer.remaining(s), 2387.75);
  assert.match(h.html, /data-action="resume-session"/);
  h.advance(7200000); h.tick(); await h.settle();
  assert.equal(h.api.state.activeSession.id, s.id);
  assert.equal(s.durationSeconds, 12.25); assert.equal(s.questionSeconds[id], 12.25);
  await resume(h);
  assert.equal(h.location.hash, '#session'); assert.equal(s.paused, false);
  assert.equal(s.answers[id], 'B'); assert.equal(s.guesses[id], true);
  h.advance(7750); h.api.saveState();
  assert.equal(s.durationSeconds, 20); assert.equal(s.questionSeconds[id], 20);
});

test('Pause blocks question edits, guessing and navigation until Resume', async () => {
  const h = await runningPlacement();
  const s = h.api.state.activeSession, id = s.questionIds[0];
  h.api.chooseAnswer('A'); await h.click('guess-question'); h.advance(3500);
  await h.click('pause-session');
  const before = clone({answers: s.answers, guesses: s.guesses, flags: s.flags, currentIndex: s.currentIndex});
  assert.equal(s.paused, true); assert.equal(s.durationSeconds, 3.5);
  assert.match(h.html, /data-action="resume-session"/);
  assert.doesNotMatch(h.html, /data-action="answer"/);
  for (const [action, data] of [['answer', {letter: 'B'}], ['clear-answer', {}], ['guess-question', {}],
    ['next-question', {}], ['jump-question', {index: '4'}], ['flag-question', {}]]) await h.click(action, data);
  h.api.chooseAnswer('C'); h.api.jumpQuestion(2); h.emit('keydown', {key: 'D', preventDefault() {}});
  h.advance(90000); h.tick(); h.api.render(); await h.settle();
  assert.deepEqual(clone({answers: s.answers, guesses: s.guesses, flags: s.flags, currentIndex: s.currentIndex}), before);
  assert.equal(s.durationSeconds, 3.5); assert.equal(s.questionSeconds[id], 3.5);
  await resume(h); h.advance(2500); h.api.saveState();
  assert.equal(s.durationSeconds, 6); assert.equal(s.questionSeconds[id], 6);
});

test('tab hiding and page exit pause both clocks even after returning to the visible page', async () => {
  for (const event of ['visibilitychange', 'window:pagehide']) {
    const h = await runningPlacement();
    const s = h.api.state.activeSession, id = s.questionIds[0];
    h.advance(2750);
    if (event === 'visibilitychange') h.document.hidden = true;
    await h.emit(event);
    assert.equal(s.paused, true); assert.equal(s.durationSeconds, 2.75);
    h.advance(120000); h.tick(); h.document.hidden = false;
    await h.emit(event === 'visibilitychange' ? 'visibilitychange' : 'window:pageshow');
    h.advance(30000); h.tick();
    assert.equal(s.paused, true); assert.equal(s.durationSeconds, 2.75);
    assert.equal(s.questionSeconds[id], 2.75);
    await resume(h); h.advance(1250); h.api.saveState();
    assert.equal(s.durationSeconds, 4); assert.equal(s.questionSeconds[id], 4);
  }
});

test('reload keeps the exact current question, answers and guesses while a long break consumes no time', async () => {
  const h = await runningPlacement();
  h.advance(8750); h.api.chooseAnswer('C'); await h.click('guess-question');
  h.api.jumpQuestion(1); await h.settle(); h.advance(1250); h.api.saveState();
  const saved = JSON.parse(h.localStorage.data.get(KEY)), before = clone(saved.activeSession);
  const reloaded = await personalStudio({local: saved, hash: '#home', startAt: NOW + 172800000});
  const s = reloaded.api.state.activeSession;
  for (const key of ['id', 'questionIds', 'answers', 'guesses', 'currentIndex', 'questionSeconds', 'durationSeconds']) {
    assert.deepEqual(clone(s[key]), before[key], key + ' survives a later reload');
  }
  assert.equal(s.paused, true); assert.match(reloaded.html, /data-action="resume-session"/);
  reloaded.advance(3600000); reloaded.tick();
  assert.equal(s.durationSeconds, 10);
  await resume(reloaded); reloaded.advance(2000); reloaded.api.saveState();
  assert.equal(s.durationSeconds, 12); assert.equal(s.questionSeconds[s.questionIds[1]], 3.25);
});

test('full-paper, daily, practice and stretch totals exclude time on Settings and long breaks', async () => {
  for (const kind of ['year', 'daily', 'practice', 'stretch']) {
    const h = await placedLearner(20);
    const ids = kind === 'year' ? clone(h.context.AMC8Engine.buildFullPaper(allQuestions(h), 2019))
      : [h.context.AMC10_BANK.questions.find(q => q.number === (kind === 'stretch' ? 16 : 10)).id];
    await h.api.startSession(kind, ids, 'Synthetic ' + kind, kind === 'year' ? {year: 2019} : {});
    h.api.render(); await h.settle();
    const s = h.api.state.activeSession;
    h.advance(4250); h.navigate('#settings');
    assert.equal(s.paused, true); assert.equal(s.durationSeconds, 4.25);
    h.advance(86400000); h.tick(); await h.settle();
    assert.equal(s.durationSeconds, 4.25); assert.equal(s.questionSeconds[ids[0]], 4.25);
    await resume(h); h.advance(7250); await h.api.submitSession(true);
    const completed = h.api.state.sessions.find(session => session.id === s.id);
    assert.ok(completed); assert.equal(completed.durationSeconds, 11.5);
    assert.equal(completed.questionSeconds[ids[0]], 11.5);
  }
});

test('the 40-minute limit expires on active work and caps a delayed callback after a day-long pause', async () => {
  const h = await runningPlacement();
  const s = h.api.state.activeSession, id = s.questionIds[0];
  h.api.chooseAnswer('A'); h.advance(60000); h.tick(); await h.click('pause-session');
  assert.equal(h.api.sessionTimer.remaining(s), 2340);
  h.advance(86400000); h.tick(); await h.settle();
  assert.equal(h.api.state.activeSession.id, s.id);
  await resume(h); h.advance(2339000); h.tick(); await h.settle();
  assert.equal(h.api.sessionTimer.remaining(s), 1);
  h.advance(2000); h.tick(); await h.settle();
  assert.equal(h.api.state.activeSession, null);
  const completed = h.api.state.sessions.find(session => session.id === s.id);
  assert.equal(completed.durationSeconds, 2400); assert.equal(completed.questionSeconds[id], 2400);
  assert.equal(completed.answers[id], 'A');
});

test('late source preparation or rendering cannot restart clocks after leaving or clicking Pause', async () => {
  for (const leaving of ['home', 'hidden']) {
    const gate = deferred();
    const h = await personalStudio({preload: () => gate.promise});
    const pending = h.api.startSession('placement', h.api.placementIds(), 'Synthetic pending', {year: 2024});
    await h.settle(); h.advance(5000);
    if (leaving === 'home') h.navigate('#home');
    else {
      h.document.hidden = true; await h.emit('visibilitychange');
      h.document.hidden = false; await h.emit('visibilitychange');
    }
    const route = h.location.hash;
    gate.resolve(); await pending; await h.settle();
    assert.equal(h.api.state.activeSession, null); assert.equal(h.location.hash, route);
    assert.deepEqual(h.renderCalls, []);
  }
  const gate = deferred();
  const h = await runningPlacement({renderQuestion: () => gate.promise});
  const s = h.api.state.activeSession;
  h.advance(10000); await h.click('pause-session'); gate.resolve(); await h.settle();
  h.advance(60000); h.tick();
  assert.equal(s.paused, true); assert.equal(s.durationSeconds, 0);
  await resume(h); h.advance(3000); h.api.saveState();
  assert.equal(s.durationSeconds, 3); assert.equal(s.questionSeconds[s.questionIds[0]], 3);
});

test('submission confirmation time is excluded and cancel resumes the same clocks', async () => {
  const h = await runningPlacement();
  const s = h.api.state.activeSession, id = s.questionIds[0];
  h.advance(3000);
  const pending = h.api.submitSession(false); await h.settle();
  assert.ok(h.document.dialog); h.advance(30000); h.tick();
  assert.equal(h.api.sessionTimer.seconds(s), 3); assert.equal(s.questionSeconds[id], 3);
  h.cancel(); await pending; await h.settle(); h.advance(2000);
  const finishing = h.api.submitSession(false); await h.settle();
  h.advance(5000); h.tick(); h.confirm(); await finishing;
  const completed = h.api.state.sessions.find(session => session.id === s.id);
  assert.equal(completed.durationSeconds, 5); assert.equal(completed.questionSeconds[id], 5);
});

test('remote v2 progress restores paused and round-trips targets, guesses and fractional active time across devices', async () => {
  const local = progress(), remote = progress(true);
  remote.profile.practiceTarget = 'amc8-20-25';
  remote.notes[q2] = 'Synthetic remote note';
  Object.assign(remote.activeSession, {timerVersion: 2, paused: false, durationSeconds: 37.625,
    questionSeconds: {[q1]: 22.125, [q2]: 15.5}, currentIndex: 1, deadline: NOW - 1000});
  const h = harness({local, baseline: local, remote}); await h.boot;
  const s = h.api.state.activeSession;
  assert.equal(s.id, remote.activeSession.id); assert.equal(s.paused, true); assert.equal(s.timerVersion, 2);
  assert.equal(s.durationSeconds, 37.625); assert.equal(s.currentIndex, 1);
  assert.equal(s.deadline, undefined); assert.equal(s.lastTickAt, undefined);
  assert.equal(s.guesses[q1], true); assert.equal(s.guesses[q2], false);
  assert.equal(h.api.state.profile.practiceTarget, 'amc8-20-25');
  assert.equal(h.network.writes.length, 0, 'a remote pull never silently overwrites newer work');
  h.advance(172800000); h.tick();
  assert.equal(s.durationSeconds, 37.625); assert.equal(h.api.state.sessions.length, 0);
  assert.equal(await h.api.syncNow('manual'), true);
  const sent = clone(h.network.remote);
  const other = harness({local: sent, baseline: sent, remote: sent, startAt: NOW + 259200000});
  await other.boot;
  assert.equal(other.api.conflict, null);
  assert.equal(other.api.state.activeSession.durationSeconds, 37.625);
  assert.equal(other.api.state.activeSession.paused, true);
  assert.deepEqual(clone(other.api.state.activeSession.guesses), remote.activeSession.guesses);
  assert.equal(other.api.state.notes[q2], remote.notes[q2]);
  assert.equal(other.api.state.profile.practiceTarget, 'amc8-20-25');
  assert.equal(other.network.writes.length, 0, 'an unchanged second device does not upload on startup');
});

test('restoring a v2 backup keeps active time paused and disconnects before replacing the connected device copy', async () => {
  const local = progress(true), imported = progress(true);
  Object.assign(imported.activeSession, {timerVersion: 2, paused: false, durationSeconds: 42.75,
    questionSeconds: {[q1]: 42.75}, currentIndex: 1});
  imported.profile.practiceTarget = 'amc8-15-20';
  const h = harness({local}); await h.boot;
  const text = JSON.stringify(imported);
  const pending = h.api.importBackup({target: {files: [{size: Buffer.byteLength(text), text: async () => text}], value: 'synthetic-backup.json'}});
  await settleUntil(() => h.document.dialog !== null); h.confirm(); await pending;
  assert.equal(h.api.meta, null); assert.equal(h.api.token, '');
  assert.equal(h.api.state.activeSession.paused, true); assert.equal(h.api.state.activeSession.durationSeconds, 42.75);
  assert.equal(h.api.state.profile.practiceTarget, 'amc8-15-20');
  assert.equal(h.api.state.activeSession.answers[q1], 'B'); assert.equal(h.api.state.activeSession.guesses[q1], true);
  h.advance(86400000); h.tick(); h.tick(60000); await h.settle();
  assert.equal(h.api.state.activeSession.durationSeconds, 42.75);
  assert.equal(h.network.writes.length, 0); assert.equal(h.network.remote.activeSession.durationSeconds, local.activeSession.durationSeconds);
});

test('one-second timer persistence never uploads and private device switching stores a paused snapshot without a token', async () => {
  const initial = progress();
  const h = await runningPlacement({local: initial, baseline: initial, remote: initial, connected: true});
  const s = h.api.state.activeSession, id = s.questionIds[0];
  const initialReads = h.network.reads.length, initialWrites = h.network.writes.length;
  for (let i = 0; i < 60; i++) { h.advance(1000); h.tick(); await h.settle(); }
  assert.equal(s.durationSeconds, 60); assert.equal(s.questionSeconds[id], 60);
  assert.equal(h.network.reads.length, initialReads); assert.equal(h.network.writes.length, initialWrites);
  assert.equal(JSON.parse(h.localStorage.data.get(KEY)).activeSession.durationSeconds, 60);
  await h.click('sync-switch'); await h.settle();
  assert.equal(h.api.state.activeSession.paused, true);
  assert.equal(h.location.hash, '#home');
  assert.equal(h.network.remote.activeSession.paused, true);
  assert.equal(h.network.remote.activeSession.durationSeconds, 60);
  assert.equal(h.network.remote.activeSession.deadline, undefined);
  assert.doesNotMatch(JSON.stringify(h.network.remote), /synthetic-test-token|github-sync|private-practice/);
  h.advance(86400000); h.tick(); h.tick(60000); await h.settle();
  assert.equal(s.durationSeconds, 60);
  assert.equal(h.network.writes.length, initialWrites + 1, 'an idle paused clock does not create a new remote progress version');
});

test('private sync setup remains opt-in with token storage separate from learner progress', async () => {
  for (const remember of [false, true]) {
    const local = progress();
    const h = harness({local, remote: local, connected: false}); await h.boot;
    assert.equal(h.network.reads.length, 0); assert.equal(h.network.writes.length, 0);
    h.location.hash = '#settings'; h.api.renderSettings();
    const form = h.document.getElementById('github-sync-form');
    form.values = {owner: 'synthetic-parent', repo: 'synthetic-private-progress', token: 'synthetic-connect-token', remember: remember ? 'on' : null};
    form.elements = {token: {value: 'synthetic-connect-token'}};
    let prevented = false;
    await form.fire('submit', {target: form, preventDefault() { prevented = true; }});
    assert.equal(prevented, true);
    assert.equal(h.api.token, 'synthetic-connect-token');
    assert.equal(h.api.meta.config.owner, 'synthetic-parent');
    assert.equal(h.api.meta.config.repo, 'synthetic-private-progress');
    assert.equal(form.elements.token.value, '');
    assert.equal((remember ? h.localStorage : h.sessionStorage).getItem(TOKEN_KEY), 'synthetic-connect-token');
    assert.equal((remember ? h.sessionStorage : h.localStorage).getItem(TOKEN_KEY), null);
    assert.doesNotMatch(h.localStorage.getItem(KEY) || '', /synthetic-connect-token/);
    assert.doesNotMatch(JSON.stringify(h.api.meta), /synthetic-connect-token/);
    assert.doesNotMatch(JSON.stringify(h.network.remote), /synthetic-connect-token/);
    assert.deepEqual(h.outbound, []);
  }
});

test('a private-sync conflict stops both live clocks and preserves complete local and remote recovery copies', async () => {
  const initial = progress();
  const h = await runningPlacement({local: initial, baseline: initial, remote: initial, connected: true});
  const s = h.api.state.activeSession, id = s.questionIds[0];
  h.api.chooseAnswer('B'); await h.click('guess-question'); h.advance(6250); h.api.saveState();
  const remote = progress(true);
  remote.notes[q2] = 'Synthetic laptop conflict note';
  Object.assign(remote.activeSession, {timerVersion: 2, paused: true, durationSeconds: 12.125});
  h.network.remote = clone(remote); h.network.sha = 'c'.repeat(40);
  assert.equal(await h.api.syncNow('manual'), false);
  assert.ok(h.api.conflict); assert.equal(h.api.studyBlocked(), true);
  assert.equal(s.paused, true); assert.equal(s.durationSeconds, 6.25); assert.equal(s.questionSeconds[id], 6.25);
  const recovery = JSON.parse(h.localStorage.getItem(SYNC_KEY + '-recovery'));
  assert.equal(recovery.thisDevice.activeSession.id, s.id);
  assert.equal(recovery.thisDevice.activeSession.answers[id], 'B');
  assert.equal(recovery.thisDevice.activeSession.guesses[id], true);
  assert.equal(recovery.thisDevice.activeSession.durationSeconds, 6.25);
  assert.equal(recovery.github.activeSession.id, remote.activeSession.id);
  assert.equal(recovery.github.notes[q2], remote.notes[q2]);
  assert.equal(h.network.writes.length, 0, 'a conflict never uploads either copy without a choice');
  h.advance(86400000); h.tick(); h.tick(60000); h.api.chooseAnswer('D');
  assert.equal(s.durationSeconds, 6.25); assert.equal(s.answers[id], 'B');
  assert.equal(h.network.writes.length, 0);
  assert.doesNotMatch(JSON.stringify(recovery), /synthetic-test-token/);
});

test('another tab changing local progress freezes this tab without overwriting the newer device copy', async () => {
  const initial = progress();
  const h = await runningPlacement({local: initial, baseline: initial, remote: initial, connected: true});
  const s = h.api.state.activeSession, id = s.questionIds[0];
  h.api.chooseAnswer('E'); await h.click('guess-question'); h.advance(2500); h.api.saveState();
  const otherTab = clone(h.api.state); otherTab.notes[id] = 'Synthetic other-tab note';
  const otherText = JSON.stringify(otherTab), reads = h.network.reads.length;
  h.localStorage.setItem(KEY, otherText);
  h.emit('window:storage', {key: KEY, newValue: otherText});
  assert.equal(h.api.studyBlocked(), true); assert.equal(s.paused, true);
  assert.equal(h.api.sessionTimer.isRunning(s), false); assert.equal(h.api.questionTimer.isRunning(s, id), false);
  h.advance(3600000); h.tick(); h.tick(60000);
  h.api.chooseAnswer('B'); await h.click('resume-session');
  assert.equal(h.api.saveState(), false); assert.equal(await h.api.syncNow('manual'), false);
  assert.equal(h.localStorage.getItem(KEY), otherText, 'the blocked tab never writes over the copy that triggered its protection');
  assert.equal(s.answers[id], 'E'); assert.equal(s.guesses[id], true);
  assert.equal(s.durationSeconds, 2.5); assert.equal(s.questionSeconds[id], 2.5);
  assert.equal(h.network.reads.length, reads); assert.equal(h.network.writes.length, 0);
});

test('foreground synchronization can replace a paused copy but never resumes the restored remote clock', async () => {
  const local = progress(true);
  Object.assign(local.activeSession, {timerVersion: 2, paused: true, durationSeconds: 12.125});
  const h = await personalStudio({local, baseline: local, remote: local, connected: true, hash: '#session'});
  const remote = clone(local);
  remote.activeSession.answers[q2] = 'D'; remote.activeSession.guesses[q2] = true;
  Object.assign(remote.activeSession, {paused: false, durationSeconds: 37.625,
    questionSeconds: {[q1]: 12.125, [q2]: 25.5}, currentIndex: 1, deadline: NOW + 2400000});
  h.document.hidden = true; await h.emit('visibilitychange');
  h.network.remote = remote; h.network.sha = 'd'.repeat(40);
  h.advance(16000); h.document.hidden = false; await h.emit('visibilitychange'); await h.settle();
  const s = h.api.state.activeSession;
  assert.equal(h.api.conflict, null); assert.equal(s.answers[q2], 'D'); assert.equal(s.guesses[q2], true);
  assert.equal(s.currentIndex, 1); assert.equal(s.durationSeconds, 37.625);
  assert.equal(s.deadline, undefined); assert.equal(s.lastTickAt, undefined);
  assert.equal(s.paused, true); assert.equal(h.api.sessionTimer.isRunning(s), false);
  assert.equal(h.api.questionTimer.isRunning(s, q2), false);
  assert.match(h.html, /data-action="resume-session"/);
  assert.doesNotMatch(h.html, /data-action="answer"/);
  h.advance(3600000); h.tick();
  assert.equal(s.durationSeconds, 37.625); assert.equal(s.questionSeconds[q2], 25.5);
  assert.equal(h.network.writes.length, 0);
});


test('Albert can start a clearly labeled GPT mock without PDF preparation and review its worked solutions after submission', async () => {
  const h = await personalStudio({hash:'#mocks'});
  assert.equal((h.html.match(/data-action="start-mock"/g) || []).length, 15);
  assert.match(h.html, /GPT-generated/);
  const pending = h.click('start-mock', {mock:'11'});
  await h.settle(); h.confirm(); await pending;
  h.api.render(); await h.settle();
  const s = h.api.state.activeSession, id = s.questionIds[0];
  assert.equal(s.kind,'mock'); assert.equal(s.mockNumber,11);
  assert.equal(s.questionIds.length,25); assert.equal(s.timed,true);
  assert.equal(h.preloads.length,0);
  assert.match(h.document.getElementById('active-question').innerHTML,/data-gpt-question-id/);
  assert.doesNotMatch(h.html,/data-gpt-solution-id/);
  const q = h.context.GPT_BANK.questions.find(item => item.id === id);
  h.api.chooseAnswer(q.answer); await h.click('guess-question');
  h.advance(3250); h.navigate('#home');
  assert.equal(s.paused,true); assert.equal(s.durationSeconds,3.25);
  h.advance(3600000); h.tick(); assert.equal(s.durationSeconds,3.25);
  await resume(h); h.advance(1750); await h.api.submitSession(true); h.api.render(); await h.settle();
  assert.match(h.html,/GPT-generated full mock/);
  assert.match(h.html,/practice score out of 25/);
  const completed = h.api.state.sessions.find(item => item.id === s.id);
  assert.equal(completed.durationSeconds,5); assert.equal(completed.guesses[id],true);
  await h.click('toggle-review',{id}); await h.settle();
  assert.match(h.html,/GPT-generated worked solution/);
  assert.match(h.html,/Watch for:/);
  assert.equal(h.network.reads.length,0); assert.equal(h.network.writes.length,0);
});

test('Albert’s chosen GPT problem creates an equal-source practice pair and new odd-size preferences use even sets', async () => {
  const h = await personalStudio({hash:'#library'});
  const q = h.context.GPT_BANK.questions.find(item => item.id === 'amc8-original-01-01');
  assert.match(h.html,/Practice pair/);
  await h.click('practice-question',{id:q.id,practiceTier:'all'}); h.api.render(); await h.settle();
  const s = h.api.state.activeSession;
  assert.equal(s.questionIds.length,2); assert.equal(s.questionIds[0],q.id);
  assert.equal(s.questionIds.filter(id => h.context.GPT_BANK.questions.some(item => item.id === id)).length,1);
  assert.equal(s.questionIds.filter(id => h.context.AMC10_BANK.questions.some(item => item.id === id)).length,1);
  await h.api.submitSession(true); h.api.state.profile.dailyCount=5; h.api.saveState();
  h.navigate('#daily');
  assert.match(h.html,/3 GPT-generated · 3 AMC 10/);
  assert.equal(h.api.state.profile.dailyCount,5);
  assert.equal(h.network.reads.length,0); assert.equal(h.network.writes.length,0);
});

test('opt-in private sync round-trips a paused GPT mock without embedding generated problem content', async () => {
  const initial = progress();
  const h = await personalStudio({local:initial,baseline:initial,remote:initial,connected:true});
  const ids = clone(h.context.AMC8Engine.buildMockPaper(allQuestions(h),3));
  await h.api.startSession('mock',ids,'GPT-generated Mock 03',{mockNumber:3}); h.api.render(); await h.settle();
  const s = h.api.state.activeSession, id = ids[0];
  h.api.chooseAnswer('B'); await h.click('guess-question'); h.advance(4125); h.navigate('#home');
  assert.equal(await h.api.syncNow('manual'),true);
  const sent = h.network.writes.at(-1).sent;
  assert.equal(sent.activeSession.kind,'mock'); assert.equal(sent.activeSession.mockNumber,3);
  assert.equal(sent.activeSession.paused,true); assert.equal(sent.activeSession.durationSeconds,4.125);
  assert.equal(sent.activeSession.questionSeconds[id],4.125); assert.equal(sent.activeSession.guesses[id],true);
  const q = h.context.GPT_BANK.questions.find(item => item.id === id);
  assert.equal(JSON.stringify(sent).includes(q.statement),false,'progress sync contains attempts and IDs, not problem bodies');
  const restored = await personalStudio({local:sent,hash:'#session'});
  assert.equal(restored.api.state.activeSession.mockNumber,3);
  assert.equal(restored.api.state.activeSession.paused,true);
  assert.deepEqual(clone(restored.api.state.activeSession.questionIds),ids);
  assert.equal(restored.api.state.activeSession.answers[id],'B');
});


test('End session immediately stops both clocks and archives partial work without completion credit', async () => {
  const h = await runningPlacement();
  const s = h.api.state.activeSession, first = s.questionIds[0], second = s.questionIds[1];
  h.advance(8750); h.api.chooseAnswer('B');
  await h.click('guess-question'); await h.click('flag-question');
  h.api.jumpQuestion(1); await h.settle(); h.advance(1250);
  const pending = h.click('end-session'); await h.settle();
  assert.match(h.document.dialog.innerHTML, /End this session\?/);
  assert.match(h.document.dialog.innerHTML, /will not count as a completed test or change practice recommendations/);
  assert.equal(s.paused, true); assert.equal(s.durationSeconds, 10);
  assert.equal(s.questionSeconds[first], 8.75); assert.equal(s.questionSeconds[second], 1.25);
  h.advance(3600000); h.tick(); await h.api.submitSession(true);
  assert.equal(h.api.state.activeSession.id, s.id, 'expiry cannot submit while termination is open');
  assert.equal(s.durationSeconds, 10);
  h.confirm(); await pending; h.api.render(); await h.settle();
  assert.equal(h.api.state.activeSession, null);
  const ended = h.api.state.sessions.find(item => item.id === s.id);
  assert.ok(ended.endedAt); assert.equal(ended.submittedAt, undefined);
  assert.equal(ended.answers[first], 'B'); assert.equal(ended.guesses[first], true);
  assert.deepEqual(Array.from(ended.flags), [first]); assert.equal(ended.currentIndex, 1);
  assert.equal(ended.durationSeconds, 10); assert.equal(ended.questionSeconds[second], 1.25);
  const stats = h.context.AMC8Engine.summarize(allQuestions(h), h.api.state);
  assert.equal(stats.placementComplete, false); assert.equal(stats.uniqueAttempted, 0);
  assert.equal(h.location.hash, '#home');
  h.navigate('#review/' + ended.id);
  assert.match(h.html, /Saved work &amp; review|Saved work & review/);
  assert.match(h.html, /Ended early · Not scored/); assert.match(h.html, /Flagged/);
  assert.doesNotMatch(h.html, /score-circle|Session completed|out of 25|Invalid Date/);
  const saved = JSON.parse(h.localStorage.data.get(KEY));
  assert.equal(saved.activeSession, null); assert.equal(saved.sessions.at(-1).id, ended.id);
  assert.deepEqual(h.outbound, []);
});

test('cancelling End session keeps answers and clocks paused until an explicit Resume', async () => {
  const h = await runningPlacement();
  const s = h.api.state.activeSession, id = s.questionIds[0];
  h.advance(3250); h.api.chooseAnswer('D');
  const pending = h.click('end-session'); await h.settle();
  h.advance(45000); h.tick();
  h.cancel(); await pending; await h.settle();
  assert.equal(h.api.state.activeSession.id, s.id); assert.equal(s.answers[id], 'D');
  assert.equal(s.paused, true); assert.match(h.html, /Session paused/);
  assert.match(h.html, /data-action="end-session"/);
  h.advance(60000); h.tick(); assert.equal(s.durationSeconds, 3.25);
  assert.equal(h.api.state.sessions.length, 0);
  await resume(h); h.advance(1750); h.api.saveState();
  assert.equal(s.durationSeconds, 5); assert.equal(s.questionSeconds[id], 5);
});

test('End session is available from the paused view and Home and permits a fresh placement', async () => {
  for (const where of ['pause', 'home']) {
    const h = await runningPlacement();
    const old = h.api.state.activeSession;
    h.advance(2000); h.api.chooseAnswer('C');
    if (where === 'pause') await h.click('pause-session'); else h.navigate('#home');
    assert.match(h.html, /data-action="end-session"/);
    const pending = h.click('end-session'); await h.settle(); h.confirm(); await pending;
    h.api.render();
    assert.equal(h.api.state.activeSession, null);
    const next = h.click('start-placement'); await h.settle();
    assert.match(h.document.dialog.innerHTML, /Ready to begin/);
    h.confirm(); await next; h.api.render(); await h.settle();
    assert.equal(h.api.state.activeSession.kind, 'placement');
    assert.notEqual(h.api.state.activeSession.id, old.id);
    assert.equal(h.api.state.sessions.find(s => s.id === old.id).submittedAt, undefined);
  }
});

test('a failed archive write restores the same paused active session and can be retried', async () => {
  const h = await runningPlacement();
  const s = h.api.state.activeSession, id = s.questionIds[0];
  h.advance(6500); h.api.chooseAnswer('A'); await h.click('guess-question');
  const pending = h.click('end-session'); await h.settle();
  h.localStorage.failWrites = true; h.confirm(); await pending; await h.settle();
  assert.equal(h.api.state.activeSession, s);
  assert.equal(s.paused, true); assert.equal(s.answers[id], 'A'); assert.equal(s.guesses[id], true);
  assert.equal(s.durationSeconds, 6.5); assert.equal(s.questionSeconds[id], 6.5);
  assert.equal(h.api.state.sessions.length, 0);
  assert.equal(JSON.parse(h.localStorage.data.get(KEY)).activeSession.id, s.id);
  h.advance(50000); h.tick(); assert.equal(s.durationSeconds, 6.5);
  h.localStorage.failWrites = false;
  const retry = h.click('end-session'); await h.settle(); h.confirm(); await retry;
  assert.equal(h.api.state.activeSession, null); assert.equal(h.api.state.sessions.length, 1);
  assert.equal(h.api.state.sessions[0].answers[id], 'A');
});

test('a session changed during the End dialog is not ended by stale confirmation', async () => {
  const h = await runningPlacement();
  const original = h.api.state.activeSession;
  const pending = h.click('end-session'); await h.settle();
  const replacement = {...original, id: 'synthetic-newer-session', answers: {[original.questionIds[0]]: 'E'}, paused: true};
  h.api.state.activeSession = replacement;
  h.confirm(); await pending; await h.settle();
  assert.equal(h.api.state.activeSession.id, replacement.id);
  assert.equal(h.api.state.activeSession.answers[original.questionIds[0]], 'E');
  assert.equal(h.api.state.sessions.length, 0);
  assert.equal(h.api.state.activeSession.paused, true);
});

test('an intervening local-tab write cannot be overwritten by End session', async () => {
  const h = await runningPlacement();
  const s = h.api.state.activeSession;
  h.advance(4250); h.api.chooseAnswer('C');
  const pending = h.click('end-session'); await h.settle();
  const remote = JSON.parse(h.localStorage.data.get(KEY));
  remote.activeSession.answers[s.questionIds[1]] = 'D';
  const remoteText = JSON.stringify(remote); h.localStorage.data.set(KEY, remoteText);
  h.confirm(); await pending; await h.settle();
  assert.equal(h.api.studyBlocked(), true);
  assert.equal(h.localStorage.data.get(KEY), remoteText);
  assert.equal(h.api.state.activeSession.id, s.id);
  assert.equal(h.api.state.activeSession.answers[s.questionIds[0]], 'C');
  assert.equal(h.api.state.activeSession.durationSeconds, 4.25);
  assert.equal(h.api.state.sessions.length, 0);
});

test('late question rendering cannot revive an ended session or restart a cancelled End dialog', async () => {
  for (const outcome of ['end', 'cancel']) {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const h = await runningPlacement({renderQuestion: () => gate});
    const s = h.api.state.activeSession;
    const pending = h.click('end-session'); await h.settle();
    release(); await h.settle(); h.advance(60000); h.tick();
    if (outcome === 'end') h.confirm(); else h.cancel();
    await pending; await h.settle(); h.advance(60000); h.tick();
    assert.equal(s.durationSeconds, 0);
    if (outcome === 'end') assert.equal(h.api.state.activeSession, null);
    else { assert.equal(h.api.state.activeSession.id, s.id); assert.equal(s.paused, true); }
  }
});

test('choosing another mock offers one combined end-and-start dialog and preserves only actual exposure', async () => {
  const h = await placedLearner(10);
  const E = h.context.AMC8Engine;
  await h.api.startSession('mock', E.buildMockPaper(allQuestions(h), 1), 'GPT-generated Mock 01', {mockNumber: 1});
  h.api.render(); await h.settle();
  const old = h.api.state.activeSession;
  h.advance(2500); h.api.chooseAnswer('B'); h.navigate('#mocks');
  const pending = h.click('start-mock', {mock: '2'}); await h.settle();
  assert.match(h.document.dialog.innerHTML, /End this session\?/);
  assert.match(h.document.dialog.innerHTML, /End and start new/);
  assert.match(h.document.dialog.innerHTML, /GPT-generated Mock 02/);
  h.confirm(); await pending; h.api.render(); await h.settle();
  const current = h.api.state.activeSession;
  assert.equal(h.document.dialog, null, 'there is no second start confirmation');
  assert.equal(current.mockNumber, 2); assert.notEqual(current.id, old.id);
  assert.equal(current.questionIds.length, 25); assert.equal(current.durationSeconds, 0);
  assert.equal(h.api.state.sessions.find(s => s.id === old.id).submittedAt, undefined);
  h.navigate('#mocks');
  const firstCard = h.html.match(/<article class="problem-card generated-mock-card">[\s\S]*?<\/article>/)[0];
  assert.match(firstCard, /Partly seen/); assert.match(firstCard, /Previously practiced: 1 of 25/);
  assert.doesNotMatch(firstCard, /Completed|Latest mock practice result/);
  h.navigate('#progress');
  assert.match(h.html, /Ended early · saved work/);
  assert.doesNotMatch(h.html, /Invalid Date/);
});

test('replacement daily and topic sets keep the equal source mix and captured selectors', async () => {
  const h = await placedLearner(0);
  h.navigate('#daily'); await h.click('start-daily'); h.api.render(); await h.settle();
  const first = h.api.state.activeSession;
  h.advance(1000); h.api.chooseAnswer('A'); h.navigate('#daily');
  const restarting = h.click('start-daily'); await h.settle(); h.confirm(); await restarting;
  h.api.render(); await h.settle();
  const second = h.api.state.activeSession;
  assert.notEqual(second.id, first.id); assert.equal(second.kind, 'daily');
  assert.equal(second.questionIds.length % 2, 0);
  assert.equal(second.questionIds.filter(id => id.startsWith('amc8-original-')).length, second.questionIds.length / 2);
  assert.deepEqual(Array.from(h.api.state.dailyPlans[second.date].questionIds), Array.from(second.questionIds));
  h.navigate('#library');
  h.document.getElementById('practice-count').value = '6';
  h.document.getElementById('practice-topic').value = 'Arithmetic';
  const selecting = h.click('start-practice-set'); await h.settle();
  h.document.getElementById('practice-count').value = '20';
  h.document.getElementById('practice-topic').value = 'Geometry';
  h.confirm(); await selecting; h.api.render(); await h.settle();
  const current = h.api.state.activeSession;
  assert.equal(current.kind, 'practice'); assert.equal(current.questionIds.length, 6);
  const questions = current.questionIds.map(id => allQuestions(h).find(q => q.id === id));
  assert.ok(questions.every(q => q.topic === 'Arithmetic'));
  assert.equal(questions.filter(h.context.AMC8Engine.isGpt).length, 3);
  assert.equal(questions.filter(h.context.AMC8Engine.isAmc10).length, 3);
  assert.equal(h.api.state.sessions.filter(s => s.endedAt).length, 2);
});

test('an empty prospective topic cannot end the current session', async () => {
  const h = await placedLearner(0);
  h.navigate('#daily'); await h.click('start-daily'); h.api.render(); await h.settle();
  const old = h.api.state.activeSession;
  h.navigate('#library');
  h.document.getElementById('practice-count').value = '6';
  h.document.getElementById('practice-topic').value = 'Synthetic unavailable topic';
  await h.click('start-practice-set'); await h.settle();
  assert.equal(h.document.dialog, null);
  assert.equal(h.api.state.activeSession.id, old.id);
  assert.equal(h.api.state.sessions.filter(s => s.endedAt).length, 0);
});

test('leaving during replacement paper preparation cannot resurrect either old or new test', async () => {
  let release, calls = 0;
  const gate = new Promise(resolve => { release = resolve; });
  const h = await runningPlacement({preload: () => ++calls === 1 ? Promise.resolve() : gate});
  const old = h.api.state.activeSession;
  h.advance(1750); h.api.chooseAnswer('B');
  const pending = h.click('start-placement'); await h.settle();
  h.confirm(); await pending; await h.settle();
  assert.equal(h.api.state.activeSession, null, 'the replacement clock waits for its PDF');
  assert.equal(h.api.state.sessions.find(s => s.id === old.id).durationSeconds, 1.75);
  h.navigate('#home'); const route = h.location.hash;
  release(); await h.settle(); h.advance(60000); h.tick(); await h.settle();
  assert.equal(h.api.state.activeSession, null); assert.equal(h.location.hash, route);
  assert.equal(h.api.state.sessions.length, 1);
});


test('ending a connected personal session syncs only the archived learner record and retains the connection', async () => {
  const h = harness({local: progress(true), fullUI: true, fullBank: true});
  await h.boot; await h.settle();
  const pending = h.click('end-session'); await h.settle(); h.confirm(); await pending;
  await h.settle(); if (h.api.inFlight) await h.api.inFlight;
  assert.equal(h.api.state.activeSession, null);
  assert.ok(h.api.state.sessions[0].endedAt); assert.equal(h.api.state.sessions[0].submittedAt, undefined);
  assert.ok(h.api.meta); assert.equal(h.api.token, 'synthetic-test-token');
  assert.ok(h.network.writes.length > 0);
  const sent = h.network.writes.at(-1).sent;
  assert.equal(sent.activeSession, null); assert.ok(sent.sessions[0].endedAt);
  assert.equal(sent.sessions[0].submittedAt, undefined);
  assert.ok(!JSON.stringify(sent).includes('synthetic-test-token'));
});

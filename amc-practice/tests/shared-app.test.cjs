'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {runtimeFile} = require('./paths.cjs');

// Exercise the real shared-studio controller with synthetic records. Only the
// browser display, clock, storage and source-PDF renderer are replaced.
const KEY = 'amc-practice-studio-v1';
const FOREIGN_KEY = 'albert-amc8-studio-v1';
const NOW = Date.parse('2026-12-22T18:00:00.000Z');
const source = name => fs.readFileSync(runtimeFile(name), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

function storage(initial = {}) {
  const data = new Map(Object.entries(initial)), calls = [];
  return {
    data, calls, failWrites: false,
    getItem(key) { calls.push({kind: 'read', key}); return data.has(key) ? data.get(key) : null; },
    setItem(key, value) {
      calls.push({kind: 'write', key});
      if (this.failWrites) throw new Error('Synthetic storage quota error');
      data.set(key, String(value));
    },
    removeItem(key) { calls.push({kind: 'remove', key}); data.delete(key); },
    clear() { calls.push({kind: 'clear'}); data.clear(); }
  };
}

function element(id, document) {
  const listeners = new Map(), children = new Map(), attributes = new Map();
  return {
    id, listeners, innerHTML: '', textContent: '', value: '', disabled: false,
    dataset: {}, isConnected: true, values: {},
    classList: {add() {}, remove() {}, toggle() {}},
    addEventListener(type, fn) { listeners.set(type, fn); },
    querySelector(selector) {
      if (!children.has(selector)) children.set(selector, element(selector, document));
      return children.get(selector);
    },
    appendChild() {}, prepend() {}, append() {}, replaceChildren() {},
    setAttribute(name, value) { attributes.set(name, String(value)); },
    getAttribute(name) { return attributes.get(name) ?? null; },
    focus() {}, scrollIntoView() {}, setSelectionRange() {}, click() {},
    showModal() { document.dialog = this; },
    close() { if (document.dialog === this) document.dialog = null; },
    remove() { this.isConnected = false; },
    fire(type, event) { return listeners.get(type)?.(event); },
    dispatchEvent(event) { return this.fire(event.type, event); }
  };
}

function harness({values = {}, local, qa = '', hash = '#home', failWrites = false, preload} = {}) {
  const key = KEY + (qa ? '-qa-' + qa : '');
  const foreign = 'Synthetic unrelated study data — do not read or alter';
  const initial = {
    [FOREIGN_KEY]: foreign,
    [FOREIGN_KEY + '-github-sync']: '{"synthetic":"unrelated metadata"}',
    [FOREIGN_KEY + '-github-sync-token']: 'synthetic-unrelated-secret',
    ...values,
    ...(local ? {[key]: JSON.stringify(local)} : {})
  };
  const localStorage = storage(initial), sessionStorage = storage();
  localStorage.failWrites = failWrites;
  const elements = new Map(), listeners = new Map(), intervals = [], network = [], renderCalls = [], preloads = [];
  let wallTime = NOW, monotonicTime = 0, hashValue = hash, nextId = 1;
  const document = {
    hidden: false, title: '', activeElement: null, dialog: null,
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, element(id, document));
      return elements.get(id);
    },
    querySelector(selector) { return selector === 'dialog[open]' ? this.dialog : this.getElementById(selector); },
    querySelectorAll() { return []; },
    createElement(tag) { return element(tag, document); },
    addEventListener(type, fn) { listeners.set(type, fn); },
    body: {appendChild() {}}
  };
  const location = {
    search: qa ? '?qa=' + qa : '',
    pathname: '/amc-practice/',
    get hash() { return hashValue; },
    set hash(value) { hashValue = value.startsWith('#') ? value : '#' + value; },
    reload() {}
  };
  class TestDate extends Date {
    constructor(...args) { super(...(args.length ? args : [wallTime])); }
    static now() { return wallTime; }
  }
  const prohibited = type => (...args) => { network.push({type, args}); throw new Error('Unexpected outbound ' + type); };
  const sandbox = {
    document, localStorage, sessionStorage, location, URLSearchParams, Date: TestDate,
    performance: {now: () => monotonicTime},
    crypto: {randomUUID: () => 'synthetic-session-' + nextId++},
    fetch: prohibited('fetch'), navigator: {sendBeacon: prohibited('beacon')},
    XMLHttpRequest: prohibited('XMLHttpRequest'), WebSocket: prohibited('WebSocket'),
    setInterval(fn, ms) { intervals.push({fn, ms}); return intervals.length; },
    clearInterval() {}, setTimeout() { return 1; }, clearTimeout() {},
    FormData: class { constructor(form) { this.values = form.values; } get(name) { return this.values[name] ?? null; } },
    history: {replaceState(_state, _title, url) { location.hash = url; }},
    addEventListener(type, fn) { listeners.set('window:' + type, fn); }, scrollTo() {},
    Blob, URL, Event
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  for (const file of ['engine.js', 'timing.js', 'data.js', 'amc10-data.js']) vm.runInContext(source(file), context, {filename: file});
  context.AMC8Viewer = {
    async preload(questions) { preloads.push(plain(questions)); if (preload) await preload(); return {done: 1, total: 1}; },
    async render(question) { renderCalls.push(question.id); return {ok: true}; },
    getCacheStatus: async () => [], clearCache: async () => {}, cacheAll: async () => ({done: 0, total: 0})
  };
  const app = source('app.js');
  const marker = '\n})();';
  assert.ok(app.endsWith(marker + '\n') || app.endsWith(marker), 'app IIFE boundary exists');
  const hooks = `
    window.__controller = {
      get state() { return state; }, get error() { return storageError; },
      hasLearnerName, placementComplete, studyBlocked, render, renderSettings,
      startSession, submitSession, chooseAnswer, jumpQuestion, saveState,
      importBackup, exportBackup, pauseQuestionTime,
      placementIds: () => E.buildPlacement(bank, {year: 2024})
    };
  })();`;
  // Hooks are injected in memory for tests, never served in the website.
  const at = app.lastIndexOf(marker);
  vm.runInContext(app.slice(0, at) + '\n' + hooks, context, {filename: 'app.js'});
  const result = {
    api: context.__controller, document, elements, location, localStorage, sessionStorage,
    intervals, network, preloads, renderCalls, context, key,
    get html() { return document.getElementById('app').innerHTML; },
    async settle() { for (let i = 0; i < 12; i++) await Promise.resolve(); },
    advance(ms) { wallTime += ms; monotonicTime += ms; },
    navigate(route) { location.hash = route; listeners.get('window:hashchange')?.(); },
    emit(type, event = {}) { return listeners.get(type)?.(event); },
    click(action, data = {}) {
      const button = {disabled: false, dataset: {action, ...data}};
      return listeners.get('click')({target: {closest: () => button}});
    },
    submitName(name) {
      const form = document.getElementById('welcome-form');
      assert.ok(form.listeners.has('submit'), 'welcome form has a local submit handler');
      let prevented = false;
      form.values = {name};
      form.fire('submit', {preventDefault() { prevented = true; }, target: form});
      assert.equal(prevented, true, 'name is not submitted as a browser form request');
      result.api.render();
    },
    confirm() {
      assert.ok(document.dialog, 'a confirmation is open');
      document.dialog.querySelector('[data-modal="confirm"]').fire('click');
    },
    assertIsolated() {
      assert.equal(localStorage.data.get(FOREIGN_KEY), foreign);
      assert.ok(localStorage.calls.every(call => call.key === key), 'only this studio’s own progress key is accessed');
      assert.deepEqual(sessionStorage.calls, [], 'no connection tokens are read or written');
      assert.deepEqual(network, [], 'no learner data leaves through a transport');
    }
  };
  return result;
}

test('a fresh visit asks for a name and never reads another studio’s data or credentials', () => {
  const h = harness({hash: '#library'});
  assert.equal(h.api.state.profile.name, '');
  assert.match(h.html, /id="welcome-form"/);
  assert.doesNotMatch(h.html, /data-action="practice-question"/);
  assert.equal(h.api.state.activeSession, null);
  h.assertIsolated();
});

test('name entry rejects blanks, trims valid input and leads to placement without starting its clock', () => {
  const h = harness();
  h.submitName('   ');
  assert.equal(h.api.hasLearnerName(), false);
  assert.equal(h.api.state.activeSession, null);
  h.submitName('  Synthetic Mira  ');
  assert.equal(h.api.state.profile.name, 'Synthetic Mira');
  assert.equal(JSON.parse(h.localStorage.data.get(KEY)).profile.name, 'Synthetic Mira');
  assert.equal(h.location.hash, '#placement');
  assert.match(h.html, /data-action="start-placement"/);
  assert.equal(h.api.state.activeSession, null);
  assert.deepEqual(h.preloads, [], 'instructions do not start or preload a timed test');
  h.assertIsolated();
});

test('direct routes and start actions cannot skip the initial placement', async () => {
  const h = harness();
  h.submitName('Synthetic learner');
  for (const route of ['#home', '#daily', '#library', '#papers', '#progress', '#review/invented']) {
    h.navigate(route);
    assert.equal(h.location.hash, '#placement');
    assert.match(h.html, /data-action="start-placement"/);
  }
  const id = h.context.AMC10_BANK.questions[0].id;
  await h.api.startSession('practice', [id], 'Synthetic bypass');
  await h.click('practice-question', {id});
  await h.click('start-daily');
  assert.equal(h.api.state.activeSession, null);
  assert.deepEqual(plain(h.api.state.dailyPlans), {}, 'a blocked daily action creates no plan');
  h.navigate('#settings');
  assert.match(h.html, /id="settings-form"/);
  h.assertIsolated();
});

test('the confirmed placement uses all 25 real 2024 questions and waits for the PDF before starting 40 minutes', async () => {
  let release;
  const preloadGate = new Promise(resolve => { release = resolve; });
  const h = harness({preload: () => preloadGate});
  h.submitName('Synthetic learner');
  const clicking = h.click('start-placement');
  assert.equal(h.api.state.activeSession, null);
  h.confirm();
  await clicking;
  await h.settle();
  assert.equal(h.preloads.length, 1);
  assert.equal(h.api.state.activeSession, null, 'PDF preparation does not consume test time');
  h.advance(5000);
  release();
  await h.settle();
  const s = h.api.state.activeSession;
  assert.ok(s);
  assert.equal(s.kind, 'placement');
  assert.equal(s.timed, true);
  assert.equal(s.deadline - Date.parse(s.startedAt), 2400000);
  assert.equal(Date.parse(s.startedAt), NOW + 5000);
  assert.deepEqual(plain(s.questionIds), Array.from({length: 25}, (_, i) => 'amc8-2024-' + String(i + 1).padStart(2, '0')));
  assert.equal(new Set(h.preloads[0].map(q => q.pdfUrl)).size, 1);
  h.assertIsolated();
});

test('answers, guesses and cumulative question time survive a same-browser reload', async () => {
  const h = harness();
  h.submitName('Synthetic learner');
  await h.api.startSession('placement', h.api.placementIds(), 'Synthetic placement', {year: 2024});
  h.api.render();
  await h.settle();
  const firstId = h.api.state.activeSession.questionIds[0];
  h.advance(12500);
  h.api.chooseAnswer('B');
  await h.click('guess-question');
  h.api.pauseQuestionTime();
  h.api.saveState();
  const saved = JSON.parse(h.localStorage.data.get(KEY));
  assert.equal(saved.activeSession.answers[firstId], 'B');
  assert.equal(saved.activeSession.guesses[firstId], true);
  assert.equal(saved.activeSession.questionSeconds[firstId], 12.5);
  const reloaded = harness({local: saved, hash: '#library'});
  await reloaded.settle();
  assert.equal(reloaded.location.hash, '#session');
  assert.equal(reloaded.api.state.activeSession.answers[firstId], 'B');
  assert.equal(reloaded.api.state.activeSession.guesses[firstId], true);
  assert.equal(reloaded.api.state.activeSession.questionSeconds[firstId], 12.5);
  assert.equal(reloaded.api.state.activeSession.deadline, saved.activeSession.deadline, 'reload does not reset the test deadline');
  assert.equal(reloaded.api.placementComplete(), false);
  h.assertIsolated(); reloaded.assertIsolated();
});

test('completion unlocks adaptive practice and results stay local during idle and connectivity events', async () => {
  const h = harness();
  h.submitName('Synthetic learner');
  await h.api.startSession('placement', h.api.placementIds(), 'Synthetic placement', {year: 2024});
  h.api.render(); await h.settle();
  h.api.chooseAnswer('A');
  await h.api.submitSession(true);
  assert.equal(h.api.state.activeSession, null);
  assert.equal(h.api.state.sessions.length, 1);
  assert.equal(h.api.placementComplete(), true);
  h.navigate('#daily');
  assert.equal(h.location.hash, '#daily');
  assert.match(h.html, /data-action="start-daily"/);
  for (const interval of h.intervals) interval.fn();
  h.emit('window:online');
  h.emit('visibilitychange');
  h.emit('window:pagehide');
  await h.settle();
  assert.equal(JSON.parse(h.localStorage.data.get(KEY)).sessions.length, 1);
  h.assertIsolated();
});

test('reset returns to name entry and does not remove another studio’s progress', async () => {
  const h = harness();
  h.submitName('Synthetic learner');
  h.navigate('#settings');
  const resetting = h.click('reset-progress');
  h.confirm(); await resetting;
  h.api.render();
  assert.equal(h.api.state.profile.name, '');
  assert.equal(h.api.state.sessions.length, 0);
  assert.equal(h.api.state.activeSession, null);
  assert.match(h.html, /id="welcome-form"/);
  h.assertIsolated();
});

test('unavailable local storage displays an honest warning and does not transmit the learner’s name', () => {
  const h = harness({failWrites: true});
  h.submitName('Synthetic unsaved learner');
  assert.match(h.api.error, /could not save|not saved/i);
  assert.equal(h.localStorage.data.has(KEY), false);
  assert.match(h.html + h.document.getElementById('toast').textContent, /could not save|not saved|Check local storage/i);
  h.assertIsolated();
});

test('malformed saved progress remains untouched while recovery settings stay available', () => {
  const damaged = '{synthetic invalid JSON';
  const h = harness({values: {[KEY]: damaged}});
  h.navigate('#settings');
  assert.equal(h.localStorage.data.get(KEY), damaged);
  assert.match(h.html, /id="import-backup"/);
  assert.ok(h.api.error);
  h.assertIsolated();
});

test('a stale second tab cannot overwrite more recent local work', () => {
  const h = harness();
  h.submitName('Synthetic learner');
  const newer = plain(h.api.state);
  newer.profile.dailyCount = 15;
  const externalText = JSON.stringify(newer);
  h.localStorage.data.set(KEY, externalText); // A different tab wrote this copy.
  h.api.state.profile.dailyCount = 5;
  assert.equal(h.api.saveState(), false);
  assert.equal(h.api.studyBlocked(), true);
  assert.equal(h.localStorage.data.get(KEY), externalText);
  assert.match(h.html, /Another tab changed/);
  h.assertIsolated();
});

test('the learner name is escaped in the interface and never inserted into navigation URLs', () => {
  const h = harness();
  const name = '<img src=x onerror=alert(1)>';
  h.submitName(name);
  assert.equal(h.api.state.profile.name, name);
  assert.match(h.html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(h.html, /<img src=x onerror=/);
  assert.equal(h.location.hash, '#placement');
  assert.equal(h.location.search, '');
  h.assertIsolated();
});

test('QA progress uses its own namespace without touching normal or personal study records', () => {
  const existing = '{"synthetic":"normal shared studio record"}';
  const h = harness({qa: 'shared-regression', values: {[KEY]: existing}});
  h.submitName('Synthetic QA learner');
  assert.equal(h.localStorage.data.get(KEY), existing);
  assert.equal(JSON.parse(h.localStorage.data.get(KEY + '-qa-shared-regression')).profile.name, 'Synthetic QA learner');
  h.assertIsolated();
});

test('the distributable excludes cloud sync and blocks browser form submission', () => {
  const index = source('index.html');
  const app = source('app.js');
  const viewer = source('viewer.js');
  assert.doesNotMatch(index + app, /AMC8Sync|sync\.js|api\.github\.com|github-sync-token/);
  assert.equal(fs.existsSync(runtimeFile('sync.js')), false);
  assert.doesNotMatch(app, /\bfetch\s*\(|XMLHttpRequest|sendBeacon|new\s+WebSocket/);
  const csp = index.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i)?.[1];
  assert.ok(csp, 'a browser-enforced outbound policy is present');
  assert.match(csp, /form-action 'none'/);
  assert.match(csp, /base-uri 'none'/);
  assert.match(csp, /connect-src 'self' https:\/\/live\.poshenloh\.com\/images\/past-contests\/pdf\//);
  assert.doesNotMatch(csp, /api\.github\.com|https:\s|\*/);
  assert.match(index, /name="referrer"\s+content="no-referrer"/i);
  assert.match(viewer, /indexedDB\.open\('amc-practice-papers-v1'/);
  assert.doesNotMatch(viewer, /albert-amc8-papers-v1/);
  assert.match(viewer, /credentials:\s*'omit'/);
  assert.match(viewer, /referrerPolicy:\s*'no-referrer'/);
});

async function placedLearner(confidentThrough = 0) {
  const h = harness();
  h.submitName('Synthetic range learner');
  await h.api.startSession('placement', h.api.placementIds(), 'Synthetic placement', {year: 2024});
  await h.settle();
  const questions = h.context.AMC8_BANK.questions;
  const session = h.api.state.activeSession;
  for (const id of session.questionIds) {
    const q = questions.find(question => question.id === id);
    if (q.number <= confidentThrough) {
      session.answers[id] = q.answer;
      session.guesses[id] = false;
    }
  }
  await h.api.submitSession(true);
  h.api.render();
  await h.settle();
  return h;
}

function changeTarget(h, practiceTarget) {
  h.navigate('#settings');
  const form = h.document.getElementById('settings-form');
  form.values = {
    name: h.api.state.profile.name,
    contestDate: h.api.state.profile.contestDate,
    dailyCount: String(h.api.state.profile.dailyCount),
    reserveRecent: h.api.state.profile.reserveRecent ? 'on' : null,
    practiceTarget
  };
  let prevented = false;
  form.fire('submit', {target: form, preventDefault() { prevented = true; }});
  assert.equal(prevented, true, 'the target setting is saved locally, not submitted');
  h.api.render();
}

function allQuestions(h) {
  return [...h.context.AMC8_BANK.questions, ...h.context.AMC10_BANK.questions];
}

test('placement results guide beginners and stronger learners to different practice targets', async () => {
  const cases = [
    [0, 'amc8-1-10'], [10, 'amc8-10-15'],
    [15, 'amc8-15-20'], [20, 'amc8-20-25']
  ];
  for (const [confidentThrough, expected] of cases) {
    const h = await placedLearner(confidentThrough);
    const target = h.context.AMC8Engine.resolvePracticeTarget(allQuestions(h), h.api.state);
    assert.equal(h.api.state.profile.practiceTarget, 'auto');
    assert.equal(target.id, expected);
    assert.ok(h.html.includes(target.label), 'the placement review shows the recommended target');
    h.navigate('#settings');
    assert.match(h.html, /name="practiceTarget"/);
    for (const [, id] of cases) assert.ok(h.html.includes('value="' + id + '"'));
    h.assertIsolated();
  }
});

test('manual target settings survive reload and filter the real question browser', async () => {
  const h = await placedLearner(20);
  changeTarget(h, 'amc8-1-10');
  assert.equal(h.api.state.profile.practiceTarget, 'amc8-1-10');
  const saved = JSON.parse(h.localStorage.data.get(KEY));
  assert.equal(saved.profile.practiceTarget, 'amc8-1-10');
  const reloaded = harness({local: saved, hash: '#library'});
  await reloaded.settle();
  const target = reloaded.context.AMC8Engine.resolvePracticeTarget(allQuestions(reloaded), reloaded.api.state);
  assert.equal(target.id, 'amc8-1-10');
  assert.equal(target.mode, 'manual');
  const ids = [...reloaded.html.matchAll(/data-action="practice-question"\s+data-id="([^"]+)"/g)].map(match => match[1]);
  assert.ok(ids.length > 0, 'the narrowed browser still offers real questions');
  for (const id of ids) {
    const q = reloaded.context.AMC10_BANK.questions.find(question => question.id === id);
    assert.ok(q && q.number >= 1 && q.number <= 3, 'every displayed question is inside the manual target');
  }
  h.assertIsolated(); reloaded.assertIsolated();
});

test('an out-of-range individual question or stretch action cannot bypass the selected target', async () => {
  const h = await placedLearner(20);
  changeTarget(h, 'amc8-1-10');
  h.navigate('#library');
  const outside = h.context.AMC10_BANK.questions.find(q => q.number === 18);
  await h.click('practice-question', {id: outside.id});
  await h.settle();
  assert.equal(h.api.state.activeSession, null);
  h.document.getElementById('stretch-count').value = '3';
  h.document.getElementById('stretch-topic').value = '';
  await h.click('start-stretch-set');
  await h.settle();
  assert.equal(h.api.state.activeSession, null);
  const inside = h.context.AMC10_BANK.questions.find(q => q.number === 1);
  await h.click('practice-question', {id: inside.id});
  await h.settle();
  assert.deepEqual(plain(h.api.state.activeSession.questionIds), [inside.id]);
  h.assertIsolated();
});

test('a target change preserves a started daily set and applies to the following new set', async () => {
  const h = await placedLearner(0);
  h.navigate('#daily');
  await h.click('start-daily');
  await h.settle();
  assert.equal(h.api.state.activeSession.kind, 'daily');
  h.api.render(); await h.settle();
  const beforeIds = plain(h.api.state.activeSession.questionIds);
  const firstId = beforeIds[0];
  h.api.chooseAnswer('B');
  await h.click('guess-question');
  h.advance(4500);
  h.api.pauseQuestionTime();
  changeTarget(h, 'amc8-20-25');
  assert.deepEqual(plain(h.api.state.activeSession.questionIds), beforeIds);
  assert.equal(h.api.state.activeSession.answers[firstId], 'B');
  assert.equal(h.api.state.activeSession.guesses[firstId], true);
  assert.equal(h.api.state.activeSession.questionSeconds[firstId], 4.5);
  assert.equal(h.api.state.profile.practiceTarget, 'amc8-20-25');
  const next = h.context.AMC8Engine.buildDailyPlan(allQuestions(h), h.api.state, '2026-12-23');
  assert.ok(next.questionIds.length > 0);
  for (const id of next.questionIds) {
    const q = h.context.AMC10_BANK.questions.find(question => question.id === id);
    assert.ok(q && q.number >= 10 && q.number <= 18);
  }
  const saved = JSON.parse(h.localStorage.data.get(KEY));
  assert.equal(saved.activeSession.guesses[firstId], true);
  assert.equal(saved.activeSession.questionSeconds[firstId], 4.5);
  h.assertIsolated();
});

test('switching back to automatic uses the learner recommendation without discarding history', async () => {
  const h = await placedLearner(10);
  const previousSessions = plain(h.api.state.sessions);
  changeTarget(h, 'amc8-20-25');
  changeTarget(h, 'auto');
  const target = h.context.AMC8Engine.resolvePracticeTarget(allQuestions(h), h.api.state);
  assert.equal(target.id, 'amc8-10-15');
  assert.equal(target.mode, 'auto');
  assert.deepEqual(plain(h.api.state.sessions), previousSessions);
  h.assertIsolated();
});

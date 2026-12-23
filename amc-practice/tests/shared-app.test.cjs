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

function harness({values = {}, local, qa = '', hash = '#home', failWrites = false, preload, renderQuestion, startAt = NOW} = {}) {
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
  let wallTime = startAt, monotonicTime = 0, hashValue = hash, nextId = 1;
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
  for (const file of ['engine.js', 'timing.js', 'data.js', 'amc10-data.js', 'gpt-data.js', 'gpt-questions.js']) vm.runInContext(source(file), context, {filename: file});
  context.AMC8Viewer = {
    async preload(questions) { preloads.push(plain(questions)); if (preload) await preload(); return {done: 1, total: 1}; },
    async render(question) { renderCalls.push(question.id); if (renderQuestion) await renderQuestion(question); return {ok: true}; },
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
      importBackup, exportBackup, pauseQuestionTime, pauseSession, resumeSession, sessionTimer,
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
    tick() { for (const interval of intervals) interval.fn(); },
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
    cancel() {
      assert.ok(document.dialog, 'a confirmation is open');
      document.dialog.querySelector('[data-modal="cancel"]').fire('click');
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
  for (const route of ['#home', '#daily', '#library', '#papers', '#mocks', '#progress', '#review/invented']) {
    h.navigate(route);
    assert.equal(h.location.hash, '#placement');
    assert.match(h.html, /data-action="start-placement"/);
  }
  const id = h.context.AMC10_BANK.questions[0].id;
  await h.api.startSession('practice', [id], 'Synthetic bypass');
  await h.click('practice-question', {id});
  await h.click('start-daily');
  await h.click('start-mock', {mock: '1'});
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
  h.api.render();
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

test('leaving during initial paper preparation cancels the pending test instead of starting a clock later', async () => {
  for (const leaving of ['home', 'hidden']) {
    let finishPreload;
    const gate = new Promise(resolve => { finishPreload = resolve; });
    const h = harness({preload: () => gate});
    h.submitName('Synthetic preparation learner');
    const pending = h.api.startSession('placement', h.api.placementIds(), 'Synthetic pending placement', {year: 2024});
    await h.settle();
    assert.equal(h.preloads.length, 1);
    assert.equal(h.api.state.activeSession, null);
    h.advance(5000);
    if (leaving === 'home') h.navigate('#home');
    else {
      h.document.hidden = true;
      h.emit('visibilitychange');
      h.document.hidden = false;
      h.emit('visibilitychange');
    }
    const selectedRoute = h.location.hash;
    finishPreload(); await pending; await h.settle();
    assert.equal(h.api.state.activeSession, null, leaving + ' cancels a pending preparation even if the page is visible again');
    assert.equal(h.location.hash, selectedRoute, 'late source loading cannot navigate the learner into a test');
    assert.notEqual(h.location.hash, '#session');
    h.advance(3600000); h.tick(); await h.settle();
    assert.equal(h.api.state.activeSession, null);
    assert.equal(h.api.state.sessions.length, 0);
    assert.deepEqual(h.renderCalls, [], 'no active question or timer was started');
    h.assertIsolated();
  }
});

test('reload preserves answers, guesses and active time, and waits paused for an explicit resume', async () => {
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
  const reloaded = harness({local: saved, hash: '#library', startAt: NOW + 86400000});
  await reloaded.settle();
  assert.equal(reloaded.location.hash, '#session');
  assert.equal(reloaded.api.state.activeSession.answers[firstId], 'B');
  assert.equal(reloaded.api.state.activeSession.guesses[firstId], true);
  assert.equal(reloaded.api.state.activeSession.questionSeconds[firstId], 12.5);
  assert.equal(reloaded.api.state.activeSession.paused, true);
  assert.equal(reloaded.api.state.activeSession.durationSeconds, 12.5);
  assert.equal(reloaded.api.sessionTimer.remaining(reloaded.api.state.activeSession), 2387.5);
  reloaded.advance(3600000);
  reloaded.tick();
  assert.equal(reloaded.api.state.activeSession.durationSeconds, 12.5, 'time with the page closed or waiting at Resume is excluded');
  assert.equal(reloaded.api.state.activeSession.questionSeconds[firstId], 12.5);
  assert.match(reloaded.html, /data-action="resume-session"/);
  await reloaded.click('resume-session');
  reloaded.api.render(); await reloaded.settle();
  reloaded.advance(2500);
  reloaded.api.saveState();
  assert.equal(reloaded.api.state.activeSession.durationSeconds, 15);
  assert.equal(reloaded.api.state.activeSession.questionSeconds[firstId], 15);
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
  return [...h.context.AMC8_BANK.questions, ...h.context.AMC10_BANK.questions, ...h.context.GPT_BANK.questions];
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
    const q = allQuestions(reloaded).find(question => question.id === id);
    assert.ok(q && reloaded.context.AMC8Engine.questionInPracticeTarget(q, target), 'every displayed question stays inside its source-specific manual target');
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
  assert.equal(h.api.state.activeSession.questionIds.length, 2);
  assert.ok(h.api.state.activeSession.questionIds.includes(inside.id));
  assert.equal(h.api.state.activeSession.questionIds.filter(id => h.context.GPT_BANK.questions.some(q => q.id === id)).length, 1);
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
    const q = allQuestions(h).find(question => question.id === id);
    assert.ok(q && h.context.AMC8Engine.questionInPracticeTarget(q, h.context.AMC8Engine.resolvePracticeTarget(allQuestions(h), h.api.state)));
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

async function runningPlacement(options = {}) {
  const h = harness(options);
  h.submitName('Synthetic timer learner');
  await h.api.startSession('placement', h.api.placementIds(), 'Synthetic timer placement', {year: 2024});
  h.api.render(); await h.settle();
  return h;
}

async function resume(h) {
  await h.click('resume-session');
  h.api.render();
  await h.settle();
}

test('Home freezes both placement clocks and Continue resumes the saved question without charging time away', async () => {
  const h = await runningPlacement();
  const s = h.api.state.activeSession, firstId = s.questionIds[0];
  h.advance(12250);
  h.api.chooseAnswer('B');
  await h.click('guess-question');
  h.navigate('#home');
  assert.equal(h.location.hash, '#home', 'an unfinished placement can return Home');
  assert.equal(s.paused, true);
  assert.equal(s.durationSeconds, 12.25);
  assert.equal(s.questionSeconds[firstId], 12.25);
  assert.equal(h.api.sessionTimer.remaining(s), 2387.75);
  assert.match(h.html, /paused/i);
  assert.match(h.html, /data-action="resume-session"/);
  h.advance(7200000);
  h.tick(); await h.settle();
  assert.equal(h.api.state.activeSession.id, s.id, 'crossing the old wall deadline does not submit a paused test');
  assert.equal(s.durationSeconds, 12.25);
  assert.equal(s.questionSeconds[firstId], 12.25);
  await resume(h);
  assert.equal(h.location.hash, '#session');
  assert.equal(s.paused, false);
  assert.equal(s.answers[firstId], 'B');
  assert.equal(s.guesses[firstId], true);
  h.advance(7750);
  h.api.saveState();
  assert.equal(s.durationSeconds, 20);
  assert.equal(s.questionSeconds[firstId], 20);
  assert.equal(h.api.sessionTimer.remaining(s), 2380);
  h.assertIsolated();
});

test('Pause freezes both clocks and blocks answer, guess, flag, navigation and keyboard edits until Resume', async () => {
  const h = await runningPlacement();
  const s = h.api.state.activeSession, firstId = s.questionIds[0];
  h.api.chooseAnswer('A');
  await h.click('guess-question');
  h.advance(3500);
  await h.click('pause-session');
  assert.equal(s.paused, true);
  assert.equal(s.durationSeconds, 3.5);
  assert.equal(s.questionSeconds[firstId], 3.5);
  const savedAnswers = plain({answers: s.answers, guesses: s.guesses, flags: s.flags, currentIndex: s.currentIndex});
  assert.match(h.html, /data-action="resume-session"/);
  assert.doesNotMatch(h.html, /data-action="answer"/, 'the paused screen does not expose an active question');
  for (const [action, data] of [
    ['answer', {letter: 'B'}], ['clear-answer', {}], ['guess-question', {}],
    ['next-question', {}], ['jump-question', {index: '4'}], ['flag-question', {}]
  ]) await h.click(action, data);
  h.api.chooseAnswer('C');
  h.api.jumpQuestion(2);
  h.emit('keydown', {key: 'D', preventDefault() {}});
  h.advance(90000); h.tick();
  h.api.render(); await h.settle();
  assert.deepEqual(plain({answers: s.answers, guesses: s.guesses, flags: s.flags, currentIndex: s.currentIndex}), savedAnswers);
  assert.equal(s.durationSeconds, 3.5);
  assert.equal(s.questionSeconds[firstId], 3.5);
  await resume(h);
  h.advance(2500);
  h.api.saveState();
  assert.equal(s.durationSeconds, 6);
  assert.equal(s.questionSeconds[firstId], 6);
  h.assertIsolated();
});

test('full AMC 8 papers and every AMC 10 practice mode exclude time on other pages from their session totals', async () => {
  for (const kind of ['year', 'daily', 'practice', 'stretch']) {
    const h = await placedLearner(20);
    const ids = kind === 'year'
      ? plain(h.context.AMC8Engine.buildFullPaper(allQuestions(h), 2019))
      : [h.context.AMC10_BANK.questions.find(q => q.number === (kind === 'stretch' ? 16 : 10)).id];
    await h.api.startSession(kind, ids, 'Synthetic ' + kind, kind === 'year' ? {year: 2019} : {});
    h.api.render(); await h.settle();
    const s = h.api.state.activeSession;
    h.advance(4250);
    h.navigate('#settings');
    assert.equal(s.paused, true, kind + ' pauses when leaving the session');
    assert.equal(s.durationSeconds, 4.25);
    h.advance(86400000); h.tick(); await h.settle();
    assert.equal(s.durationSeconds, 4.25);
    assert.equal(s.questionSeconds[ids[0]], 4.25);
    await resume(h);
    h.advance(7250);
    await h.api.submitSession(true);
    const completed = h.api.state.sessions.find(session => session.id === s.id);
    assert.ok(completed, kind + ' can finish after a pause');
    assert.equal(completed.durationSeconds, 11.5, kind + ' records active time only');
    assert.equal(completed.questionSeconds[ids[0]], 11.5);
    h.assertIsolated();
  }
});

test('hidden tabs and page exits pause both clocks and do not restart merely when the page is shown', async () => {
  for (const event of ['visibilitychange', 'window:pagehide']) {
    const h = await runningPlacement();
    const s = h.api.state.activeSession, id = s.questionIds[0];
    h.advance(2750);
    if (event === 'visibilitychange') h.document.hidden = true;
    h.emit(event);
    assert.equal(s.paused, true);
    assert.equal(s.durationSeconds, 2.75);
    assert.equal(s.questionSeconds[id], 2.75);
    h.advance(120000); h.tick();
    h.document.hidden = false;
    h.emit(event === 'visibilitychange' ? 'visibilitychange' : 'window:pageshow');
    h.advance(30000); h.tick();
    assert.equal(s.paused, true, 'showing the page still requires an explicit Resume');
    assert.equal(s.durationSeconds, 2.75);
    assert.equal(s.questionSeconds[id], 2.75);
    await resume(h);
    h.advance(1250); h.api.saveState();
    assert.equal(s.durationSeconds, 4);
    assert.equal(s.questionSeconds[id], 4);
    h.assertIsolated();
  }
});

test('a timed test expires after 40 minutes of active work, including after a long pause', async () => {
  const h = await runningPlacement();
  const s = h.api.state.activeSession, id = s.questionIds[0];
  h.api.chooseAnswer('A');
  h.advance(60000); h.tick();
  await h.click('pause-session');
  assert.equal(h.api.sessionTimer.remaining(s), 2340);
  h.advance(86400000); h.tick(); await h.settle();
  assert.equal(h.api.state.activeSession.id, s.id);
  await resume(h);
  h.advance(2339000); h.tick(); await h.settle();
  assert.equal(h.api.state.activeSession.id, s.id);
  assert.equal(h.api.sessionTimer.remaining(s), 1);
  h.advance(2000); h.tick(); await h.settle();
  assert.equal(h.api.state.activeSession, null);
  const completed = h.api.state.sessions.find(session => session.id === s.id);
  assert.ok(completed);
  assert.equal(completed.durationSeconds, 2400, 'a late interval callback cannot add more than the allotted active time');
  assert.equal(completed.questionSeconds[id], 2400);
  assert.equal(completed.answers[id], 'A');
  h.assertIsolated();
});

test('a Pause click during PDF rendering cannot be undone by a late renderer completion', async () => {
  let finishRender;
  const gate = new Promise(resolve => { finishRender = resolve; });
  const h = await runningPlacement({renderQuestion: () => gate});
  const s = h.api.state.activeSession;
  h.advance(10000);
  await h.click('pause-session');
  finishRender(); await h.settle();
  h.advance(60000); h.tick();
  assert.equal(s.paused, true);
  assert.equal(s.durationSeconds, 0, 'neither PDF loading nor paused time counts toward the session');
  assert.equal(Object.values(s.questionSeconds).reduce((sum, seconds) => sum + seconds, 0), 0);
  await resume(h);
  h.advance(3000); h.api.saveState();
  assert.equal(s.durationSeconds, 3);
  assert.equal(s.questionSeconds[s.questionIds[0]], 3);
  h.assertIsolated();
});

test('submission confirmation excludes dialog time and Cancel resumes the same saved clocks', async () => {
  const h = await runningPlacement();
  const s = h.api.state.activeSession, id = s.questionIds[0];
  h.advance(3000);
  const pending = h.api.submitSession(false);
  await h.settle();
  assert.ok(h.document.dialog);
  h.advance(30000); h.tick();
  assert.equal(h.api.sessionTimer.seconds(s), 3);
  assert.equal(s.questionSeconds[id], 3);
  h.cancel(); await pending; await h.settle();
  h.advance(2000);
  const finishing = h.api.submitSession(false);
  await h.settle();
  h.advance(5000); h.tick();
  h.confirm(); await finishing;
  const completed = h.api.state.sessions.find(session => session.id === s.id);
  assert.equal(completed.durationSeconds, 5);
  assert.equal(completed.questionSeconds[id], 5);
  h.assertIsolated();
});

test('restoring a backup preserves active time and leaves an unfinished test paused', async () => {
  const original = await runningPlacement();
  const s = original.api.state.activeSession, id = s.questionIds[0];
  original.api.chooseAnswer('C');
  await original.click('guess-question');
  original.advance(8750);
  original.navigate('#home');
  const backup = JSON.parse(original.localStorage.data.get(KEY));
  const h = await placedLearner(10);
  h.navigate('#settings');
  h.advance(86400000);
  const text = JSON.stringify(backup);
  const event = {target: {files: [{size: Buffer.byteLength(text), text: async () => text}], value: 'synthetic-backup.json'}};
  const restoring = h.api.importBackup(event);
  await h.settle(); h.confirm(); await restoring;
  h.api.render(); await h.settle();
  const restored = h.api.state.activeSession;
  assert.equal(restored.paused, true);
  assert.equal(restored.durationSeconds, 8.75);
  assert.equal(restored.questionSeconds[id], 8.75);
  assert.equal(restored.answers[id], 'C');
  assert.equal(restored.guesses[id], true);
  h.advance(3600000); h.tick();
  assert.equal(restored.durationSeconds, 8.75);
  await resume(h);
  h.advance(1250); h.api.saveState();
  assert.equal(restored.durationSeconds, 10);
  assert.equal(restored.questionSeconds[id], 10);
  original.assertIsolated(); h.assertIsolated();
});

test('legacy active sessions keep recorded work and ignore an expired wall-clock deadline during migration', async () => {
  const original = await runningPlacement();
  const legacy = plain(original.api.state);
  const s = legacy.activeSession, id = s.questionIds[0];
  delete s.timerVersion; delete s.paused;
  s.startedAt = new Date(NOW - 86400000).toISOString();
  s.deadline = NOW - 1000;
  s.lastTickAt = NOW - 3600000;
  s.durationSeconds = 0;
  s.questionSeconds = {[id]: 42.75};
  s.answers[id] = 'E';
  s.guesses[id] = true;
  const h = harness({local: legacy, hash: '#home', startAt: NOW + 86400000});
  await h.settle();
  const restored = h.api.state.activeSession;
  assert.ok(restored, 'a stale legacy deadline must not auto-submit existing work');
  assert.equal(restored.timerVersion, 2);
  assert.equal(restored.paused, true);
  assert.equal(restored.durationSeconds, 42.75);
  assert.equal(restored.answers[id], 'E');
  assert.equal(restored.guesses[id], true);
  h.advance(3600000); h.tick();
  assert.equal(restored.durationSeconds, 42.75);
  await resume(h);
  h.advance(7250); h.api.saveState();
  assert.equal(restored.durationSeconds, 50);
  assert.equal(restored.questionSeconds[id], 50);
  original.assertIsolated(); h.assertIsolated();
});


test('all15 GPT mocks are labeled and a complete mock renders locally, pauses, reloads, and reveals solutions only after submission', async () => {
  const h = await placedLearner(0);
  h.navigate('#mocks');
  assert.equal((h.html.match(/data-action="start-mock"/g) || []).length, 15);
  assert.match(h.html, /GPT-generated mock tests/);
  assert.match(h.html, /Previously practiced: 0 of 25/);
  const beforePreloads = h.preloads.length;
  const pending = h.click('start-mock', {mock: '1'});
  await h.settle(); h.confirm(); await pending;
  h.api.render(); await h.settle();
  const s = h.api.state.activeSession, id = s.questionIds[0];
  assert.equal(s.kind, 'mock'); assert.equal(s.mockNumber, 1);
  assert.equal(s.timed, true); assert.equal(s.questionIds.length, 25);
  assert.ok(s.questionIds.every((qid, i) => qid === 'amc8-original-01-' + String(i + 1).padStart(2, '0')));
  assert.equal(h.preloads.length, beforePreloads, 'a GPT mock never enters source-PDF preparation');
  assert.match(h.document.getElementById('active-question').innerHTML, /GPT-generated/);
  assert.doesNotMatch(h.html, /gpt-worked-solution|data-gpt-solution-id/);
  const q = h.context.GPT_BANK.questions.find(item => item.id === id);
  h.api.chooseAnswer(q.answer); await h.click('guess-question'); h.advance(2500);
  h.navigate('#home');
  assert.equal(s.paused, true); assert.equal(s.durationSeconds, 2.5);
  h.advance(3600000); h.tick(); assert.equal(s.durationSeconds, 2.5);
  const reloaded = harness({local: plain(h.api.state), hash: '#session'});
  await reloaded.settle();
  assert.equal(reloaded.api.state.activeSession.mockNumber, 1);
  assert.equal(reloaded.api.state.activeSession.paused, true);
  assert.deepEqual(plain(reloaded.api.state.activeSession.questionIds), plain(s.questionIds));
  assert.equal(reloaded.api.state.activeSession.guesses[id], true);
  await resume(h); h.advance(1500); await h.api.submitSession(true);
  h.api.render(); await h.settle();
  assert.match(h.html, /GPT-generated full mock/);
  assert.match(h.html, /practice score out of 25/);
  const completed = h.api.state.sessions.find(item => item.id === s.id);
  assert.equal(completed.durationSeconds, 4); assert.equal(completed.questionSeconds[id], 4);
  assert.equal(h.context.AMC8Engine.scoreSession(allQuestions(h), completed).guessedCorrect, 1);
  await h.click('toggle-review', {id}); await h.settle();
  assert.match(h.html, /data-gpt-solution-id="amc8-original-01-01"/);
  assert.match(h.html, /GPT-generated worked solution/);
  h.assertIsolated(); reloaded.assertIsolated();
});

test('an odd saved preference remains intact while a new daily set displays and starts an equal source mix', async () => {
  const h = await placedLearner(0);
  h.api.state.profile.dailyCount = 5; h.api.saveState();
  const history = plain(h.api.state.sessions);
  h.navigate('#daily');
  assert.match(h.html, /3 GPT-generated · 3 AMC 10/);
  assert.equal(h.api.state.profile.dailyCount, 5, 'viewing a new plan does not rewrite a saved preference');
  await h.click('start-daily'); h.api.render(); await h.settle();
  const s = h.api.state.activeSession;
  assert.equal(s.questionIds.length, 6);
  assert.equal(s.questionIds.filter(id => h.context.GPT_BANK.questions.some(q => q.id === id)).length, 3);
  assert.equal(s.questionIds.filter(id => h.context.AMC10_BANK.questions.some(q => q.id === id)).length, 3);
  assert.deepEqual(plain(h.api.state.sessions), history);
  assert.match(h.html, /3 GPT-generated · 3 AMC 10/);
  h.assertIsolated();
});

test('a chosen GPT problem starts a same-topic pair with one AMC10 companion and no official AMC8 question', async () => {
  const h = await placedLearner(0);
  const q = h.context.GPT_BANK.questions.find(item => item.id === 'amc8-original-01-01');
  h.navigate('#library');
  assert.match(h.html, /Practice pair/);
  await h.click('practice-question', {id:q.id, practiceTier:'all'});
  h.api.render(); await h.settle();
  const s = h.api.state.activeSession;
  assert.equal(s.questionIds.length, 2); assert.equal(s.questionIds[0], q.id);
  const chosen = s.questionIds.map(id => allQuestions(h).find(item => item.id === id));
  assert.equal(chosen.filter(h.context.AMC8Engine.isGpt).length, 1);
  assert.equal(chosen.filter(h.context.AMC8Engine.isAmc10).length, 1);
  assert.ok(chosen.every(item => item.topic === q.topic));
  assert.match(h.html, /1 GPT-generated · 1 AMC 10/);
  h.assertIsolated();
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
  assert.equal(h.location.hash, '#placement');
  h.navigate('#review/' + ended.id);
  assert.match(h.html, /Saved work &amp; review|Saved work & review/);
  assert.match(h.html, /Ended early · Not scored/); assert.match(h.html, /Flagged/);
  assert.doesNotMatch(h.html, /score-circle|Session completed|out of 25|Invalid Date/);
  const saved = JSON.parse(h.localStorage.data.get(KEY));
  assert.equal(saved.activeSession, null); assert.equal(saved.sessions.at(-1).id, ended.id);
  h.assertIsolated();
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


test('an ended first placement remains reviewable after reload and cannot unlock practice', async () => {
  const h = await runningPlacement();
  h.api.chooseAnswer('C');
  const old = h.api.state.activeSession;
  const pending = h.click('end-session'); await h.settle(); h.confirm(); await pending;
  const saved = JSON.parse(h.localStorage.data.get(KEY));
  const reloaded = harness({local: saved, hash: '#review/' + old.id});
  assert.equal(reloaded.api.placementComplete(), false);
  assert.equal(reloaded.api.state.profile.name, saved.profile.name);
  assert.match(reloaded.html, /Saved work &amp; review|Saved work & review/);
  assert.match(reloaded.html, /Start a new placement test/);
  reloaded.navigate('#placement');
  assert.match(reloaded.html, /Review saved work/);
  assert.doesNotMatch(reloaded.html, /Take placement again|Review previous result/);
  for (const route of ['#daily', '#library', '#papers', '#mocks', '#progress']) {
    reloaded.navigate(route); assert.equal(reloaded.location.hash, '#placement');
  }
  await reloaded.click('start-daily'); await reloaded.click('start-mock', {mock: '1'});
  assert.equal(reloaded.api.state.activeSession, null);
  reloaded.assertIsolated();
});

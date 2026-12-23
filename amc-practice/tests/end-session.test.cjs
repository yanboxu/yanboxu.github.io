'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const {runtimeFile} = require('./paths.cjs');
const E = require(runtimeFile('engine.js'));
const context = {window: {}};
for (const file of ['data.js', 'amc10-data.js', 'gpt-data.js']) vm.runInNewContext(fs.readFileSync(runtimeFile(file), 'utf8'), context);
const bank = JSON.parse(JSON.stringify(context.window.AMC8_BANK.questions.concat(context.window.AMC10_BANK.questions, context.window.GPT_BANK.questions)));
const questions = new Map(bank.map(q => [q.id, q]));
const date = '2026-12-23';
const startedAt = date + 'T15:00:00.000Z';
const endedAt = date + 'T15:05:00.000Z';
function active(kind, id = 'active-' + kind) {
  let questionIds;
  if (kind === 'placement' || kind === 'year') questionIds = E.buildFullPaper(bank, 2024);
  else if (kind === 'mock') questionIds = E.buildMockPaper(bank, 3);
  else questionIds = E.buildPracticeSet(bank, E.defaultState(), {count: 10, date}).questionIds;
  const value = {id, kind, label: 'Synthetic session', questionIds,
    answers: {[questionIds[0]]: questions.get(questionIds[0]).answer}, guesses: {[questionIds[0]]: true}, flags: [questionIds[1]],
    startedAt, durationSeconds: 43.125, questionSeconds: {[questionIds[0]]: 12.5, [questionIds[1]]: 30.625},
    currentIndex: 1, timerVersion: 2, paused: false, timed: ['placement', 'year', 'mock'].includes(kind)};
  if (kind === 'mock') value.mockNumber = 3;
  if (kind === 'year') value.year = 2024;
  if (kind === 'daily') value.date = date;
  return value;
}
function withActive(value) {
  const state = E.defaultState(); state.activeSession = value; return state;
}
function assertBalanced(plan) {
  assert.equal(plan.count, 10);
  assert.equal(plan.questionIds.filter(id => /^amc8-original-/.test(id)).length, 5);
  assert.equal(plan.questionIds.filter(id => /^amc10-/.test(id)).length, 5);
  assert.equal(new Set(plan.questionIds).size, plan.count);
}

test('ending placement, real paper, mock, and practice preserves partial work without grading', () => {
  for (const kind of ['placement', 'year', 'mock', 'practice', 'stretch']) {
    const value = active(kind), state = withActive(value), before = JSON.stringify(state);
    const baseline = E.summarize(bank, E.defaultState(), date);
    const ended = E.endSession(state, value, endedAt);
    assert.equal(JSON.stringify(state), before, kind + ' caller state remains intact');
    assert.equal(ended.activeSession, null);
    assert.equal(ended.sessions.length, 1);
    assert.deepEqual(ended.sessions[0], {...value, paused: true, endedAt});
    assert.equal(Object.hasOwn(ended.sessions[0], 'submittedAt'), false);
    assert.deepEqual(E.summarize(bank, ended, date), baseline, kind + ' receives no score, attempt, timing credit, streak, or placement completion');
    assert.deepEqual(E.recommendPracticeTarget(bank, ended), E.recommendPracticeTarget(bank, E.defaultState()));
    const imported = E.validateImport(JSON.parse(JSON.stringify({state: ended})), bank);
    assert.equal(imported.ok, true, imported.errors.join('; '));
    assert.deepEqual(imported.state, ended);
    assert.equal(imported.state.schemaVersion, 1);
  }
});

test('ending is idempotent and cannot terminate a newer or already-submitted session', () => {
  const value = active('practice'), ended = E.endSession(withActive(value), value, endedAt);
  const later = {...ended, activeSession: {...active('practice', 'new-session'), startedAt: date + 'T15:10:00.000Z'}};
  const again = E.endSession(later, value, date + 'T15:15:00.000Z');
  assert.deepEqual(again, later);
  assert.equal(again.sessions[0].endedAt, endedAt);
  assert.equal(again.activeSession.id, 'new-session');
  assert.notEqual(again, later);
  const complete = E.recordSession(withActive(value), {...value, submittedAt: endedAt});
  assert.throws(() => E.endSession(complete, value, endedAt), /already been archived/);
  assert.throws(() => E.recordSession(ended, {...value, submittedAt: endedAt}), /ended session cannot be submitted/);
  assert.throws(() => E.recordSession(E.defaultState(), {...value, endedAt}), /without grading/);
});

test('ending validates the current active identity and timestamp without changing state on errors', () => {
  const value = active('mock'), state = withActive(value), before = JSON.stringify(state);
  const badSessions = [
    {...value, id: 'another'}, {...value, kind: 'practice'}, {...value, mockNumber: 4},
    {...value, questionIds: value.questionIds.slice().reverse()}, {...value, startedAt: date + 'T14:00:00Z'},
    {...value, guesses: {[value.questionIds[0]]: 'yes'}}, {...value, questionSeconds: {[value.questionIds[0]]: -1}},
    {...value, submittedAt: endedAt}, {...value, endedAt}, null
  ];
  for (const bad of badSessions) assert.throws(() => E.endSession(state, bad, endedAt));
  for (const bad of ['bad', '', null, 0, '2026-02-30T15:05:00Z', date + 'T24:05:00Z', date + 'T15:65:00Z', date + 'T14:59:59.000Z']) {
    assert.throws(() => E.endSession(state, value, bad), /end time|end time cannot/);
  }
  assert.throws(() => E.endSession(E.defaultState(), value, endedAt), /current active/);
  assert.equal(JSON.stringify(state), before);
  const recent = active('practice'); recent.startedAt = new Date(Date.now() - 60000).toISOString();
  const defaultEnd = E.endSession(withActive(recent), recent);
  assert.match(defaultEnd.sessions[0].endedAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.ok(Date.parse(defaultEnd.sessions[0].endedAt) >= Date.parse(recent.startedAt));
});

test('imports reject ambiguous or invalid terminal states and preserve older completed backups', () => {
  const value = active('placement'), ended = E.endSession(withActive(value), value, endedAt);
  for (const bad of [
    {...ended.sessions[0], submittedAt: endedAt}, {...ended.sessions[0], endedAt: null},
    {...ended.sessions[0], endedAt: date + 'T14:00:00Z'}, {...ended.sessions[0], endedAt: '2026-02-30T15:00:00Z'}
  ]) {
    const result = E.validateImport({...ended, sessions: [bad]}, bank);
    assert.equal(result.ok, false); assert.equal(result.state, null);
  }
  for (const bad of [{...value, endedAt}, {...value, submittedAt: endedAt}, {...value, endedAt, submittedAt: endedAt}]) {
    assert.equal(E.validateImport(withActive(bad), bank).ok, false);
  }
  assert.equal(E.validateImport({...E.defaultState(), sessions: [value]}, bank).ok, false, 'an unsubmitted record needs an explicit end time to be archived');
  const legacy = {...value, submittedAt: endedAt}; delete legacy.timerVersion; delete legacy.paused; delete legacy.guesses;
  const old = E.recordSession(E.defaultState(), legacy);
  const imported = E.validateImport(old, bank);
  assert.equal(imported.ok, true); assert.deepEqual(imported.state, old);
  assert.equal(E.summarize(bank, imported.state, date).placementComplete, true);
});

test('ended daily sets release their cache and produce a fresh deterministic balanced selection the same day', () => {
  const state = E.defaultState(), first = E.buildDailyPlan(bank, state, date);
  assertBalanced(first); state.dailyPlans[date] = first;
  const daily = {...active('daily'), questionIds: first.questionIds, answers: {[first.questionIds[0]]: questions.get(first.questionIds[0]).answer},
    guesses: {[first.questionIds[0]]: true}, flags: [first.questionIds[1]], questionSeconds: {[first.questionIds[0]]: 12.5, [first.questionIds[1]]: 30.625}};
  state.activeSession = daily;
  assert.deepEqual(E.buildDailyPlan(bank, state, date), first, 'active set is still frozen before ending');
  const ended = E.endSession(state, daily, endedAt);
  assert.equal(Object.hasOwn(ended.dailyPlans, date), false);
  assert.deepEqual(state.dailyPlans[date], first, 'original caller cache is untouched');
  const second = E.buildDailyPlan(bank, ended, date);
  assertBalanced(second);
  assert.notDeepEqual(second.questionIds, first.questionIds);
  assert.notEqual(second.policySignature, first.policySignature);
  assert.deepEqual(E.buildDailyPlan(bank, ended, date), second);
  ended.dailyPlans[date] = first; // A stale imported cache must not resurrect the ended set.
  assert.deepEqual(E.buildDailyPlan(bank, ended, date), second);
  ended.dailyPlans[date] = second;
  const imported = E.validateImport(JSON.parse(JSON.stringify(ended)), bank);
  assert.equal(imported.ok, true, imported.errors.join('; '));
  assert.deepEqual(imported.state, ended);
  assert.deepEqual(E.buildDailyPlan(bank, imported.state, date), second);
  const restarted = {...daily, id: 'restarted-daily', questionIds: second.questionIds, answers: {}, guesses: {}, flags: [], questionSeconds: {}, startedAt: date + 'T15:10:00.000Z', durationSeconds: 0, currentIndex: 0};
  ended.activeSession = restarted;
  assert.deepEqual(E.buildDailyPlan(bank, ended, date), second, 'new active set freezes normally');
  const completed = E.recordSession(ended, {...restarted, submittedAt: date + 'T15:30:00.000Z'});
  assert.deepEqual(E.buildDailyPlan(bank, completed, date), second, 'completed daily semantics stay frozen');
  assert.equal(completed.sessions[0].endedAt, endedAt);
  assert.equal(completed.sessions[1].submittedAt, date + 'T15:30:00.000Z');
});

test('an ended daily never overrides an earlier completed set or removes another day cache', () => {
  const state = E.defaultState(), first = E.buildDailyPlan(bank, state, date);
  const earlier = {...active('daily', 'completed-earlier'), questionIds: first.questionIds, answers: {}, guesses: {}, flags: [], questionSeconds: {}};
  let next = E.recordSession(state, {...earlier, submittedAt: endedAt});
  next.dailyPlans[date] = first;
  const anotherDay = '2026-12-24', preserved = E.buildDailyPlan(bank, next, anotherDay); next.dailyPlans[anotherDay] = preserved;
  const now = {...earlier, id: 'later-abandoned', startedAt: date + 'T16:00:00.000Z'}; next.activeSession = now;
  next = E.endSession(next, now, date + 'T16:05:00.000Z');
  assert.deepEqual(next.dailyPlans[anotherDay], preserved);
  assert.deepEqual(E.buildDailyPlan(bank, next, date).questionIds, first.questionIds);
  assert.equal(E.summarize(bank, next, date).sessionCount, 1);
});

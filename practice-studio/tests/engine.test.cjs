'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {runtimeFile} = require('./paths.cjs');
const Engine = require(runtimeFile('engine.js'));

// Content-free metadata fixtures exercise selection and state behavior.
// The real and GPT-generated production banks are validated separately.
const years = [2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2022, 2023, 2024, 2025, 2026];
const amc8 = years.flatMap((year, y) => Array.from({length: 25}, (_, i) => ({
  id: `amc8-${year}-${String(i + 1).padStart(2, '0')}`,
  year, number: i + 1, answer: 'ABCDE'[(i + y) % 5],
  topic: Engine.TOPICS[(i + y) % 5], band: Math.ceil((i + 1) / 5)
})));
const amc10 = [2022, 2023, 2024, 2025].flatMap((year, y) => ['A', 'B'].flatMap((letter, l) => Array.from({length: 18}, (_, i) => ({
  id: `amc10-${year}${letter}-${String(i + 1).padStart(2, '0')}`,
  contest: 'AMC10', exam: `${year}${letter}`, paperId: `amc10-${year}${letter}`,
  year, number: i + 1, answer: 'ABCDE'[(i + y + l) % 5],
  topic: Engine.TOPICS[(i + y + l) % 5], band: i < 3 ? 1 : i < 7 ? 2 : i < 9 ? 3 : i < 15 ? 4 : 5,
  practiceTier: i < 7 ? 'foundation' : i < 9 ? 'bridge' : i < 15 ? 'core' : 'stretch'
}))));
const gpt = years.flatMap((patternYear, m) => Array.from({length: 25}, (_, i) => ({
  id: `amc8-original-${String(m + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`,
  contest: 'GPT', sourceType: 'gpt-generated', sourceLabel: 'GPT-generated', generated: true,
  mockNumber: m + 1, patternYear, number: i + 1, answer: 'ABCDE'[(i + m) % 5],
  topic: Engine.TOPICS[(i + m) % 5], band: Math.ceil((i + 1) / 5),
  practiceTier: i < 10 ? 'foundation' : i < 15 ? 'bridge' : 'core', stretchEligible: i >= 20,
  statement: 'Synthetic metadata fixture.', choices: ['First', 'Second', 'Third', 'Fourth', 'Fifth'], solution: 'Synthetic checker fixture.'
})));
const bank = amc8.concat(amc10, gpt);
const lookup = new Map(bank.map(q => [q.id, q]));
const isPractice = q => Engine.isGpt(q) || Engine.isAmc10(q);
const wrong = q => q.answer === 'A' ? 'B' : 'A';
function session(id, items, answers, date = '2026-12-21', kind = 'practice') {
  return {id, kind, label: id, questionIds: items.map(q => q.id), answers,
    flags: [], startedAt: `${date}T15:00:00.000Z`, submittedAt: `${date}T15:20:00.000Z`,
    durationSeconds: 1200, questionSeconds: {}, timed: true};
}
function addSession(state, id, items, predicate, date, kind) {
  const answers = Object.fromEntries(items.map(q => [q.id, predicate(q) ? q.answer : wrong(q)]));
  return Engine.recordSession(state, session(id, items, answers, date, kind));
}
function targetState(id = 'amc8-20-25') {
  const state = Engine.defaultState();
  state.profile.practiceTarget = id;
  return state;
}

test('Albert keeps his personal profile while legacy backups acquire automatic targeting', () => {
  const state = Engine.defaultState();
  assert.equal(state.profile.name, 'Albert');
  assert.equal(state.profile.practiceTarget, 'auto');
  const legacy = JSON.parse(JSON.stringify(state));
  delete legacy.profile.practiceTarget;
  const imported = Engine.validateImport(legacy, bank);
  assert.equal(imported.ok, true);
  assert.deepEqual(imported.state, state);
  for (const name of ['', '  ', 'A'.repeat(81)]) {
    const invalid = JSON.parse(JSON.stringify(legacy));
    invalid.profile.name = name;
    const result = Engine.validateImport(invalid, bank);
    assert.equal(result.ok, false);
    assert.match(result.errors[0], /learner name/);
  }
});

test('placement uses one complete AMC 8 paper in original order, including with a mixed bank', () => {
  const result = Engine.buildPlacement(bank);
  assert.equal(result.length, 25);
  assert.equal(new Set(result).size, 25);
  assert.ok(result.every(id => lookup.has(id) && lookup.get(id).year === 2024 && Engine.isAmc8(lookup.get(id))));
  assert.deepEqual(result.map(id => lookup.get(id).number), Array.from({length: 25}, (_, i) => i + 1));
  assert.deepEqual(result, Engine.buildFullPaper(bank, 2024));
  assert.deepEqual(result, Engine.buildPlacement(bank.slice().reverse()));
  assert.deepEqual(result, Engine.buildPlacement(bank, 'legacy-seed'));
  assert.deepEqual(Engine.buildPlacement(bank, {year: 2023}), Engine.buildFullPaper(bank, 2023));
});

test('complete papers retain their actual topic distribution and reject missing or duplicate positions', () => {
  const sparse = bank.map(q => ({...q, topic: q.number < 24 ? 'Arithmetic' : 'Geometry'}));
  const result = Engine.buildPlacement(sparse);
  assert.equal(result.length, 25);
  assert.equal(result.filter(id => sparse.find(q => q.id === id).topic === 'Arithmetic').length, 23);
  assert.throws(() => Engine.buildPlacement(bank.filter(q => q.number !== 20)), /every original position/);
  assert.throws(() => Engine.buildFullPaper(bank.filter(q => q.id !== 'amc8-2024-20'), 2024), /every original position/);
  assert.throws(() => Engine.buildFullPaper(amc10, 2024), /complete AMC 8 paper/);
});

test('unanswered answers score zero and all topic totals reconcile', () => {
  const questions = bank.slice(0, 5);
  const record = session('score', questions, {[questions[0].id]: questions[0].answer, [questions[1].id]: wrong(questions[1])});
  const score = Engine.scoreSession(bank, record);
  assert.equal(score.correct, 1);
  assert.equal(score.total, 5);
  assert.equal(score.answered, 2);
  assert.equal(score.unanswered, 3);
  assert.equal(score.incorrect, 1);
  assert.equal(score.accuracy, 0.2);
  assert.equal(score.percent, 20);
  assert.equal(score.topicBreakdown.reduce((sum, row) => sum + row.total, 0), 5);
});

test('retries do not inflate first-attempt accuracy, and recordSession is idempotent', () => {
  const items = bank.slice(0, 5);
  const initial = Engine.defaultState();
  let state = addSession(initial, 'miss', items, () => false, '2026-12-21');
  assert.equal(initial.sessions.length, 0, 'does not mutate caller state');
  state = addSession(state, 'recall', items, () => true, '2026-12-22');
  state = Engine.recordSession(state, state.sessions[1]);
  const summary = Engine.summarize(bank, state, '2026-12-22');
  assert.equal(state.sessions.length, 2);
  assert.equal(summary.attempts, 10);
  assert.equal(summary.uniqueAttempted, 5);
  assert.equal(summary.uniqueCorrect, 5);
  assert.equal(summary.firstAttemptAccuracy, 0);
  assert.equal(summary.currentAccuracy, 1);
  assert.equal(summary.streak, 2);
  assert.equal(summary.studyDays, 2);
});

test('daily plan is deterministic, freezes after starting, and changes on a new day', () => {
  const state = Engine.defaultState();
  const plan = Engine.buildDailyPlan(bank, state, '2026-12-22');
  assert.equal(plan.count, 10);
  assert.equal(new Set(plan.questionIds).size, plan.count);
  assert.deepEqual(plan, Engine.buildDailyPlan(bank, state, '2026-12-22'));
  assert.notDeepEqual(plan.questionIds, Engine.buildDailyPlan(bank, state, '2026-12-23').questionIds);
  state.dailyPlans[plan.date] = plan;
  const active = session('started-daily', plan.questionIds.map(id => lookup.get(id)), {}, plan.date, 'daily');
  delete active.submittedAt; active.date = plan.date;
  state.activeSession = active;
  const modified = addSession(state, 'update', bank.slice(0, 25), () => true, '2026-12-22');
  assert.deepEqual(plan, Engine.buildDailyPlan(bank, modified, plan.date));
});

test('weak topics receive more new practice than equally observed strong topics', () => {
  const exposed = bank.filter(q => q.year === 2011 || q.year === 2012);
  let state = addSession(Engine.defaultState(), 'diagnostic', exposed, q => q.topic !== 'Geometry', '2026-12-20', 'placement');
  const plan = Engine.buildDailyPlan(bank, state, '2026-12-22');
  const newQuestions = plan.questionIds.map(id => lookup.get(id)).filter(q => !exposed.some(e => e.id === q.id));
  const geometry = newQuestions.filter(q => q.topic === 'Geometry').length;
  const algebra = newQuestions.filter(q => q.topic === 'Algebra').length;
  assert.ok(geometry > algebra, `Geometry ${geometry}, Algebra ${algebra}`);
  assert.ok(plan.questionIds.every(id => isPractice(lookup.get(id))));
  const summary = Engine.summarize(bank, state, '2026-12-22');
  assert.ok(summary.topicStats.find(row => row.topic === 'Geometry').needsWork);
});

test('all AMC 8 papers stay out of daily practice, including in the final week and after opt-out', () => {
  let state = Engine.defaultState();
  state = addSession(state, 'exhaust-old', amc8.filter(q => q.year < 2025), () => true, '2026-12-01');
  for (const date of ['2026-12-22', '2027-01-13', '2027-01-14', '2027-01-21']) {
    const plan = Engine.buildDailyPlan(bank, state, date);
    assert.equal(plan.count, 10);
    assert.ok(plan.questionIds.every(id => isPractice(lookup.get(id))));
  }
  state.profile.reserveRecent = false;
  assert.ok(Engine.buildDailyPlan(bank, state, '2026-12-22').questionIds.every(id => isPractice(lookup.get(id))));
  assert.equal(Engine.buildDailyPlan(amc8, state, '2026-12-22').count, 0, 'missing AMC 10 data never falls back to AMC 8');
});

test('misses become due tomorrow; correct recall moves review 3 then 7 days out', () => {
  const q = amc10.find(q => q.topic === 'Geometry' && q.practiceTier === 'core');
  let state = addSession(targetState(), 'miss', [q], () => false, '2026-12-21');
  const today = Engine.buildDailyPlan(bank, state, '2026-12-21');
  assert.ok(!today.questionIds.includes(q.id), 'no same-day repeat');
  const tomorrow = Engine.buildDailyPlan(bank, state, '2026-12-22');
  assert.ok(tomorrow.questionIds.includes(q.id));
  assert.match(tomorrow.reasons[q.id], /missed/);
  state = addSession(state, 'first-recall', [q], () => true, '2026-12-22');
  assert.ok(!Engine.buildDailyPlan(bank, state, '2026-12-24').questionIds.includes(q.id));
  assert.ok(Engine.buildDailyPlan(bank, state, '2026-12-25').questionIds.includes(q.id));
  state = addSession(state, 'second-recall', [q], () => true, '2026-12-25');
  assert.ok(!Engine.buildDailyPlan(bank, state, '2026-12-31').questionIds.includes(q.id));
  assert.ok(Engine.buildDailyPlan(bank, state, '2027-01-01').questionIds.includes(q.id));
});

test('same-day exposures are excluded and no duplicate questions appear if the pool is exhausted', () => {
  let state = addSession(Engine.defaultState(), 'full-day', amc10, () => true, '2026-12-22');
  const plan = Engine.buildDailyPlan(bank, state, '2026-12-22');
  assert.equal(plan.count, 0);
  assert.deepEqual(plan.questionIds, []);
  assert.match(plan.summary, /already been practised/);
});

test('validated backups round-trip active timers, progress, plans, notes, and envelopes', () => {
  let state = addSession(Engine.defaultState(), 'completed', bank.slice(0, 3), () => true, '2026-12-21');
  const active = session('active', bank.slice(5, 8), {}, '2026-12-22', 'placement');
  delete active.submittedAt;
  Object.assign(active, {deadline: Date.parse('2026-12-22T15:40:00.000Z'), currentIndex: 2, lastTickAt: Date.parse('2026-12-22T15:01:00.000Z')});
  state.activeSession = active;
  const plan = Engine.buildDailyPlan(bank, state, '2026-12-22');
  state.dailyPlans[plan.date] = plan;
  state.notes[bank[0].id] = 'Check the units.';
  const result = Engine.validateImport(JSON.parse(JSON.stringify(state)), bank);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.deepEqual(result.state, state);
  assert.equal(Engine.validateImport({state}, bank).ok, true);
  const submitted = {...active, submittedAt: '2026-12-22T15:30:00.000Z'};
  assert.equal(Engine.recordSession(state, submitted).activeSession, null);
});

test('pausable timer state and fractional active duration survive imports and completion', () => {
  const state = Engine.defaultState();
  const active = session('pausable-clock', bank.slice(0, 2), {}, '2026-12-22', 'placement');
  delete active.submittedAt;
  Object.assign(active, {timerVersion: 2, paused: true, durationSeconds: 42.125, questionSeconds: {[bank[0].id]: 40.5}});
  state.activeSession = active;
  const imported = Engine.validateImport(JSON.parse(JSON.stringify(state)), bank);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  assert.deepEqual(imported.state.activeSession, active);
  const completed = Engine.recordSession(imported.state, {...active, submittedAt: '2026-12-22T16:00:00.000Z'});
  assert.equal(completed.activeSession, null);
  assert.equal(completed.sessions[0].durationSeconds, 42.125);
  assert.equal(completed.sessions[0].timerVersion, 2);
  assert.equal(completed.sessions[0].paused, true);
});

test('malformed pause flags and unsupported active timer versions are rejected while legacy records remain valid', () => {
  const state = Engine.defaultState();
  const active = session('timer-validation', bank.slice(0, 2), {}, '2026-12-22', 'placement');
  delete active.submittedAt;
  state.activeSession = active;
  assert.equal(Engine.validateImport(state, bank).ok, true);
  for (const patch of [{timerVersion: 1}, {timerVersion: '2'}, {timerVersion: null}, {paused: 'true'}, {paused: 1}, {paused: null}, {timerVersion: 2, durationSeconds: 2400.01}]) {
    const malformed = {...state, activeSession: {...active, ...patch}};
    const result = Engine.validateImport(malformed, bank);
    assert.equal(result.ok, false, JSON.stringify(patch));
    assert.equal(result.state, null);
  }
  assert.equal(Engine.validateImport({...state, activeSession: {...active, timed: false, timerVersion: 2, paused: false, durationSeconds: 3600.5}}, bank).ok, true);
});

test('malformed backups fail closed without altering the current state', () => {
  const original = Engine.defaultState();
  const mutations = [
    s => s.schemaVersion = 99,
    s => s.profile.contestDate = '2027-02-30',
    s => s.profile.dailyCount = -1,
    s => s.sessions = [session('bad', [{id: 'invented-question'}], {})],
    s => s.sessions = [session('bad', [bank[0]], {[bank[0].id]: 'Z'})],
    s => s.dailyPlans = {'2026-12-21': {questionIds: [bank[0].id, bank[0].id]}},
    s => s.notes = {'unknown-question': 'anything'},
    s => s.sessions = [session('same', [bank[0]], {}), session('same', [bank[1]], {})]
  ];
  for (const mutate of mutations) {
    const object = JSON.parse(JSON.stringify(original)); mutate(object);
    const result = Engine.validateImport(object, bank);
    assert.equal(result.ok, false);
    assert.equal(result.state, null);
    assert.ok(result.errors.length);
  }
  const polluted = JSON.parse('{"schemaVersion":1,"__proto__":{"polluted":true}}');
  assert.equal(Engine.validateImport(polluted, bank).ok, false);
  assert.equal({}.polluted, undefined);
  assert.deepEqual(original, Engine.defaultState());
});

test('invalid date and active-session state are rejected', () => {
  assert.throws(() => Engine.buildDailyPlan(bank, Engine.defaultState(), '2026-13-01'), /valid local practice date/);
  const state = Engine.defaultState();
  const active = session('active', bank.slice(0, 2), {});
  delete active.submittedAt; active.currentIndex = 9;
  state.activeSession = active;
  assert.equal(Engine.validateImport(state, bank).ok, false);
});

test('duplicate source IDs fail loudly instead of silently swapping answer keys', () => {
  assert.equal(Engine.validateBank(bank).ok, true);
  const corrupted = bank.concat({...bank[0], answer: wrong(bank[0])});
  assert.equal(Engine.validateBank(corrupted).ok, false);
  assert.throws(() => Engine.buildPlacement(corrupted), /duplicate question ID/);
  assert.throws(() => Engine.scoreSession(corrupted, session('test', [bank[0]], {})), /duplicate question ID/);
});


test('new daily plans replace old AMC 8 plans while an active or completed legacy set remains frozen', () => {
  const legacyIds = amc8.slice(0, 10).map(q => q.id);
  const legacy = {date: '2026-12-22', questionIds: legacyIds, reasons: {}, count: 10, targetBand: 2, summary: 'Legacy set'};
  const state = Engine.defaultState();
  state.dailyPlans[legacy.date] = legacy;
  const replaced = Engine.buildDailyPlan(bank, state, legacy.date);
  assert.ok(replaced.questionIds.every(id => isPractice(lookup.get(id))));
  assert.deepEqual(state.dailyPlans[legacy.date], legacy, 'selector does not mutate stored state');
  const active = session('legacy-active', amc8.slice(0, 10), {}, legacy.date, 'daily');
  delete active.submittedAt; active.date = legacy.date;
  state.activeSession = active;
  assert.deepEqual(Engine.buildDailyPlan(bank, state, legacy.date), legacy);
  const valid = Engine.validateImport(state, bank);
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.state.activeSession.questionIds, legacyIds);
  const completed = {...active, submittedAt: '2026-12-22T15:20:00.000Z'};
  const doneState = Engine.recordSession(state, completed);
  assert.deepEqual(Engine.buildDailyPlan(bank, doneState, legacy.date), legacy);
  assert.ok(Engine.buildDailyPlan(bank, doneState, '2026-12-23').questionIds.every(id => isPractice(lookup.get(id))));
});

test('stretch is limited to one daily question and needs successful recent core practice evidence', () => {
  let state = targetState();
  const tier = id => Engine.practiceTierOf(lookup.get(id));
  assert.equal(Engine.buildDailyPlan(bank, state, '2026-12-22').questionIds.filter(id => tier(id) === 'stretch').length, 0);
  state = addSession(state, 'amc8-success', amc8.filter(q => q.topic === 'Geometry'), () => true, '2026-12-20');
  assert.equal(Engine.buildDailyPlan(bank, state, '2026-12-22').questionIds.filter(id => tier(id) === 'stretch').length, 0, 'AMC 8 position bands do not unlock AMC 10 stretch');
  const core = amc10.filter(q => q.practiceTier === 'core' && q.topic === 'Geometry').slice(0, 4);
  state = addSession(state, 'core-success', core, () => true, '2026-12-21');
  const plan = Engine.buildDailyPlan(bank, state, '2026-12-22');
  const stretches = plan.questionIds.filter(id => tier(id) === 'stretch');
  assert.equal(stretches.length, 1);
  assert.equal(lookup.get(stretches[0]).topic, 'Geometry');
  state.profile.dailyCount = 5;
  assert.equal(Engine.buildDailyPlan(bank, state, '2026-12-22').questionIds.filter(id => tier(id) === 'stretch').length, 0);
  const regular = amc10.filter(q => q.practiceTier !== 'stretch');
  state = addSession(targetState(), 'all-regular-today', regular, () => true, '2026-12-22');
  assert.ok(Engine.buildDailyPlan(bank, state, '2026-12-22').count <= 1, 'pool exhaustion cannot fill the day with stretch');
});

test('manual practice stays in the requested tier and target and honors topic filters', () => {
  for (const tier of ['foundation', 'bridge', 'core', 'stretch']) {
    const state = targetState(tier === 'foundation' ? 'amc8-1-10' : tier === 'bridge' ? 'amc8-15-20' : 'amc8-20-25');
    const options = {tier, count: 5, topic: 'Geometry', date: '2026-12-22'};
    const result = Engine.buildPracticeSet(bank, state, options);
    assert.ok(result.count > 0 && result.count <= 6);
    assert.equal(new Set(result.questionIds).size, result.count);
    assert.ok(result.questionIds.every(id => isPractice(lookup.get(id)) && (tier === 'stretch' && Engine.isGpt(lookup.get(id)) ? lookup.get(id).number >= 21 : tier === Engine.practiceTierOf(lookup.get(id))) && lookup.get(id).topic === 'Geometry'));
    assert.deepEqual(result, Engine.buildPracticeSet(bank.slice().reverse(), state, options));
  }
  assert.throws(() => Engine.buildPracticeSet(bank, Engine.defaultState(), {tier: 'invented'}), /Choose/);
  assert.throws(() => Engine.buildPracticeSet(bank, Engine.defaultState(), {topic: 'Trigonometry'}), /valid practice topic/);
});

test('separate contest summaries ignore unrelated sessions and mixed scoring preserves source identity', () => {
  let state = addSession(Engine.defaultState(), 'amc8-paper', amc8.slice(0, 25), () => true, '2026-12-20', 'year');
  state = addSession(state, 'amc10-practice', amc10.slice(0, 4), () => false, '2026-12-21');
  const eight = Engine.summarize(amc8, state, '2026-12-22');
  const ten = Engine.summarize(amc10, state, '2026-12-22');
  assert.equal(eight.attempts, 25); assert.equal(eight.sessionCount, 1); assert.equal(eight.firstAttemptAccuracy, 1);
  assert.equal(ten.attempts, 4); assert.equal(ten.sessionCount, 1); assert.equal(ten.firstAttemptAccuracy, 0);
  assert.equal(ten.recentSessions[0].id, 'amc10-practice');
  const score = Engine.scoreSession(bank, {questionIds: [amc8[0].id, amc10[0].id], answers: {[amc8[0].id]: amc8[0].answer}});
  assert.equal(score.contestBreakdown.find(x => x.contest === 'AMC8').correct, 1);
  assert.equal(score.contestBreakdown.find(x => x.contest === 'AMC10').correct, 0);
  assert.equal(Engine.questionLabel(amc10[0]), '2022 AMC 10A #1');
});

test('stretch session records and mixed-bank progress retain compatible version-one backups', () => {
  let state = addSession(Engine.defaultState(), 'old-amc8-placement', amc8.slice(0, 25), () => true, '2026-12-20', 'placement');
  const items = amc10.filter(q => q.practiceTier === 'stretch').slice(0, 3);
  state = addSession(state, 'stretch', items, () => true, '2026-12-21', 'stretch');
  const result = Engine.validateImport(state, bank);
  assert.equal(result.ok, true);
  assert.deepEqual(result.state, state);
  assert.equal(result.state.schemaVersion, 1);
});


test('a complete AMC 8 paper taken through the full-test page fulfills placement without a repeat', () => {
  const paper = Engine.buildFullPaper(bank, 2023).map(id => lookup.get(id));
  const state = addSession(Engine.defaultState(), 'complete-paper', paper, () => true, '2026-12-21', 'year');
  assert.equal(Engine.summarize(bank, state).placementComplete, true);
  assert.equal(Engine.summarize(amc8, state).placementComplete, true);
  assert.equal(Engine.summarize(amc10, state).placementComplete, false);
  const partial = addSession(Engine.defaultState(), 'partial', paper.slice(0, 24), () => true, '2026-12-21', 'year');
  assert.equal(Engine.summarize(bank, partial).placementComplete, false);
  const reordered = addSession(Engine.defaultState(), 'reordered', paper.slice().reverse(), () => true, '2026-12-21', 'year');
  assert.equal(Engine.summarize(bank, reordered).placementComplete, false);
  const mixed = paper.slice(); mixed[0] = amc10[0];
  assert.equal(Engine.summarize(bank, addSession(Engine.defaultState(), 'mixed', mixed, () => true, '2026-12-21', 'year')).placementComplete, false);
});

test('guessed reports and fractional question timings round-trip without inventing legacy reports', () => {
  const items = amc10.slice(0, 3);
  const completed = session('reported', items, Object.fromEntries(items.map(q => [q.id, q.answer])));
  completed.guesses = {[items[0].id]: true, [items[1].id]: false};
  completed.questionSeconds = {[items[0].id]: 12.25, [items[1].id]: 0};
  let state = Engine.recordSession(Engine.defaultState(), completed);
  const legacy = session('legacy', [items[0]], {[items[0].id]: items[0].answer});
  state = Engine.recordSession(state, legacy);
  const active = {...completed, id: 'active-reported', currentIndex: 1};
  delete active.submittedAt;
  state.activeSession = active;
  const result = Engine.validateImport(JSON.parse(JSON.stringify({state})), bank);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.deepEqual(result.state, state);
  assert.equal(Object.hasOwn(result.state.sessions[1], 'guesses'), false);
  const rows = Engine.scoreSession(bank, result.state.sessions[0]).questionResults;
  assert.deepEqual(rows.map(row => row.guessed), [true, false, null]);
  assert.deepEqual(rows.map(row => row.seconds), [12.25, 0, null]);
  assert.equal(Engine.scoreSession(bank, result.state.sessions[1]).questionResults[0].guessed, null);
});

test('guess and timing summaries reconcile without changing scores or counting unanswered guesses', () => {
  const items = amc10.slice(0, 6);
  const record = session('metrics', items, {
    [items[0].id]: items[0].answer, [items[1].id]: wrong(items[1]),
    [items[2].id]: items[2].answer, [items[3].id]: items[3].answer,
    [items[5].id]: wrong(items[5])
  });
  record.guesses = {[items[0].id]: true, [items[1].id]: true, [items[2].id]: false, [items[4].id]: true, [items[5].id]: false};
  record.questionSeconds = {[items[0].id]: 12.25, [items[1].id]: 0, [items[2].id]: 7.75, [items[4].id]: 3};
  const scored = Engine.scoreSession(bank, record);
  const unreported = {...record};
  delete unreported.guesses;
  assert.equal(scored.correct, 3);
  assert.equal(scored.correct, Engine.scoreSession(bank, unreported).correct);
  assert.equal(scored.percent, 50);
  assert.equal(scored.answered, 5);
  assert.equal(scored.questionResults[4].guessed, null);
  assert.equal(scored.questionResults[4].seconds, 3, 'time spent on unanswered questions remains useful');
  const expected = {guessedCount: 2, guessedCorrect: 1, notGuessedCount: 2, notGuessedCorrect: 1, unknownGuessCount: 1, totalQuestionSeconds: 23, timedQuestionCount: 4, averageQuestionSeconds: 5.75};
  const state = Engine.recordSession(Engine.defaultState(), record);
  const summary = Engine.summarize(bank, state);
  for (const [key, value] of Object.entries(expected)) {
    assert.equal(scored[key], value, 'score.' + key);
    assert.equal(summary[key], value, 'summary.' + key);
    if (key !== 'averageQuestionSeconds') {
      assert.equal(scored.topicBreakdown.reduce((sum, topic) => sum + topic[key], 0), value, 'score topics.' + key);
      assert.equal(summary.topicStats.reduce((sum, topic) => sum + topic[key], 0), value, 'summary topics.' + key);
      assert.equal(scored.contestBreakdown.reduce((sum, contest) => sum + contest[key], 0), value, 'score contests.' + key);
    }
  }
  assert.equal(scored.guessedCount + scored.notGuessedCount + scored.unknownGuessCount, scored.answered);
  const empty = Engine.summarize(bank, Engine.defaultState());
  assert.equal(empty.averageQuestionSeconds, null);
  assert.equal(empty.timedQuestionCount, 0);
  assert.equal(Engine.summarize(amc8, state).totalQuestionSeconds, 0, 'contest-specific summaries do not leak unrelated timing');
});

test('guess imports reject malformed values and out-of-session question IDs', () => {
  const items = amc10.slice(0, 2);
  const record = session('bad-guess', items, {[items[0].id]: items[0].answer});
  const invalid = [null, [], 'yes', true, {[items[0].id]: 'true'}, {[items[0].id]: 1}, {[items[0].id]: null}, {[items[0].id]: undefined}, {[amc10[2].id]: false}, JSON.parse('{"__proto__": {"polluted": true}}')];
  for (const guesses of invalid) {
    const state = Engine.defaultState();
    state.sessions = [{...record, guesses}];
    const result = Engine.validateImport(state, bank);
    assert.equal(result.ok, false, 'invalid report: ' + JSON.stringify(guesses));
    assert.equal(result.state, null);
    assert.throws(() => Engine.recordSession(Engine.defaultState(), state.sessions[0]));
  }
  const state = Engine.recordSession(Engine.defaultState(), {...record, guesses: {}});
  assert.equal(Engine.validateImport(state, bank).ok, true);
  assert.equal(Engine.scoreSession(bank, state.sessions[0]).unknownGuessCount, 1);
});

test('a correct guessed answer retains its score and receives next-day review', () => {
  const q = amc10.find(q => q.practiceTier === 'core' && q.topic === 'Geometry');
  const guessed = session('lucky-answer', [q], {[q.id]: q.answer}, '2026-12-21');
  guessed.guesses = {[q.id]: true};
  let state = Engine.recordSession(targetState(), guessed);
  assert.equal(Engine.scoreSession(bank, guessed).correct, 1);
  assert.equal(Engine.summarize(bank, state).firstAttemptAccuracy, 1);
  assert.ok(!Engine.buildDailyPlan(bank, state, '2026-12-21').questionIds.includes(q.id));
  const tomorrow = Engine.buildDailyPlan(bank, state, '2026-12-22');
  assert.ok(tomorrow.questionIds.includes(q.id));
  assert.match(tomorrow.reasons[q.id], /guessed answer/);
  const recalled = session('understood-answer', [q], {[q.id]: q.answer}, '2026-12-22');
  recalled.guesses = {[q.id]: false};
  state = Engine.recordSession(state, recalled);
  assert.ok(!Engine.buildDailyPlan(bank, state, '2026-12-24').questionIds.includes(q.id));
  assert.ok(Engine.buildDailyPlan(bank, state, '2026-12-25').questionIds.includes(q.id), 'a confident recall begins a fresh three-day interval');
});

test('reported guesses do not supply successful core evidence for stretch, while legacy history stays compatible', () => {
  const items = amc10.filter(q => q.practiceTier === 'core' && q.topic === 'Geometry').slice(0, 3);
  const record = session('core-reports', items, Object.fromEntries(items.map(q => [q.id, q.answer])), '2026-12-21');
  let legacyState = Engine.recordSession(Engine.defaultState(), record);
  assert.equal(Engine.summarize(bank, legacyState).topicStats.find(row => row.topic === 'Geometry').stretchReady, true);
  record.guesses = Object.fromEntries(items.map(q => [q.id, true]));
  let state = Engine.recordSession(Engine.defaultState(), record);
  let geometry = Engine.summarize(bank, state).topicStats.find(row => row.topic === 'Geometry');
  assert.equal(geometry.currentAccuracy, 1, 'reported score stays accurate');
  assert.equal(geometry.stretchReady, false);
  assert.equal(geometry.needsWork, true);
  const plan = Engine.buildDailyPlan(bank, state, '2026-12-22');
  assert.ok(!plan.questionIds.some(id => lookup.get(id).practiceTier === 'stretch'));
  const recall = session('core-recalls', items, Object.fromEntries(items.map(q => [q.id, q.answer])), '2026-12-22');
  recall.guesses = Object.fromEntries(items.map(q => [q.id, false]));
  state = Engine.recordSession(state, recall);
  geometry = Engine.summarize(bank, state).topicStats.find(row => row.topic === 'Geometry');
  assert.equal(geometry.stretchReady, true);
  assert.equal(geometry.needsWork, false);
  assert.equal(geometry.guessedCount, 3);
  assert.equal(geometry.notGuessedCount, 3);
});

test('target ranges cover AMC 10 positions 1–18 with only the intended shared boundary', () => {
  const expected = [
    ['amc8-1-10', 1, 3], ['amc8-10-15', 4, 6],
    ['amc8-15-20', 7, 10], ['amc8-20-25', 10, 18]
  ];
  assert.deepEqual(Engine.PRACTICE_TARGETS.map(t => [t.id, t.amc10Min, t.amc10Max]), expected);
  for (const [id, min, max] of expected) {
    const classified = amc10.filter(q => q.exam === '2022A' && Engine.questionInPracticeTarget(q, id));
    assert.deepEqual(classified.map(q => q.number), Array.from({length: max - min + 1}, (_, i) => i + min));
    assert.ok(amc8.every(q => !Engine.questionInPracticeTarget(q, id)));
  }
  assert.equal(Engine.questionInPracticeTarget(amc10[0], {id: 'invented', amc10Min: 1, amc10Max: 18}), false);
  assert.equal(Engine.practiceTierOf({...amc10[0], practiceTier: undefined}), 'foundation');
});

test('placement recommendation starts at the first insecure block rather than using total score alone', () => {
  const paper = amc8.filter(q => q.year === 2024);
  const cases = [
    {name: 'early-gaps', correct: q => q.number > 10 || q.number <= 7, target: 'amc8-1-10'},
    {name: 'middle-gaps', correct: q => q.number <= 10 || q.number >= 16, target: 'amc8-10-15'},
    {name: 'later-gaps', correct: q => q.number <= 15 || q.number >= 21, target: 'amc8-15-20'},
    {name: 'final-five', correct: q => q.number <= 20, target: 'amc8-20-25'},
    {name: 'threshold', correct: q => ![9, 10, 15, 20].includes(q.number), target: 'amc8-20-25'}
  ];
  for (const row of cases) {
    const state = addSession(Engine.defaultState(), row.name, paper, row.correct, '2026-12-20', 'placement');
    const before = JSON.stringify(state);
    const recommendation = Engine.recommendPracticeTarget(bank, state);
    assert.equal(recommendation.id, row.target, row.name);
    assert.equal(recommendation.source, 'placement');
    assert.equal(recommendation.assessmentId, row.name);
    assert.equal(Engine.resolvePracticeTarget(bank, state).mode, 'auto');
    const plan = Engine.buildDailyPlan(bank, state, '2026-12-22');
    assert.ok(plan.count > 0);
    assert.ok(plan.questionIds.every(id => Engine.questionInPracticeTarget(lookup.get(id), recommendation)));
    assert.equal(JSON.stringify(state), before, 'recommendation and plan do not mutate learner history');
  }
});

test('guessed placement answers keep their scores but cannot establish a secure starting block', () => {
  const paper = amc8.filter(q => q.year === 2024);
  const record = session('guessed-placement', paper, Object.fromEntries(paper.map(q => [q.id, q.answer])), '2026-12-20', 'placement');
  record.guesses = Object.fromEntries(paper.filter(q => q.number <= 3).map(q => [q.id, true]));
  const state = Engine.recordSession(Engine.defaultState(), record);
  assert.equal(Engine.scoreSession(bank, record).correct, 25);
  assert.equal(Engine.recommendPracticeTarget(bank, state).id, 'amc8-1-10');
  delete record.guesses;
  const legacy = Engine.recordSession(Engine.defaultState(), record);
  assert.equal(Engine.recommendPracticeTarget(bank, legacy).id, 'amc8-20-25', 'unreported legacy guesses preserve original behavior');
});

test('only the latest complete original AMC 8 paper resets the placement recommendation', () => {
  const paper = amc8.filter(q => q.year === 2024);
  let state = addSession(Engine.defaultState(), 'strong-old', paper, () => true, '2026-12-18', 'placement');
  state = addSession(state, 'weak-new', paper, q => q.number <= 10, '2026-12-20', 'year');
  state = addSession(state, 'partial-newer', paper.slice(0, 24), () => true, '2026-12-21', 'year');
  state = addSession(state, 'reordered-newer', paper.slice().reverse(), () => true, '2026-12-22', 'year');
  state.sessions.reverse();
  const recommendation = Engine.recommendPracticeTarget(bank, state);
  assert.equal(recommendation.id, 'amc8-10-15');
  assert.equal(recommendation.assessmentId, 'weak-new');
});

test('automatic progression requires distinct confident practice over multiple sessions and preserves a manual choice', () => {
  const paper = amc8.filter(q => q.year === 2024), foundation = amc10.filter(q => q.number <= 3);
  let state = addSession(Engine.defaultState(), 'placement-start', paper, () => false, '2026-12-18', 'placement');
  state = addSession(state, 'learn-one', foundation.slice(0, 6), () => true, '2026-12-20');
  assert.equal(Engine.recommendPracticeTarget(bank, state).id, 'amc8-1-10');
  state = addSession(state, 'learn-two', foundation.slice(6, 10), () => true, '2026-12-21');
  const recommended = Engine.recommendPracticeTarget(bank, state);
  assert.equal(recommended.id, 'amc8-10-15');
  assert.equal(recommended.source, 'performance');
  assert.match(recommended.reason, /10 distinct/);
  assert.ok(Engine.buildDailyPlan(bank, state, '2026-12-22').questionIds.every(id => Engine.questionInPracticeTarget(lookup.get(id), 'amc8-10-15')));
  state.profile.practiceTarget = 'amc8-1-10';
  const chosen = Engine.resolvePracticeTarget(bank, state);
  assert.equal(chosen.id, 'amc8-1-10');
  assert.equal(chosen.mode, 'manual');
  assert.equal(chosen.recommendation.id, 'amc8-10-15');
  state.profile.practiceTarget = 'auto';
  state = addSession(state, 'fresh-placement', paper, () => false, '2026-12-22', 'year');
  assert.equal(Engine.recommendPracticeTarget(bank, state).id, 'amc8-1-10', 'older practice does not override a newer assessment');
});

test('guesses, a single session, and repeatedly answering one question cannot trigger automatic advancement', () => {
  const items = amc10.filter(q => q.number <= 3).slice(0, 10);
  let single = addSession(Engine.defaultState(), 'only-session', items, () => true, '2026-12-20');
  assert.equal(Engine.recommendPracticeTarget(bank, single).id, 'amc8-1-10');
  let repeated = Engine.defaultState();
  for (let n = 0; n < 12; n++) repeated = addSession(repeated, 'repeat-' + n, [items[0]], () => true, n < 6 ? '2026-12-20' : '2026-12-21');
  assert.equal(Engine.recommendPracticeTarget(bank, repeated).id, 'amc8-1-10');
  let guessed = Engine.defaultState();
  for (let n = 0; n < 2; n++) {
    const part = items.slice(n * 5, n * 5 + 5), row = session('guessed-' + n, part, Object.fromEntries(part.map(q => [q.id, q.answer])), '2026-12-' + (20 + n));
    row.guesses = Object.fromEntries(part.map(q => [q.id, true]));
    guessed = Engine.recordSession(guessed, row);
  }
  assert.equal(Engine.recommendPracticeTarget(bank, guessed).id, 'amc8-1-10');
});

test('manual ranges constrain every daily and practice candidate, including overdue reviews and stretch requests', () => {
  for (const target of Engine.PRACTICE_TARGETS) {
    let state = addSession(targetState(target.id), 'earlier-exposure', amc10, q => q.number < 4, '2026-12-18');
    const daily = Engine.buildDailyPlan(bank, state, '2026-12-22');
    assert.ok(daily.count > 0);
    assert.ok(daily.questionIds.every(id => Engine.questionInPracticeTarget(lookup.get(id), target)), target.id + ' daily');
    for (const tier of ['all', 'foundation', 'bridge', 'core', 'stretch']) {
      const practice = Engine.buildPracticeSet(bank, state, {tier, count: 25, date: '2026-12-22'});
      assert.ok(practice.questionIds.every(id => Engine.questionInPracticeTarget(lookup.get(id), target)), target.id + ' ' + tier);
      if (tier === 'all') assert.ok(practice.questionIds.every(id => Engine.isGpt(lookup.get(id)) || lookup.get(id).number <= 15), 'regular AMC 10 practice excludes optional stretch');
      if (tier === 'stretch' && target.amc10Max < 16) { assert.equal(practice.count, 0); assert.match(practice.summary, /Settings/); }
    }
  }
});

test('a small target pool never borrows out-of-range questions when it is exhausted', () => {
  const state = targetState('amc8-1-10');
  state.profile.dailyCount = 25;
  const smallBank = amc8.concat(gpt, amc10.filter(q => q.number > 3 || q.exam === '2022A'));
  const plan = Engine.buildDailyPlan(smallBank, state, '2026-12-22');
  assert.equal(plan.count, 6);
  assert.ok(plan.questionIds.every(id => Engine.questionInPracticeTarget(lookup.get(id), 'amc8-1-10')));
  const practice = Engine.buildPracticeSet(smallBank, state, {count: 25, date: '2026-12-22'});
  assert.equal(practice.count, 6);
  const exhausted = addSession(state, 'today-foundation', amc10.filter(q => q.number <= 3 && q.exam === '2022A'), () => true, '2026-12-22');
  assert.equal(Engine.buildDailyPlan(smallBank, exhausted, '2026-12-22').count, 0);
});

test('unstarted daily plans refresh on target, mode, count, or new assessment changes', () => {
  const state = targetState('amc8-1-10'), date = '2026-12-22';
  const first = Engine.buildDailyPlan(bank, state, date);
  state.dailyPlans[date] = first;
  assert.deepEqual(Engine.buildDailyPlan(bank, state, date), first);
  state.profile.practiceTarget = 'amc8-20-25';
  const harder = Engine.buildDailyPlan(bank, state, date);
  assert.ok(harder.questionIds.every(id => Engine.questionInPracticeTarget(lookup.get(id), 'amc8-20-25')));
  assert.notEqual(harder.policySignature, first.policySignature);
  state.dailyPlans[date] = harder;
  state.profile.dailyCount = 5;
  const shorter = Engine.buildDailyPlan(bank, state, date);
  assert.equal(shorter.count, 6);
  state.dailyPlans[date] = shorter;
  state.profile.practiceTarget = 'auto';
  const automatic = Engine.buildDailyPlan(bank, state, date);
  assert.ok(automatic.questionIds.every(id => Engine.questionInPracticeTarget(lookup.get(id), 'amc8-1-10')));
  assert.equal(automatic.practiceTargetMode, 'auto');
  state.dailyPlans[date] = automatic;
  const assessed = addSession(state, 'new-placement', amc8.filter(q => q.year === 2024), () => true, '2026-12-21', 'placement');
  const updated = Engine.buildDailyPlan(bank, assessed, date);
  assert.equal(updated.practiceTargetId, 'amc8-20-25');
  const legacy = {...harder}; delete legacy.policyVersion; delete legacy.policySignature;
  state.dailyPlans[date] = legacy;
  assert.ok(Engine.buildDailyPlan(bank, state, date).questionIds.every(id => Engine.questionInPracticeTarget(lookup.get(id), 'amc8-1-10')));
  assert.deepEqual(state.dailyPlans[date], legacy, 'the selector leaves the original plan object intact');
});

test('an active set preserves its answers, guesses, timings, and original questions after a target change', () => {
  const state = targetState('amc8-1-10'), date = '2026-12-22';
  const plan = Engine.buildDailyPlan(bank, state, date);
  state.dailyPlans[date] = plan;
  const active = session('in-progress-target', plan.questionIds.map(id => lookup.get(id)), {[plan.questionIds[0]]: lookup.get(plan.questionIds[0]).answer}, date, 'daily');
  delete active.submittedAt;
  Object.assign(active, {date, currentIndex: 2, guesses: {[plan.questionIds[0]]: true}, questionSeconds: {[plan.questionIds[0]]: 13.25}, practiceTier: 'all', practiceTargetId: 'amc8-1-10'});
  state.activeSession = active;
  state.profile.practiceTarget = 'amc8-20-25';
  const before = JSON.stringify(state);
  assert.deepEqual(Engine.buildDailyPlan(bank, state, date), plan);
  assert.equal(JSON.stringify(state), before);
  const imported = Engine.validateImport(JSON.parse(before), bank);
  assert.equal(imported.ok, true, imported.errors.join('; '));
  assert.deepEqual(imported.state, state);
});

test('old backups acquire Automatic targets and malformed new target settings are rejected', () => {
  const old = targetState(); delete old.profile.practiceTarget;
  const migrated = Engine.validateImport(old, bank);
  assert.equal(migrated.ok, true);
  assert.equal(migrated.state.profile.practiceTarget, 'auto');
  for (const invalid of ['beginner', '', null, 1, {}, [], true]) {
    const bad = Engine.defaultState(); bad.profile.practiceTarget = invalid;
    const result = Engine.validateImport(bad, bank);
    assert.equal(result.ok, false, JSON.stringify(invalid));
    assert.match(result.errors[0], /practice target/);
  }
  for (const target of Engine.PRACTICE_TARGETS) {
    const state = targetState(target.id), plan = Engine.buildDailyPlan(bank, state, '2026-12-22');
    state.dailyPlans[plan.date] = plan;
    const valid = Engine.validateImport(state, bank);
    assert.equal(valid.ok, true);
    assert.deepEqual(valid.state, state);
    for (const year of years) assert.deepEqual(Engine.buildFullPaper(bank, year).map(id => lookup.get(id).number), Array.from({length: 25}, (_, i) => i + 1));
  }
});


function assertBalancedPractice(result, expectedCount) {
  if (expectedCount !== undefined) assert.equal(result.count, expectedCount);
  const ids = result.questionIds;
  const generated = ids.filter(id => /^amc8-original-/.test(id)).length;
  const original = ids.filter(id => /^amc10-/.test(id)).length;
  assert.equal(generated + original, ids.length, 'no real AMC 8 question enters a new practice set');
  assert.equal(generated, original, 'source quotas are exact');
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(result.gptCount, generated);
  assert.equal(result.amc10Count, original);
}
function generatedSession(id, mockNumber, correct = () => true, date = '2026-12-21') {
  const items = gpt.filter(q => q.mockNumber === mockNumber);
  const record = session(id, items, Object.fromEntries(items.map(q => [q.id, correct(q) ? q.answer : wrong(q)])), date, 'mock');
  record.mockNumber = mockNumber;
  return record;
}

test('generated source identity is explicit and can never collide with a real AMC 8 prefix', () => {
  assert.equal(Engine.validateBank(bank).ok, true);
  for (const q of gpt) {
    assert.equal(Engine.isGpt(q), true);
    assert.equal(Engine.isAmc8(q), false);
    assert.equal(Engine.isAmc10(q), false);
    assert.match(Engine.questionLabel(q), /^GPT-generated Mock \d\d #\d+$/);
  }
  assert.equal(Engine.isAmc8({id: 'amc8-original-01-01', contest: 'AMC8'}), false);
  assert.equal(Engine.isAmc8({id: 'amc8-made-up'}), false);
  for (const patch of [{sourceLabel: 'Official AMC8'}, {sourceType: 'official'}, {generated: false}, {mockNumber: 0}, {number: 26}, {choices: ['A','A','B','C','D']}, {statement: ''}]) {
    const malformed = bank.map(q => q.id === gpt[0].id ? {...q,...patch} : q);
    assert.equal(Engine.validateBank(malformed).ok, false, JSON.stringify(patch));
  }
  assert.equal(Engine.validateBank(bank.concat({...gpt[0], id:'another-generated-id'})).ok, false);
});

test('all fifteen generated full tests remain intact, ordered and separately scored', () => {
  for (let mockNumber = 1; mockNumber <= 15; mockNumber++) {
    const expected = gpt.filter(q => q.mockNumber === mockNumber).map(q => q.id);
    const actual = Engine.buildMockPaper(bank.slice().reverse(), mockNumber);
    assert.deepEqual(actual, expected);
    const scored = Engine.scoreSession(bank, generatedSession('mock-'+mockNumber,mockNumber));
    assert.equal(scored.total,25); assert.equal(scored.correct,25);
    assert.equal(scored.contestBreakdown.find(row=>row.contest==='GPT').total,25);
    assert.equal(scored.contestBreakdown.find(row=>row.contest==='AMC8').total,0);
    assert.equal(scored.contestBreakdown.find(row=>row.contest==='AMC10').total,0);
  }
  assert.throws(()=>Engine.buildMockPaper(bank,16),/complete GPT-generated mock/);
  assert.throws(()=>Engine.buildMockPaper(bank.filter(q=>q.id!==gpt[0].id),1),/every position/);
  assert.throws(()=>Engine.buildMockPaper(amc8.concat(amc10),1),/every position/);
  for(const year of years) assert.deepEqual(Engine.buildFullPaper(bank,year),amc8.filter(q=>q.year===year).map(q=>q.id));
  assert.deepEqual(Engine.buildPlacement(bank),amc8.filter(q=>q.year===2024).map(q=>q.id));
});

test('every target and odd requested size produces equal practice quotas without changing saved preferences', () => {
  for(const target of Engine.PRACTICE_TARGETS) for(const requested of [1,2,3,5,8,10,15,20,25]) {
    const state=targetState(target.id);state.profile.dailyCount=requested;
    const before=JSON.stringify(state);
    const expected=Math.min(24,Math.ceil(requested/2)*2);
    const daily=Engine.buildDailyPlan(bank,state,'2026-12-22');
    const practice=Engine.buildPracticeSet(bank,state,{count:requested,date:'2026-12-22'});
    assertBalancedPractice(daily,expected);assertBalancedPractice(practice,expected);
    for(const result of [daily,practice]) assert.ok(result.questionIds.every(id=>Engine.questionInPracticeTarget(lookup.get(id),target)));
    assert.equal(state.profile.dailyCount,requested);
    assert.equal(JSON.stringify(state),before);
  }
  assert.equal(Engine.balancedPracticeCount(5),6);
  assert.equal(Engine.balancedPracticeCount(25),24);
  assert.equal(Engine.balancedPracticeCount(undefined,4),4);
});

test('sparse or one-source pools shorten equally and never borrow from another source or target', () => {
  const state=targetState('amc8-1-10');state.profile.dailyCount=20;
  const ten=amc10.filter(q=>q.number<=3).slice(0,3);
  const generated=gpt.filter(q=>q.number<=10).slice(0,2);
  const small=amc8.concat(ten,generated,amc10.filter(q=>q.number>3),gpt.filter(q=>q.number>10));
  assertBalancedPractice(Engine.buildDailyPlan(small,state,'2026-12-22'),4);
  assertBalancedPractice(Engine.buildPracticeSet(small,state,{count:20,date:'2026-12-22'}),4);
  for(const missing of [amc8.concat(amc10),amc8.concat(gpt),amc8]) {
    assertBalancedPractice(Engine.buildDailyPlan(missing,state,'2026-12-22'),0);
    assertBalancedPractice(Engine.buildPracticeSet(missing,state,{count:20,date:'2026-12-22'}),0);
  }
  const exhausted=addSession(state,'today-amc',ten,()=>true,'2026-12-22');
  assertBalancedPractice(Engine.buildDailyPlan(small,exhausted,'2026-12-22'),0);
});

test('topic and stretch practice preserve the exact split and the selected topic on both sides', () => {
  for(const target of Engine.PRACTICE_TARGETS) for(const topic of Engine.TOPICS) {
    const state=targetState(target.id);
    const result=Engine.buildPracticeSet(bank,state,{count:10,topic,date:'2026-12-22'});
    assertBalancedPractice(result);
    assert.ok(result.count>0);
    assert.ok(result.questionIds.every(id=>lookup.get(id).topic===topic && Engine.questionInPracticeTarget(lookup.get(id),target)));
  }
  const stretch=Engine.buildPracticeSet(bank,targetState(),{tier:'stretch',count:7,topic:'Geometry',date:'2026-12-22'});
  assertBalancedPractice(stretch,8);
  assert.ok(stretch.questionIds.every(id=>lookup.get(id).topic==='Geometry' && (/^amc8-original-/.test(id)?lookup.get(id).number>=21:lookup.get(id).number>=16)));
  const noMatchingAmcTopic=bank.filter(q=>!(/^amc10-/.test(q.id)&&q.topic==='Geometry'));
  const empty=Engine.buildPracticeSet(noMatchingAmcTopic,targetState(),{count:10,topic:'Geometry',date:'2026-12-22'});
  assertBalancedPractice(empty,0);assert.match(empty.summary,/No matching pair/);
});

test('choosing one question creates an anchored pair with a matching opposite-source partner', () => {
  const state=targetState('amc8-1-10');
  for(const anchor of [amc10.find(q=>q.number===1),gpt.find(q=>q.number===3)]) {
    const pair=Engine.buildPracticeSet(bank,state,{count:2,topic:anchor.topic,includeId:anchor.id,date:'2026-12-22'});
    assertBalancedPractice(pair,2);assert.equal(pair.questionIds[0],anchor.id);
    assert.ok(pair.questionIds.every(id=>lookup.get(id).topic===anchor.topic && Engine.questionInPracticeTarget(lookup.get(id),state.profile.practiceTarget)));
    assert.match(pair.reasons[anchor.id],/chosen question/);
  }
  for(const includeId of ['unknown-id',gpt.find(q=>q.number===25).id,amc8[0].id]) {
    const empty=Engine.buildPracticeSet(bank,state,{count:2,includeId,date:'2026-12-22'});
    assertBalancedPractice(empty,0);assert.match(empty.summary,/does not match/);
  }
  const anchor=gpt.find(q=>q.number===2);
  const noPartner=bank.filter(q=>!(/^amc10-/.test(q.id)&&q.number<=3&&q.topic===anchor.topic));
  assertBalancedPractice(Engine.buildPracticeSet(noPartner,state,{count:2,topic:anchor.topic,includeId:anchor.id,date:'2026-12-22'}),0);
  const hard=gpt.find(q=>q.number===25);
  const stretchPair=Engine.buildPracticeSet(bank,targetState(),{count:2,tier:'stretch',topic:hard.topic,includeId:hard.id,date:'2026-12-22'});
  assertBalancedPractice(stretchPair,2);assert.equal(stretchPair.questionIds[0],hard.id);
});

test('GPT guesses count as correct points while driving review and preventing mastery', () => {
  const q=gpt.find(q=>q.number===3);
  const guessed=session('gpt-lucky',[q],{[q.id]:q.answer},'2026-12-21');guessed.guesses={[q.id]:true};
  let state=Engine.recordSession(targetState('amc8-1-10'),guessed);
  assert.equal(Engine.scoreSession(bank,guessed).correct,1);
  const next=Engine.buildDailyPlan(bank,state,'2026-12-22');assertBalancedPractice(next,10);
  assert.ok(next.questionIds.includes(q.id));assert.match(next.reasons[q.id],/guessed answer/);
  assert.equal(Engine.summarize(bank,state).topicStats.find(t=>t.topic===q.topic).adaptiveCorrect,0);
  const recalled=session('gpt-recall',[q],{[q.id]:q.answer},'2026-12-22');recalled.guesses={[q.id]:false};
  state=Engine.recordSession(state,recalled);
  assert.equal(Engine.summarize(bank,state).topicStats.find(t=>t.topic===q.topic).adaptiveCorrect,1);
  assert.ok(!Engine.buildDailyPlan(bank,state,'2026-12-24').questionIds.includes(q.id));
  assert.ok(Engine.buildDailyPlan(bank,state,'2026-12-25').questionIds.includes(q.id));
});

test('mixed-source confident practice advances a target while the same guessed answers do not', () => {
  const generated=gpt.filter(q=>q.number<=10).slice(0,6),original=amc10.filter(q=>q.number<=3).slice(0,6);
  for(const guesses of [false,true]) {
    let state=Engine.defaultState();
    for(let n=0;n<2;n++) {
      const items=generated.slice(n*3,n*3+3).concat(original.slice(n*3,n*3+3));
      const record=session('mixed-'+n,items,Object.fromEntries(items.map(q=>[q.id,q.answer])),'2026-12-'+(20+n));
      record.guesses=Object.fromEntries(items.map(q=>[q.id,guesses]));state=Engine.recordSession(state,record);
    }
    assert.equal(Engine.recommendPracticeTarget(bank,state).id,guesses?'amc8-1-10':'amc8-10-15');
    assert.equal(Engine.summarize(bank,state).correct,12);
  }
});

test('GPT mocks inform practice targets without pretending to complete official placement', () => {
  const record=generatedSession('generated-assessment',3,q=>q.number<=10);
  const state=Engine.recordSession(Engine.defaultState(),record);
  const recommendation=Engine.recommendPracticeTarget(bank,state);
  assert.equal(recommendation.id,'amc8-10-15');assert.equal(recommendation.source,'gpt-mock');
  assert.match(recommendation.reason,/GPT-generated practice mock/);
  assert.equal(Engine.summarize(bank,state).placementComplete,false);
  const confident=generatedSession('generated-strong',4,()=>true,'2026-12-22');
  confident.guesses=Object.fromEntries(confident.questionIds.slice(0,3).map(id=>[id,true]));
  const guessed=Engine.recordSession(state,confident);
  assert.equal(Engine.scoreSession(bank,confident).correct,25);
  assert.equal(Engine.recommendPracticeTarget(bank,guessed).id,'amc8-1-10');
});

test('new mock sessions round-trip timers, guesses, notes and labels without changing schema', () => {
  const record=generatedSession('full-gpt',2);
  record.guesses={[record.questionIds[0]]:true};record.questionSeconds={[record.questionIds[0]]:14.125};
  record.timerVersion=2;record.paused=true;record.durationSeconds=35.5;
  let state=Engine.recordSession(Engine.defaultState(),record);
  const active=generatedSession('unfinished-gpt',7);delete active.submittedAt;
  active.currentIndex=3;active.guesses={[active.questionIds[3]]:false};active.timerVersion=2;active.paused=true;active.durationSeconds=101.25;
  state.activeSession=active;state.notes[record.questionIds[0]]='Explain the ratio.';
  state.profile.dailyCount=5;const plan=Engine.buildDailyPlan(bank,state,'2026-12-23');state.dailyPlans[plan.date]=plan;
  const imported=Engine.validateImport(JSON.parse(JSON.stringify({state})),bank);
  assert.equal(imported.ok,true,imported.errors.join(';'));assert.deepEqual(imported.state,state);
  assert.equal(imported.state.schemaVersion,1);assert.equal(imported.state.profile.dailyCount,5);
  assert.equal(imported.state.activeSession.mockNumber,7);assert.equal(plan.count,6);
  for(const patch of [{mockNumber:0},{mockNumber:3},{mockNumber:undefined},{questionIds:record.questionIds.slice(0,24)},{questionIds:record.questionIds.slice().reverse()},{kind:'placement'},{kind:'year'}]) {
    const invalid={...state,sessions:[{...record,...patch}],activeSession:null};
    assert.equal(Engine.validateImport(invalid,bank).ok,false,JSON.stringify(patch));
  }
  const singleton=session('legacy-single',[gpt[0]],{[gpt[0].id]:gpt[0].answer});
  assert.equal(Engine.validateImport(Engine.recordSession(Engine.defaultState(),singleton),bank).ok,true,'existing singleton practice records remain compatible');
});

test('old unstarted AMC10-only plans refresh into mixed plans, while active and completed sets stay frozen', () => {
  const date='2026-12-22',items=amc10.filter(q=>q.number<=3).slice(0,5);
  const old={date,questionIds:items.map(q=>q.id),reasons:{},targetBand:1,count:5,summary:'Existing set',policyVersion:1,policySignature:'targets-v1'};
  const state=Engine.defaultState();state.dailyPlans[date]=old;
  assertBalancedPractice(Engine.buildDailyPlan(bank,state,date),10);
  const active=session('old-half-done',items,{[items[0].id]:items[0].answer},date,'daily');delete active.submittedAt;
  active.date=date;active.guesses={[items[0].id]:true};active.questionSeconds={[items[0].id]:12.5};
  state.activeSession=active;const before=JSON.stringify(state);
  assert.deepEqual(Engine.buildDailyPlan(bank,state,date),old);assert.equal(JSON.stringify(state),before);
  const finished=Engine.recordSession(state,{...active,submittedAt:date+'T16:00:00Z'});
  assert.deepEqual(Engine.buildDailyPlan(bank,finished,date),old);
  assertBalancedPractice(Engine.buildDailyPlan(bank,finished,'2026-12-23'),10);
});


test('the expanded production bank can retain one note per known question', () => {
  const fs=require('node:fs'), vm=require('node:vm'), context={window:{}};
  for(const file of ['data.js','amc10-data.js','gpt-data.js']) vm.runInNewContext(fs.readFileSync(runtimeFile(file),'utf8'),context);
  const complete=JSON.parse(JSON.stringify(context.window.AMC8_BANK.questions.concat(context.window.AMC10_BANK.questions,context.window.GPT_BANK.questions)));
  assert.equal(complete.length,1146);
  assert.equal(Engine.validateBank(complete).ok,true,Engine.validateBank(complete).errors.join(';'));
  for(const target of Engine.PRACTICE_TARGETS) {
    const learner=targetState(target.id);
    assertBalancedPractice(Engine.buildDailyPlan(complete,learner,'2026-12-23'),10);
    for(const topic of Engine.TOPICS) {
      const generated=complete.filter(q=>q.contest==='GPT'&&q.number>=target.amc8Min&&q.number<=target.amc8Max&&q.topic===topic);
      const original=complete.filter(q=>q.contest==='AMC10'&&q.number>=target.amc10Min&&q.number<=Math.min(target.amc10Max,15)&&q.topic===topic);
      const set=Engine.buildPracticeSet(complete,learner,{count:10,topic,date:'2026-12-23'});
      assertBalancedPractice(set,2*Math.min(5,generated.length,original.length));
    }
  }
  const state=Engine.defaultState();state.notes=Object.fromEntries(complete.map(q=>[q.id,'Review this known question.']));
  const result=Engine.validateImport(state,complete);
  assert.equal(result.ok,true,result.errors.join(';'));
  assert.equal(Object.keys(result.state.notes).length,1146);
  assert.deepEqual(result.state.notes,state.notes);
  state.notes['outside-the-bank']='Unknown question';
  assert.equal(Engine.validateImport(state,complete).ok,false);
});

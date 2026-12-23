'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {runtimeFile} = require('./paths.cjs');
const Timing = require(runtimeFile('timing.js'));

function setup(overrides) {
  let monotonic = 0;
  let wall = 100000;
  const tracker = Timing.createTracker({now: () => monotonic, wallNow: () => wall});
  const session = {id: 'study', questionIds: ['q1', 'q2'], questionSeconds: {}, timed: false, ...overrides};
  return {tracker, session,
    advance(ms) { monotonic += ms; wall += ms; },
    monotonic(ms) { monotonic = ms; },
    wall(ms) { wall = ms; },
    freshTracker() { return Timing.createTracker({now: () => monotonic, wallNow: () => wall}); }
  };
}

test('question time preserves short fractional visits and repeated flushes never duplicate elapsed time', () => {
  const {tracker, session, advance} = setup();
  assert.equal(tracker.seconds(session, 'q1'), null, 'never visited is distinct from zero');
  assert.equal(tracker.start(session, 'q1'), true);
  assert.equal(session.questionSeconds.q1, 0, 'actual visit has measured zero');
  advance(125);
  assert.equal(tracker.seconds(session, 'q1'), 0.125);
  assert.equal(session.questionSeconds.q1, 0, 'reading the live display does not mutate progress');
  assert.equal(tracker.flush(), 0.125);
  assert.equal(tracker.flush(), 0.125);
  assert.equal(tracker.start(session, 'q1'), true, 'repeated start is harmless');
  advance(375);
  assert.equal(tracker.stop(), 0.5);
  assert.equal(session.questionSeconds.q1, 0.5);
  assert.equal(tracker.stop(), null);
});

test('switching questions flushes the former visit and returning accumulates time independently', () => {
  const {tracker, session, advance} = setup();
  tracker.start(session, 'q1');
  advance(1250);
  tracker.start(session, 'q2');
  assert.equal(session.questionSeconds.q1, 1.25);
  advance(2750);
  tracker.start(session, 'q1');
  assert.equal(session.questionSeconds.q2, 2.75);
  advance(1000);
  tracker.stop();
  assert.equal(session.questionSeconds.q1, 2.25);
  assert.equal(tracker.isRunning(session, 'q1'), false);
});

test('paused, hidden, and loading intervals are excluded until the UI explicitly resumes', () => {
  const {tracker, session, advance} = setup();
  advance(12000); // Loading: UI has not called start.
  tracker.start(session, 'q1');
  advance(2000);
  tracker.stop(); // Hidden tab or another route.
  advance(600000);
  assert.equal(tracker.seconds(session, 'q1'), 2);
  tracker.start(session, 'q1');
  advance(3000);
  tracker.stop();
  assert.equal(session.questionSeconds.q1, 5);
});

test('a reloaded tracker preserves recorded seconds without crediting the gap while closed', () => {
  const env = setup();
  env.tracker.start(env.session, 'q1');
  env.advance(1500);
  env.tracker.stop();
  const restored = JSON.parse(JSON.stringify(env.session));
  env.advance(86400000);
  const reloaded = env.freshTracker();
  assert.equal(reloaded.seconds(restored, 'q1'), 1.5);
  reloaded.start(restored, 'q1');
  env.advance(500);
  reloaded.stop();
  assert.equal(restored.questionSeconds.q1, 2);
});

test('a long visible visit counts its whole measured duration without a 30-second truncation', () => {
  const {tracker, session, advance} = setup();
  tracker.start(session, 'q1');
  advance(180125);
  assert.equal(tracker.flush(), 180.125);
  advance(875);
  assert.equal(tracker.stop(), 181);
});

test('test timing is capped exactly at the remaining wall-clock deadline', () => {
  const {tracker, session, advance} = setup({timed: true, deadline: 105000});
  tracker.start(session, 'q1');
  advance(2000);
  tracker.flush();
  tracker.start(session, 'q2');
  advance(10000); // Timer callback may run late after the deadline.
  assert.equal(tracker.seconds(session, 'q2'), 3);
  assert.equal(tracker.isRunning(session, 'q2'), false);
  assert.equal(tracker.stop(), 3);
  assert.equal(session.questionSeconds.q1 + session.questionSeconds.q2, 5);
  assert.equal(tracker.start(session, 'q1'), false, 'expired tests cannot restart question timing');
  advance(1000);
  assert.equal(tracker.flush(), null);
});

test('a backwards wall clock cannot inflate a visit and a backwards fallback clock cannot duplicate time', () => {
  const env = setup({timed: true, deadline: 105000});
  env.tracker.start(env.session, 'q1');
  env.advance(2000);
  env.tracker.flush();
  env.wall(0);
  env.monotonic(8000);
  assert.equal(env.tracker.stop(), 5, 'original monotonic deadline still caps the visit');

  const fallback = setup();
  fallback.tracker.start(fallback.session, 'q1');
  fallback.advance(2000);
  fallback.tracker.flush();
  fallback.monotonic(1000);
  fallback.tracker.flush();
  fallback.monotonic(3000);
  assert.equal(fallback.tracker.stop(), 3);
});

test('switching session objects never mixes timing records even when question IDs match', () => {
  const {tracker, session, advance} = setup();
  const next = {...session, id: 'next', questionSeconds: {q1: 7}};
  tracker.start(session, 'q1');
  advance(2000);
  tracker.start(next, 'q1');
  advance(1000);
  tracker.stop();
  assert.equal(session.questionSeconds.q1, 2);
  assert.equal(next.questionSeconds.q1, 8);
  assert.throws(() => tracker.start(next, 'missing'), /current session/);
});

function sessionClock(overrides = {}) {
  let monotonic = 0, wall = 100000;
  const clocks = {now: () => monotonic, wallNow: () => wall};
  const tracker = Timing.createSessionTracker(clocks);
  const session = {id: 'active-study', questionIds: ['q1', 'q2'], questionSeconds: {}, timed: false, timerVersion: 2, paused: false, durationSeconds: 0, ...overrides};
  return {
    tracker, session,
    advance(ms) { monotonic += ms; wall += ms; },
    monotonic(ms) { monotonic = ms; }, wall(ms) { wall = ms; },
    freshTracker() { return Timing.createSessionTracker(clocks); },
    questionTracker() { return Timing.createTracker(clocks); }
  };
}

test('active session time preserves fractions and repeated flushes or starts cannot double count', () => {
  const env = sessionClock();
  assert.equal(env.tracker.seconds(env.session), 0);
  assert.equal(env.tracker.start(env.session), true);
  env.advance(125);
  assert.equal(env.tracker.seconds(env.session), 0.125);
  assert.equal(env.session.durationSeconds, 0, 'displaying the live clock does not change saved progress');
  assert.equal(env.tracker.flush(), 0.125);
  assert.equal(env.tracker.flush(), 0.125);
  assert.equal(env.tracker.start(env.session), true);
  env.advance(375);
  assert.equal(env.tracker.stop(), 0.5);
  assert.equal(env.tracker.stop(), null);
  assert.equal(env.tracker.isRunning(env.session), false);
  assert.equal(env.tracker.remaining(env.session), Infinity, 'untimed practice has no countdown');
});

test('pause and an overnight reload preserve the full remaining active-time allowance', () => {
  const env = sessionClock({timed: true});
  assert.equal(env.tracker.start(env.session), true);
  assert.equal(env.session.deadline, 2500000);
  env.advance(90500);
  env.tracker.stop(); env.session.paused = true;
  const saved = JSON.parse(JSON.stringify(env.session));
  assert.equal(saved.durationSeconds, 90.5);
  assert.equal(saved.deadline, undefined, 'a paused session has no advancing wall deadline');
  env.advance(86400000);
  const restored = env.freshTracker();
  assert.equal(restored.seconds(saved), 90.5);
  assert.equal(restored.remaining(saved), 2309.5);
  assert.equal(restored.start(saved), false, 'only the controller can explicitly resume');
  saved.paused = false;
  assert.equal(restored.start(saved), true);
  assert.equal(saved.deadline, 88900000);
  env.advance(500);
  restored.stop();
  assert.equal(saved.durationSeconds, 91);
  assert.equal(restored.remaining(saved), 2309);
});

test('only active intervals consume the 40-minute test and late callbacks cannot exceed it', () => {
  const env = sessionClock({timed: true, durationSeconds: 2395});
  env.tracker.start(env.session);
  env.advance(2000);
  env.tracker.stop(); env.session.paused = true;
  env.advance(600000);
  assert.equal(env.tracker.remaining(env.session), 3);
  env.session.paused = false;
  env.tracker.start(env.session);
  env.advance(10000);
  assert.equal(env.tracker.seconds(env.session), 2400);
  assert.equal(env.tracker.remaining(env.session), 0);
  assert.equal(env.tracker.isRunning(env.session), false);
  assert.equal(env.tracker.stop(), 2400);
  assert.equal(env.tracker.start(env.session), false);
});

test('question and session trackers share the fresh countdown after a long pause', () => {
  const env = sessionClock({timed: true, durationSeconds: 2395});
  const question = env.questionTracker();
  env.tracker.start(env.session); question.start(env.session, 'q1');
  env.advance(1250);
  question.stop(); env.tracker.stop(); env.session.paused = true;
  env.advance(86400000);
  assert.equal(question.seconds(env.session, 'q1'), 1.25);
  env.session.paused = false;
  env.tracker.start(env.session); question.start(env.session, 'q2');
  env.advance(10000);
  assert.equal(question.stop(), 3.75);
  assert.equal(env.tracker.stop(), 2400);
  assert.equal(env.session.questionSeconds.q1 + env.session.questionSeconds.q2, 5);
});

test('session time ignores wall-clock changes and never recounts a backward monotonic interval', () => {
  const env = sessionClock({timed: true});
  env.tracker.start(env.session);
  env.advance(2000); env.tracker.flush();
  env.wall(900000000);
  assert.equal(env.tracker.remaining(env.session), 2398);
  assert.equal(env.tracker.isRunning(env.session), true);
  env.monotonic(1000); env.tracker.flush();
  env.monotonic(3000);
  assert.equal(env.tracker.stop(), 3);
  env.wall(0); env.tracker.start(env.session);
  env.advance(1000);
  assert.equal(env.tracker.stop(), 4);
});

test('switching sessions keeps their clocks separate and completed results cannot be restarted', () => {
  const env = sessionClock();
  const other = {...env.session, id: 'other-study', durationSeconds: 7};
  env.tracker.start(env.session); env.advance(2000);
  env.tracker.start(other); env.advance(1000); env.tracker.stop();
  assert.equal(env.session.durationSeconds, 2);
  assert.equal(other.durationSeconds, 8);
  other.submittedAt = '2026-12-22T18:00:00.000Z';
  assert.equal(env.tracker.start(other), false);
  env.advance(10000);
  assert.equal(other.durationSeconds, 8);
});

test('legacy active clocks migrate from measured work instead of an already expired wall deadline', () => {
  const legacy = {id: 'old-study', questionIds: ['q1', 'q2'], questionSeconds: {q1: 10.25, q2: 20.5}, durationSeconds: 0,
    timed: true, startedAt: '2020-01-01T00:00:00Z', deadline: 1000, lastTickAt: 999999999};
  assert.equal(Timing.prepareSessionClock(legacy), legacy);
  assert.equal(legacy.timerVersion, 2);
  assert.equal(legacy.paused, true);
  assert.equal(legacy.durationSeconds, 30.75);
  assert.equal(legacy.deadline, undefined);
  assert.equal(legacy.lastTickAt, undefined);
  const clock = Timing.createSessionTracker();
  assert.equal(clock.remaining(legacy), 2369.25);
  assert.equal(clock.start(legacy), false);
  const withDuration = {...legacy, timerVersion: undefined, durationSeconds: 50.5};
  Timing.prepareSessionClock(withDuration);
  assert.equal(withDuration.durationSeconds, 50.5, 'already recorded session time is not discarded');
  const capped = {...legacy, timerVersion: undefined, durationSeconds: 3000};
  Timing.prepareSessionClock(capped);
  assert.equal(capped.durationSeconds, 2400);
});

test('migration does not rewrite completed history or a clock already using active time', () => {
  const completed = {id: 'old-result', submittedAt: '2026-12-22T18:00:00Z', timed: true, durationSeconds: 2500, deadline: 1000};
  const oldCopy = {...completed};
  assert.equal(Timing.prepareSessionClock(completed), completed);
  assert.deepEqual(completed, oldCopy);
  const current = {id: 'active', timerVersion: 2, paused: false, durationSeconds: 2.25, timed: false, questionSeconds: {q1: 50}};
  const currentCopy = {...current};
  Timing.prepareSessionClock(current);
  assert.deepEqual(current, currentCopy, 'only the controller changes the pause flag of a v2 clock');
});

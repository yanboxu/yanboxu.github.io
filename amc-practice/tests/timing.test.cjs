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

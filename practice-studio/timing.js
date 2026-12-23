/* Cumulative active session and question time. The UI starts the trackers
 * only while study is active and pauses them when the learner leaves.
 * Running clocks are deliberately not persisted: reopening a page never
 * credits time spent away. This measures visible study time, not attention.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AMC8Timing = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function defaultNow() {
    return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
  }
  function recordedSeconds(session, id) {
    var values = session && session.questionSeconds;
    if (!values || !Object.prototype.hasOwnProperty.call(values, id)) return null;
    var value = values[id];
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
  }

  var TEST_SECONDS = 40 * 60;
  var MAX_SESSION_SECONDS = 366 * 86400;
  function savedSessionSeconds(session) {
    var value = session && session.durationSeconds;
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
  }
  function sessionLimit(session) { return session && session.timed ? TEST_SECONDS : MAX_SESSION_SECONDS; }
  function prepareSessionClock(session) {
    if (!session || typeof session !== 'object' || Array.isArray(session)) throw new Error('The session timer needs a study session.');
    // Completed results retain their original reported duration. Old active
    // wall-clock deadlines cannot tell us how long a learner was away, so only
    // previously recorded study time is carried into the pausable clock.
    if (session.submittedAt || session.timerVersion === 2) return session;
    var questionTotal = (session.questionIds || []).reduce(function (total, id) {
      return Math.min(MAX_SESSION_SECONDS, total + (recordedSeconds(session, id) || 0));
    }, 0);
    session.durationSeconds = Math.min(sessionLimit(session), Math.max(savedSessionSeconds(session), questionTotal));
    session.timerVersion = 2;
    session.paused = true;
    delete session.deadline;
    delete session.lastTickAt;
    return session;
  }

  function createSessionTracker(options) {
    options = options || {};
    var now = typeof options.now === 'function' ? options.now : defaultNow;
    var wallNow = typeof options.wallNow === 'function' ? options.wallNow : Date.now;
    var active = null;

    function clockValue(clock) {
      var value = clock();
      if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('The session timer needs a finite clock.');
      return value;
    }
    function pendingMilliseconds(at) {
      return active ? Math.max(0, Math.min(at, active.monotonicLimit) - active.lastAt) : 0;
    }
    function seconds(session) {
      var value = savedSessionSeconds(session);
      if (active && active.session === session) value += pendingMilliseconds(clockValue(now)) / 1000;
      return Math.min(sessionLimit(session), value);
    }
    function remaining(session) {
      return session && session.timed ? Math.max(0, TEST_SECONDS - seconds(session)) : Infinity;
    }
    function flush() {
      if (!active) return null;
      var at = clockValue(now);
      var session = active.session;
      session.durationSeconds = Math.min(sessionLimit(session), savedSessionSeconds(session) + pendingMilliseconds(at) / 1000);
      active.lastAt = Math.max(active.lastAt, at);
      return session.durationSeconds;
    }
    function stop() {
      var value = flush();
      if (active) delete active.session.deadline;
      active = null;
      return value;
    }
    function isRunning(session) {
      return !!active && active.session === session && !session.paused && !session.submittedAt && clockValue(now) < active.monotonicLimit;
    }
    function start(session) {
      prepareSessionClock(session);
      if (active && active.session === session) {
        flush();
        if (session.paused || session.submittedAt) { stop(); return false; }
        return isRunning(session);
      }
      stop();
      if (session.paused || session.submittedAt) return false;
      var at = clockValue(now), wallAt = clockValue(wallNow);
      var available = Math.max(0, sessionLimit(session) - savedSessionSeconds(session));
      if (!available) { delete session.deadline; return false; }
      // This derived deadline exists only to cap question visits during this
      // active interval. Session duration itself never depends on wall time.
      if (session.timed) session.deadline = wallAt + available * 1000;
      else delete session.deadline;
      active = { session: session, lastAt: at, monotonicLimit: at + available * 1000 };
      return true;
    }
    return { start: start, stop: stop, flush: flush, seconds: seconds, remaining: remaining, isRunning: isRunning };
  }

  function createTracker(options) {
    options = options || {};
    var now = typeof options.now === 'function' ? options.now : defaultNow;
    var wallNow = typeof options.wallNow === 'function' ? options.wallNow : Date.now;
    var active = null;

    function clockValue(clock) {
      var value = clock();
      if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('The question timer needs a finite clock.');
      return value;
    }
    function pendingMilliseconds(at) {
      if (!active) return 0;
      // A monotonic deadline caps this visit at the test time remaining when
      // it began, including a flush that happens after an expired deadline.
      return Math.max(0, Math.min(at, active.monotonicDeadline) - active.lastAt);
    }
    function seconds(session, id) {
      var value = recordedSeconds(session, id);
      if (active && active.session === session && active.questionId === id) {
        return (value === null ? 0 : value) + pendingMilliseconds(clockValue(now)) / 1000;
      }
      return value;
    }
    function flush() {
      if (!active) return null;
      var at = clockValue(now);
      var value = recordedSeconds(active.session, active.questionId);
      value = (value === null ? 0 : value) + pendingMilliseconds(at) / 1000;
      active.session.questionSeconds[active.questionId] = value;
      // Ignore a backwards clock reading without moving the baseline back;
      // doing otherwise would credit the same interval a second time.
      active.lastAt = Math.max(active.lastAt, at);
      return value;
    }
    function stop() {
      var value = flush();
      active = null;
      return value;
    }
    function start(session, id) {
      if (!session || !Array.isArray(session.questionIds) || session.questionIds.indexOf(id) < 0) {
        throw new Error('The question timer needs a question from the current session.');
      }
      if (active && active.session === session && active.questionId === id) {
        flush();
        return isRunning(session, id);
      }
      stop();
      var at = clockValue(now), wallAt = clockValue(wallNow);
      var deadline = session.timed && typeof session.deadline === 'number' && Number.isFinite(session.deadline) ? session.deadline : Infinity;
      if (deadline <= wallAt) return false;
      if (!session.questionSeconds || typeof session.questionSeconds !== 'object' || Array.isArray(session.questionSeconds)) session.questionSeconds = {};
      if (recordedSeconds(session, id) === null) session.questionSeconds[id] = 0;
      active = { session: session, questionId: id, lastAt: at, wallDeadline: deadline, monotonicDeadline: at + (deadline - wallAt) };
      return true;
    }
    function isRunning(session, id) {
      return !!active && active.session === session && active.questionId === id && clockValue(now) < active.monotonicDeadline && clockValue(wallNow) < active.wallDeadline;
    }
    return { start: start, stop: stop, flush: flush, seconds: seconds, isRunning: isRunning };
  }

  return { createTracker: createTracker, createSessionTracker: createSessionTracker, prepareSessionClock: prepareSessionClock };
});

/* Albert's contest practice engine. No network requests.
 * Real AMC 8 papers and labeled GPT-generated mocks keep their full order.
 * Practice uses equal source quotas; target ranges are coaching heuristics.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AMC8Engine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var TOPICS = ['Arithmetic', 'Algebra', 'Geometry', 'Counting & Probability', 'Logic & Data'];
  var LETTERS = ['A', 'B', 'C', 'D', 'E'];
  var KINDS = ['placement', 'daily', 'year', 'mock', 'practice', 'stretch'];
  var DAY_MS = 86400000;
  var PRACTICE_POLICY_VERSION = 2;
  // These overlapping curriculum ranges are coaching guides, not measured
  // cross-contest difficulty equivalences. Full AMC 8 papers are never filtered.
  var PRACTICE_TARGETS = [
    { id: 'amc8-1-10', label: 'AMC 8 #1–10', amc8Min: 1, amc8Max: 10, amc10Min: 1, amc10Max: 3 },
    { id: 'amc8-10-15', label: 'AMC 8 #10–15', amc8Min: 10, amc8Max: 15, amc10Min: 4, amc10Max: 6 },
    { id: 'amc8-15-20', label: 'AMC 8 #15–20', amc8Min: 15, amc8Max: 20, amc10Min: 7, amc10Max: 10 },
    { id: 'amc8-20-25', label: 'AMC 8 #20–25', amc8Min: 20, amc8Max: 25, amc10Min: 10, amc10Max: 18 }
  ];

  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function own(object, key) { return Object.prototype.hasOwnProperty.call(object || {}, key); }
  function clamp(value, low, high) { return Math.max(low, Math.min(high, value)); }
  function arrayBank(bank) { return Array.isArray(bank) ? bank : ((bank && bank.questions) || []); }
  function hash(value) {
    var result = 2166136261;
    for (var i = 0; i < String(value).length; i++) {
      result ^= String(value).charCodeAt(i);
      result = Math.imul(result, 16777619);
    }
    return result >>> 0;
  }
  function localDay(date) {
    date = date instanceof Date ? date : new Date(date === undefined ? Date.now() : date);
    if (!Number.isFinite(date.getTime())) return null;
    return String(date.getFullYear()) + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
  }
  function dayNumber(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
    var parts = value.split('-').map(Number);
    var number = Date.UTC(parts[0], parts[1] - 1, parts[2]);
    var date = new Date(number);
    if (date.getUTCFullYear() !== parts[0] || date.getUTCMonth() !== parts[1] - 1 || date.getUTCDate() !== parts[2]) return NaN;
    return number / DAY_MS;
  }
  function dayFromNumber(value) { return new Date(value * DAY_MS).toISOString().slice(0, 10); }
  function isGpt(question) { return !!question && (question.contest === 'GPT' || question.sourceType === 'gpt-generated' || question.generated === true || /^amc8-original-\d{2}-\d{2}$/.test(question.id || '')); }
  function isAmc8(question) { return !!question && !isGpt(question) && (question.contest === 'AMC8' || /^amc8-\d{4}-\d{2}$/.test(question.id || '')); }
  function isAmc10(question) { return !!question && !isGpt(question) && (question.contest === 'AMC10' || /^amc10-/.test(question.id || '')); }
  function contestOf(question) { return isGpt(question) ? 'GPT' : isAmc10(question) ? 'AMC10' : (isAmc8(question) ? 'AMC8' : 'Unknown'); }
  function practiceTierOf(question) {
    if (isGpt(question)) return question.number <= 10 ? 'foundation' : question.number <= 15 ? 'bridge' : 'core';
    if (!isAmc10(question)) return null;
    if (['foundation', 'bridge', 'core', 'stretch'].indexOf(question.practiceTier) >= 0) return question.practiceTier;
    return question.number < 8 ? 'foundation' : question.number < 10 ? 'bridge' : (question.number <= 15 ? 'core' : 'stretch');
  }
  function questionLabel(question) {
    if (!question) return 'Unknown question';
    if (isGpt(question)) return 'GPT-generated Mock ' + String(question.mockNumber).padStart(2, '0') + ' #' + question.number;
    if (isAmc10(question)) {
      var exam = String(question.exam || question.year), suffix = exam.replace(/^\d{4}/, '');
      return question.year + ' AMC 10' + suffix + ' #' + question.number;
    }
    return question.year + ' AMC 8 #' + question.number;
  }
  function bandOf(question) { return clamp(Number(question.band) || Math.ceil(question.number / 5), 1, 5); }
  function topicOf(question) { return TOPICS.indexOf(question.topic) >= 0 ? question.topic : 'Logic & Data'; }
  function answerOf(value) { return typeof value === 'string' && LETTERS.indexOf(value.toUpperCase()) >= 0 ? value.toUpperCase() : null; }
  function guessOf(session, id, answered) {
    var guesses = session && session.guesses;
    return answered && own(guesses, id) && typeof guesses[id] === 'boolean' ? guesses[id] : null;
  }
  function secondsOf(session, id) {
    var times = session && session.questionSeconds;
    return own(times, id) && finiteNonnegative(times[id], 366 * 86400) ? times[id] : null;
  }
  function attemptMetrics(rows) {
    var guessed = rows.filter(function (row) { return row.answered && row.guessed === true; });
    var notGuessed = rows.filter(function (row) { return row.answered && row.guessed === false; });
    var timed = rows.filter(function (row) { return row.seconds !== null && Number.isFinite(row.seconds); });
    var totalSeconds = timed.reduce(function (sum, row) { return sum + row.seconds; }, 0);
    return {
      guessedCount: guessed.length, guessedCorrect: guessed.filter(function (row) { return row.correct; }).length,
      notGuessedCount: notGuessed.length, notGuessedCorrect: notGuessed.filter(function (row) { return row.correct; }).length,
      unknownGuessCount: rows.filter(function (row) { return row.answered && row.guessed === null; }).length,
      totalQuestionSeconds: totalSeconds, timedQuestionCount: timed.length,
      averageQuestionSeconds: timed.length ? totalSeconds / timed.length : null
    };
  }
  // Scores count every correct answer. Adaptive decisions require a successful
  // recall rather than a reported guess; older unreported answers retain their
  // original behavior so existing study histories do not change retroactively.
  function successfulRecall(event) { return event.correct && event.guessed !== true; }
  function byId(bank) {
    var map = new Map();
    arrayBank(bank).forEach(function (q) {
      if (!q || typeof q.id !== 'string' || !q.id) throw new Error('The archive has a missing question ID.');
      if (map.has(q.id)) throw new Error('The archive contains a duplicate question ID: ' + q.id + '.');
      map.set(q.id, q);
    });
    return map;
  }
  function defaultState() {
    return {
      schemaVersion: 1,
      profile: { name: 'Albert', contestDate: '2027-01-21', dailyCount: 10, reserveRecent: true, practiceTarget: 'auto' },
      sessions: [], activeSession: null, dailyPlans: {}, notes: {}
    };
  }

  /* Complete papers are the assessment unit: never splice different AMC 8
   * years or insert AMC 10 practice into a full paper. Existing mixed placement
   * sessions remain valid historical records in schema version 1. */
  function buildFullPaper(bank, year) {
    byId(bank);
    year = Number(year);
    var paper = arrayBank(bank).filter(function (q) { return isAmc8(q) && q.year === year; });
    paper.sort(function (a, b) { return a.number - b.number; });
    if (paper.length !== 25 || paper.some(function (q, index) { return q.number !== index + 1 || !answerOf(q.answer); })) {
      throw new Error('A complete AMC 8 paper needs every original position 1–25 from the same year.');
    }
    return paper.map(function (q) { return q.id; });
  }
  function buildMockPaper(bank, mockNumber) {
    byId(bank);
    mockNumber = Number(mockNumber);
    var paper = arrayBank(bank).filter(function (q) { return isGpt(q) && q.mockNumber === mockNumber; }).sort(function (a, b) { return a.number - b.number; });
    if (!Number.isInteger(mockNumber) || mockNumber < 1 || mockNumber > 15 || paper.length !== 25 || paper.some(function (q, index) { return q.number !== index + 1 || !answerOf(q.answer); })) {
      throw new Error('A complete GPT-generated mock needs every position 1–25 from the same mock.');
    }
    return paper.map(function (q) { return q.id; });
  }
  function buildPlacement(bank, options) {
    byId(bank);
    // The former seed argument is accepted so older callers still work.
    options = options && typeof options === 'object' ? options : {};
    if (options.year !== undefined) return buildFullPaper(bank, options.year);
    var years = Array.from(new Set(arrayBank(bank).filter(function (q) { return isAmc8(q) && q.year < 2025; }).map(function (q) { return q.year; }))).sort(function (a, b) { return b - a; });
    for (var i = 0; i < years.length; i++) {
      var paper = arrayBank(bank).filter(function (q) { return isAmc8(q) && q.year === years[i]; });
      if (paper.length === 25 && new Set(paper.map(function (q) { return q.number; })).size === 25 && paper.every(function (q) { return q.number >= 1 && q.number <= 25 && answerOf(q.answer); })) return buildFullPaper(bank, years[i]);
    }
    throw new Error('Placement needs a complete AMC 8 paper with every original position 1–25, before 2025.');
  }

  function scoreSession(bank, session) {
    var questions = byId(bank);
    var ids = Array.from(new Set((session && session.questionIds) || [])).filter(function (id) { return questions.has(id); });
    var answers = (session && session.answers) || {};
    var rows = ids.map(function (id) {
      var q = questions.get(id), answer = answerOf(answers[id]), correctAnswer = answerOf(q.answer);
      return { id: id, answer: answer, correctAnswer: correctAnswer, correct: answer !== null && answer === correctAnswer, answered: answer !== null, unanswered: answer === null, guessed: guessOf(session, id, answer !== null), seconds: secondsOf(session, id), topic: topicOf(q), band: bandOf(q), contest: contestOf(q), practiceTier: practiceTierOf(q) };
    });
    var correct = rows.filter(function (item) { return item.correct; }).length;
    var unanswered = rows.filter(function (item) { return item.unanswered; }).length;
    var topicBreakdown = TOPICS.map(function (topic) {
      var matching = rows.filter(function (row) { return row.topic === topic; });
      var hits = matching.filter(function (row) { return row.correct; }).length;
      var skips = matching.filter(function (row) { return row.unanswered; }).length;
      return Object.assign({ topic: topic, total: matching.length, answered: matching.length - skips, unanswered: skips, correct: hits, accuracy: matching.length ? hits / matching.length : null }, attemptMetrics(matching));
    });
    var contestBreakdown = ['AMC8', 'AMC10', 'GPT'].map(function (contest) {
      var matching = rows.filter(function (row) { return row.contest === contest; });
      var hits = matching.filter(function (row) { return row.correct; }).length;
      return Object.assign({ contest: contest, total: matching.length, correct: hits, accuracy: matching.length ? hits / matching.length : null }, attemptMetrics(matching));
    });
    return Object.assign({ contestBreakdown: contestBreakdown, correct: correct, total: rows.length, answered: rows.length - unanswered, unanswered: unanswered, incorrect: rows.length - unanswered - correct, accuracy: rows.length ? correct / rows.length : 0, percent: rows.length ? 100 * correct / rows.length : 0, topicBreakdown: topicBreakdown, questionResults: rows }, attemptMetrics(rows));
  }

  function histories(bank, state) {
    var map = new Map(), attempts = [], completed = [];
    var questions = byId(bank);
    ((state && state.sessions) || []).forEach(function (session, order) {
      if (!session || !session.submittedAt || !Number.isFinite(Date.parse(session.submittedAt))) return;
      if ((session.questionIds || []).some(function (id) { return questions.has(id); })) completed.push({ session: session, order: order });
    });
    completed.sort(function (a, b) { return Date.parse(a.session.submittedAt) - Date.parse(b.session.submittedAt) || a.order - b.order; });
    completed.forEach(function (record) {
      var session = record.session;
      Array.from(new Set(session.questionIds || [])).forEach(function (id) {
        var q = questions.get(id);
        if (!q) return;
        var answer = answerOf((session.answers || {})[id]);
        var event = { id: id, topic: topicOf(q), band: bandOf(q), contest: contestOf(q), practiceTier: practiceTierOf(q), correct: answer !== null && answer === answerOf(q.answer), answered: answer !== null, guessed: guessOf(session, id, answer !== null), seconds: secondsOf(session, id), date: localDay(session.submittedAt), timestamp: Date.parse(session.submittedAt), sessionId: session.id };
        if (!map.has(id)) map.set(id, []);
        map.get(id).push(event); attempts.push(event);
      });
    });
    return { byQuestion: map, attempts: attempts, sessions: completed.map(function (r) { return r.session; }) };
  }

  function findPracticeTarget(id) {
    return PRACTICE_TARGETS.find(function (target) { return target.id === id; }) || null;
  }
  function questionInPracticeTarget(question, target) {
    target = findPracticeTarget(typeof target === 'string' ? target : target && target.id);
    if (!target || !question || !Number.isInteger(question.number)) return false;
    if (isGpt(question)) return question.number >= target.amc8Min && question.number <= target.amc8Max;
    return isAmc10(question) && question.number >= target.amc10Min && question.number <= target.amc10Max;
  }
  function isCompleteAssessment(session, questionMap) {
    var ids = session && session.questionIds || [], first = questionMap.get(ids[0]);
    var generatedMock = session && session.kind === 'mock' && isGpt(first) && session.mockNumber === first.mockNumber;
    return ids.length === 25 && (isAmc8(first) || generatedMock) && ids.every(function (id, index) {
      var question = questionMap.get(id);
      return question && question.number === index + 1 && (generatedMock ? isGpt(question) && question.mockNumber === first.mockNumber : isAmc8(question) && question.year === first.year);
    });
  }
  function recommendPracticeTarget(bank, state) {
    state = state || defaultState();
    var questionMap = byId(bank), history = histories(bank, state);
    var assessments = history.sessions.filter(function (session) { return isCompleteAssessment(session, questionMap); });
    var assessment = assessments.length ? assessments[assessments.length - 1] : null;
    var index = 0, source = 'default', evidenceAfter = -Infinity;
    var reason = 'Begin with the foundations. Your completed placement test will recommend a starting range.';
    var assessmentId = null;
    if (assessment) {
      var generatedAssessment = isGpt(questionMap.get(assessment.questionIds[0]));
      var assessmentLabel = generatedAssessment ? 'GPT-generated practice mock' : 'full AMC 8 test';
      index = 3; source = generatedAssessment ? 'gpt-mock' : 'placement'; assessmentId = assessment.id;
      evidenceAfter = Date.parse(assessment.submittedAt);
      // Non-overlapping diagnostic blocks avoid counting a boundary question
      // twice even though the child-facing target labels deliberately overlap.
      var blocks = [[1, 10], [11, 15], [16, 20]], failing = null;
      for (var b = 0; b < blocks.length; b++) {
        var start = blocks[b][0], end = blocks[b][1], secure = 0;
        assessment.questionIds.slice(start - 1, end).forEach(function (id) {
          var q = questionMap.get(id), answer = answerOf((assessment.answers || {})[id]);
          if (answer !== null && answer === answerOf(q.answer) && guessOf(assessment, id, true) !== true) secure++;
        });
        if (secure / (end - start + 1) < 0.8) { index = b; failing = { start: start, end: end, secure: secure, total: end - start + 1 }; break; }
      }
      reason = failing ? 'Your latest ' + assessmentLabel + ' had ' + failing.secure + ' of ' + failing.total + ' correct without reported guesses in questions ' + failing.start + '–' + failing.end + '. Build confidence in this range first.' : 'Your latest ' + assessmentLabel + ' had at least 80% correct without reported guesses in each of questions 1–10, 11–15, and 16–20. Work toward the final five.';
    }
    // Automatic progression requires at least ten distinct questions and two
    // completed practice sessions. The latest ten distinct questions must be
    // at least 80% successful recalls. Repeating one familiar question cannot
    // advance a learner. Evidence before the latest assessment is not reused.
    while (index < PRACTICE_TARGETS.length - 1) {
      var target = PRACTICE_TARGETS[index], recent = [];
      history.byQuestion.forEach(function (events, id) {
        if (!questionInPracticeTarget(questionMap.get(id), target)) return;
        var eligible = events.filter(function (event) { return event.timestamp > evidenceAfter; });
        if (eligible.length) recent.push(eligible[eligible.length - 1]);
      });
      recent.sort(function (a, b) { return b.timestamp - a.timestamp || a.id.localeCompare(b.id); });
      var window = recent.slice(0, 20), latest = window.slice(0, 10);
      if (latest.length < 10 || new Set(window.map(function (event) { return event.sessionId; })).size < 2) break;
      var secureCount = latest.filter(successfulRecall).length;
      if (secureCount < 8) break;
      index++; source = 'performance'; evidenceAfter = recent[0].timestamp;
      reason = 'You have practised at least 10 distinct questions across two sessions within ' + target.label + ', using GPT-generated or AMC 10 practice, with ' + secureCount + ' of your latest 10 correct without reported guesses. Try the next range.';
    }
    return Object.assign({}, PRACTICE_TARGETS[index], { reason: reason, source: source, assessmentId: assessmentId });
  }
  function resolvePracticeTarget(bank, state) {
    var recommendation = recommendPracticeTarget(bank, state);
    var selected = state && state.profile && state.profile.practiceTarget;
    var manual = findPracticeTarget(selected);
    return Object.assign({}, manual || recommendation, {
      mode: manual ? 'manual' : 'auto', recommendation: recommendation,
      source: manual ? 'manual' : recommendation.source,
      reason: manual ? 'You chose this range in Settings. New practice will stay within it until you change the setting.' : recommendation.reason
    });
  }
  function practicePolicySignature(profile, target, history) {
    var evidence = history.attempts.map(function (event) { return [event.id, event.timestamp, event.correct, event.guessed]; });
    return ['targets-v' + PRACTICE_POLICY_VERSION, profile.practiceTarget || 'auto', target.id, profile.dailyCount, profile.reserveRecent ? 1 : 0, hash(JSON.stringify(evidence))].join('|');
  }
  function suggestedBand(events) {
    if (!events.length) return 2;
    var recent = events.slice().sort(function (a, b) { return b.timestamp - a.timestamp; }).slice(0, 8);
    var averageBand = recent.reduce(function (sum, e) { return sum + e.band; }, 0) / recent.length;
    var rate = recent.filter(successfulRecall).length / recent.length;
    var adjustment = recent.length >= 3 ? (rate >= 0.75 ? 1 : (rate < 0.45 ? -1 : 0)) : 0;
    return clamp(Math.round(averageBand) + adjustment, 1, 5);
  }
  function summarize(bank, state, today) {
    today = today || localDay();
    var history = histories(bank, state), questionMap = byId(bank);
    var first = [], latest = [];
    history.byQuestion.forEach(function (list) { first.push(list[0]); latest.push(list[list.length - 1]); });
    var correct = history.attempts.filter(function (e) { return e.correct; }).length;
    var firstCorrect = first.filter(function (e) { return e.correct; }).length;
    var latestCorrect = latest.filter(function (e) { return e.correct; }).length;
    var topicStats = TOPICS.map(function (topic) {
      var all = history.attempts.filter(function (e) { return e.topic === topic; });
      var initial = first.filter(function (e) { return e.topic === topic; });
      var current = latest.filter(function (e) { return e.topic === topic; });
      var initialCorrect = initial.filter(function (e) { return e.correct; }).length;
      var currentCorrect = current.filter(function (e) { return e.correct; }).length;
      var adaptiveCorrect = current.filter(successfulRecall).length;
      var adaptiveRate = current.length ? adaptiveCorrect / current.length : null;
      var initialRate = initial.length ? initialCorrect / initial.length : null;
      var currentRate = current.length ? currentCorrect / current.length : null;
      var practice = current.filter(function (event) { return event.contest === 'AMC10' || event.contest === 'GPT'; }).sort(function (a, b) { return b.timestamp - a.timestamp || a.id.localeCompare(b.id); }).slice(0, 8);
      var practiceRate = practice.length ? practice.filter(function (event) { return event.correct; }).length / practice.length : null;
      var core = current.filter(function (event) { return (event.contest === 'AMC10' || event.contest === 'GPT') && event.practiceTier === 'core'; }).sort(function (a, b) { return b.timestamp - a.timestamp || a.id.localeCompare(b.id); }).slice(0, 8);
      var coreRate = core.length ? core.filter(successfulRecall).length / core.length : null;
      var practiceRecallRate = practice.length ? practice.filter(successfulRecall).length / practice.length : null;
      var targetTier = (practice.length >= 3 && practiceRecallRate < 0.45) || (!practice.length && current.length >= 2 && adaptiveRate < 0.45) ? 'bridge' : 'core';
      return Object.assign({
        topic: topic, attempts: all.length, correct: all.filter(function (e) { return e.correct; }).length,
        accuracy: initialRate, firstAttemptAccuracy: initialRate, currentAccuracy: currentRate,
        allAttemptAccuracy: all.length ? all.filter(function (e) { return e.correct; }).length / all.length : null,
        uniqueAttempted: initial.length, uniqueCorrect: currentCorrect, firstAttemptCorrect: initialCorrect, adaptiveCorrect: adaptiveCorrect,
        // Legacy band describes AMC 8 history only; the daily selector uses practiceTier.
        band: suggestedBand(current.filter(function (event) { return event.contest === 'AMC8'; })),
        practiceTier: targetTier, practiceAttempts: practice.length, practiceAccuracy: practiceRate,
        stretchReady: core.length >= 3 && coreRate >= 0.75,
        needsWork: current.length >= 2 && adaptiveRate < 0.65
      }, attemptMetrics(all));
    });
    var dates = new Set(history.attempts.map(function (e) { return e.date; }).filter(Boolean));
    var day = dayNumber(today), streak = 0;
    if (!dates.has(today)) day--;
    while (Number.isFinite(day) && dates.has(dayFromNumber(day))) { streak++; day--; }
    return Object.assign({
      attempts: history.attempts.length, answered: history.attempts.filter(function (e) { return e.answered; }).length,
      correct: correct, accuracy: history.attempts.length ? correct / history.attempts.length : null,
      uniqueAttempted: first.length, uniqueCorrect: latestCorrect,
      firstAttemptCorrect: firstCorrect, firstAttemptAccuracy: first.length ? firstCorrect / first.length : null,
      currentAccuracy: latest.length ? latestCorrect / latest.length : null,
      studyDays: dates.size, streak: streak, topicStats: topicStats,
      recentSessions: history.sessions.slice(-10).reverse().map(function (session) { return Object.assign({}, session, { score: scoreSession(bank, session) }); }),
      sessionCount: history.sessions.length,
      placementComplete: history.sessions.some(function (session) {
        if (session.kind === 'placement') return true; // Preserve earlier mixed placement results.
        var ids = session.questionIds || [], firstQuestion = questionMap.get(ids[0]);
        return ids.length === 25 && isAmc8(firstQuestion) && ids.every(function (id, index) {
          var question = questionMap.get(id);
          return isAmc8(question) && question.year === firstQuestion.year && question.number === index + 1;
        });
      }),
      historyDates: Array.from(dates).sort()
    }, attemptMetrics(history.attempts));
  }

  function balancedPracticeCount(value, fallback) {
    return Math.min(24, 2 * Math.ceil(clamp(Math.floor(Number(value)) || fallback || 10, 1, 25) / 2));
  }
  function sourceCounts(ids, questionMap) {
    var result = { gptCount: 0, amc10Count: 0 };
    ids.forEach(function (id) {
      var q = questionMap.get(id);
      if (isGpt(q)) result.gptCount++;
      else if (isAmc10(q)) result.amc10Count++;
    });
    return result;
  }
  function balancedIds(ids, questionMap) {
    var counts = sourceCounts(ids, questionMap);
    return ids.length > 0 && counts.gptCount === counts.amc10Count && counts.gptCount + counts.amc10Count === ids.length;
  }
  function interleaveSources(ids, questionMap) {
    if (!ids.length) return [];
    var first = contestOf(questionMap.get(ids[0]));
    var gpt = ids.filter(function (id) { return isGpt(questionMap.get(id)); });
    var amc = ids.filter(function (id) { return isAmc10(questionMap.get(id)); });
    var ordered = [];
    for (var i = 0; i < Math.max(gpt.length, amc.length); i++) {
      var pair = first === 'GPT' ? [gpt[i], amc[i]] : [amc[i], gpt[i]];
      pair.forEach(function (id) { if (id !== undefined) ordered.push(id); });
    }
    return ordered;
  }
  function eligibleForTier(question, tier) {
    if (tier === 'stretch') return isGpt(question) ? question.number >= 21 && question.number <= 25 : practiceTierOf(question) === 'stretch';
    if (tier === 'all') return practiceTierOf(question) !== 'stretch';
    return practiceTierOf(question) === tier;
  }

  /* New practice is equally divided between GPT-generated and AMC 10 items.
   * Source quotas, target ranges, and optional topic filters are hard bounds.
   * A started set keeps its questions and timings across this policy change. */
  function buildDailyPlan(bank, state, dateString) {
    state = state || defaultState();
    dateString = dateString || localDay();
    var day = dayNumber(dateString);
    if (!Number.isFinite(day)) throw new Error('A valid local practice date (YYYY-MM-DD) is required.');
    var questionMap = byId(bank), saved = state.dailyPlans && state.dailyPlans[dateString];
    var frozenSession = [state.activeSession].concat(state.sessions || []).find(function (session) {
      return session && !session.endedAt && session.kind === 'daily' && session.date === dateString && Array.isArray(session.questionIds) && session.questionIds.length && session.questionIds.every(function (id) { return questionMap.has(id); });
    });
    var validSaved = saved && Array.isArray(saved.questionIds) && saved.questionIds.length && saved.questionIds.every(function (id) { return questionMap.has(id); }) && new Set(saved.questionIds).size === saved.questionIds.length;
    if (frozenSession) {
      if (validSaved && JSON.stringify(saved.questionIds) === JSON.stringify(frozenSession.questionIds)) return clone(saved);
      return { date: dateString, questionIds: frozenSession.questionIds.slice(), reasons: {}, targetBand: 4, count: frozenSession.questionIds.length, summary: 'This started daily set is preserved. New sets use half GPT-generated and half AMC 10 practice.', newCount: 0, reviewCount: frozenSession.questionIds.length, recentPapersReserved: true, placementRecommended: false };
    }
    var profile = Object.assign({}, defaultState().profile, state.profile || {});
    var target = resolvePracticeTarget(bank, state), history = histories(bank, state);
    // Ending a daily set is ungraded and does not enter mastery history. It
    // still changes the next selection seed so a same-day restart can be fresh.
    var endedDailyCount = (state.sessions || []).filter(function (session) { return session && session.kind === 'daily' && session.date === dateString && session.endedAt && !session.submittedAt; }).length;
    var restartSalt = endedDailyCount ? '|ended-' + endedDailyCount : '';
    var policySignature = practicePolicySignature(profile, target, history) + restartSalt;
    if (validSaved && saved.policyVersion === PRACTICE_POLICY_VERSION && saved.policySignature === policySignature && balancedIds(saved.questionIds, questionMap) && saved.questionIds.every(function (id) { return questionInPracticeTarget(questionMap.get(id), target); })) return clone(saved);
    var requestedCount = balancedPracticeCount(profile.dailyCount);
    var pool = arrayBank(bank).filter(function (q) { return questionInPracticeTarget(q, target) && answerOf(q.answer); });
    var summary = summarize(bank, state, dateString);
    var stats = new Map(summary.topicStats.map(function (stat) { return [stat.topic, stat]; }));
    var seenToday = new Set(history.attempts.filter(function (event) { return event.date === dateString; }).map(function (event) { return event.id; }));
    var available = pool.filter(function (q) { return !seenToday.has(q.id); });
    var regularPool = available.filter(function (q) { return practiceTierOf(q) !== 'stretch'; });
    var readyStretch = available.filter(function (q) { return isAmc10(q) && practiceTierOf(q) === 'stretch' && stats.get(topicOf(q)).stretchReady; });
    var gptAvailable = regularPool.filter(isGpt).length, amcRegular = regularPool.filter(isAmc10).length;
    var stretchLimit = requestedCount >= 8 && readyStretch.length ? 1 : 0;
    var quota = Math.min(requestedCount / 2, gptAvailable, amcRegular + stretchLimit);
    if (quota * 2 < 8) { stretchLimit = 0; quota = Math.min(requestedCount / 2, gptAvailable, amcRegular); }
    var count = quota * 2, stretchUsed = 0;
    var chosen = [], reasons = {}, used = new Set(), topicUse = {}, taken = { GPT: 0, AMC10: 0 };
    function stableTie(q) { return (hash(dateString + restartSalt + '|' + q.id) % 1000) / 1000; }
    function needFor(topic) {
      var stat = stats.get(topic);
      return stat && stat.uniqueAttempted ? 1 - (stat.adaptiveCorrect + 1) / (stat.uniqueAttempted + 2) : 0.56;
    }
    function candidateScore(q) {
      var topic = topicOf(q), stat = stats.get(topic);
      var tierPenalty = practiceTierOf(q) === 'stretch' || practiceTierOf(q) === stat.practiceTier ? 0 : 28;
      return needFor(topic) * 100 - tierPenalty - (topicUse[topic] || 0) * 22 + stableTie(q);
    }
    function canAdd(q) {
      return q && !used.has(q.id) && taken[contestOf(q)] < quota && (practiceTierOf(q) !== 'stretch' || (stretchUsed < stretchLimit && stats.get(topicOf(q)).stretchReady));
    }
    function add(q, reason) {
      if (!canAdd(q)) return false;
      if (practiceTierOf(q) === 'stretch') stretchUsed++;
      taken[contestOf(q)]++; used.add(q.id); chosen.push(q.id); reasons[q.id] = reason;
      topicUse[topicOf(q)] = (topicUse[topicOf(q)] || 0) + 1;
      return true;
    }
    var due = [];
    available.forEach(function (q) {
      var list = history.byQuestion.get(q.id);
      if (!list) return;
      var last = list[list.length - 1], correctRun = 0;
      for (var i = list.length - 1; i >= 0 && successfulRecall(list[i]); i--) correctRun++;
      var interval = successfulRecall(last) ? [3, 7, 14, 30][Math.min(correctRun - 1, 3)] : 1;
      var overdue = day - dayNumber(last.date) - interval;
      if (overdue >= 0) due.push({ question: q, last: last, overdue: overdue });
    });
    due.sort(function (a, b) { return Number(successfulRecall(a.last)) - Number(successfulRecall(b.last)) || b.overdue - a.overdue || candidateScore(b.question) - candidateScore(a.question) || a.question.id.localeCompare(b.question.id); });
    var reviewQuota = Math.min(due.length, Math.max(1, Math.floor(count * 0.3)));
    for (var review = 0; review < due.length && chosen.length < reviewQuota; review++) {
      var item = due[review];
      add(item.question, (item.last.guessed === true ? 'Revisit a guessed answer · ' : successfulRecall(item.last) ? 'Spaced recall · ' : 'Revisit a missed question · ') + topicOf(item.question));
    }
    var stretch = readyStretch.filter(function (q) { return canAdd(q) && !history.byQuestion.has(q.id); });
    var holdStretch = stretch.length && stretchUsed < stretchLimit && taken.AMC10 < quota ? 1 : 0;
    while (chosen.length < count - holdStretch) {
      var unseen = regularPool.filter(function (q) { return canAdd(q) && !history.byQuestion.has(q.id) && (!isAmc10(q) || taken.AMC10 < quota - holdStretch); });
      if (!unseen.length) break;
      unseen.sort(function (a, b) { return candidateScore(b) - candidateScore(a) || a.id.localeCompare(b.id); });
      var selected = unseen[0], stat = stats.get(topicOf(selected));
      add(selected, (stat.needsWork ? 'Focus topic · ' : (!stat.uniqueAttempted ? 'Explore a topic · ' : 'New problem · ')) + topicOf(selected));
    }
    if (holdStretch) {
      stretch.sort(function (a, b) { return candidateScore(b) - candidateScore(a) || a.id.localeCompare(b.id); });
      add(stretch[0], 'Stretch problem · ' + topicOf(stretch[0]));
    }
    // An exhausted regular pool never unlocks extra stretch or another source.
    var dueIds = new Set(due.map(function (item) { return item.question.id; }));
    while (chosen.length < count) {
      var remaining = regularPool.concat(readyStretch).filter(canAdd);
      if (!remaining.length) break;
      remaining.sort(function (a, b) {
        return Number(dueIds.has(b.id)) - Number(dueIds.has(a.id)) || candidateScore(b) - candidateScore(a) || a.id.localeCompare(b.id);
      });
      var next = remaining[0];
      add(next, (history.byQuestion.has(next.id) ? 'Mixed review · ' : practiceTierOf(next) === 'stretch' ? 'Stretch problem · ' : 'New problem · ') + topicOf(next));
    }
    chosen = interleaveSources(chosen, questionMap);
    var newCount = chosen.filter(function (id) { return !history.byQuestion.has(id); }).length, reviewCount = chosen.length - newCount;
    var counts = sourceCounts(chosen, questionMap);
    var description = !chosen.length ? 'A balanced set needs eligible questions from both sources. Questions from one source may have already been practised today, or this range has no matching pair. Review your results, come back tomorrow, or change the target in Settings.' : counts.gptCount + ' GPT-generated + ' + counts.amc10Count + ' AMC 10 questions: ' + newCount + ' new and ' + reviewCount + ' review' + (stretchUsed ? ', including ' + stretchUsed + ' optional AMC 10 stretch question' : '') + ', within ' + target.label + '.' + (chosen.length < requestedCount ? ' The set is shorter to keep an equal mix within this target.' : '');
    return Object.assign({ date: dateString, questionIds: chosen, reasons: reasons, targetBand: PRACTICE_TARGETS.findIndex(function (item) { return item.id === target.id; }) + 1, count: chosen.length, requestedCount: requestedCount, summary: description, newCount: newCount, reviewCount: reviewCount, recentPapersReserved: true, placementRecommended: !summary.placementComplete, practiceTargetId: target.id, practiceTargetMode: target.mode, policyVersion: PRACTICE_POLICY_VERSION, policySignature: policySignature }, counts);
  }

  function buildPracticeSet(bank, state, options) {
    state = state || defaultState(); options = options || {};
    var questionMap = byId(bank);
    var tier = options.tier || 'all';
    if (['all', 'foundation', 'bridge', 'core', 'stretch'].indexOf(tier) < 0) throw new Error('Choose foundation, bridge, core, stretch, or all regular practice.');
    var topic = options.topic;
    if (topic && topic !== 'all' && TOPICS.indexOf(topic) < 0) throw new Error('Choose a valid practice topic.');
    var date = options.date || localDay();
    if (!Number.isFinite(dayNumber(date))) throw new Error('A valid practice date is required.');
    var count = balancedPracticeCount(options.count, tier === 'stretch' ? 4 : 10);
    var target = resolvePracticeTarget(bank, state);
    var history = histories(bank, state), summary = summarize(bank, state, date), stats = new Map(summary.topicStats.map(function (stat) { return [stat.topic, stat]; }));
    var pool = arrayBank(bank).filter(function (q) { return questionInPracticeTarget(q, target) && answerOf(q.answer) && eligibleForTier(q, tier) && (!topic || topic === 'all' || topicOf(q) === topic); });
    var quota = Math.min(count / 2, pool.filter(isGpt).length, pool.filter(isAmc10).length);
    var seenToday = new Set(history.attempts.filter(function (event) { return event.date === date; }).map(function (event) { return event.id; }));
    var selected = [], used = new Set(), topicUse = {}, reasons = {}, taken = { GPT: 0, AMC10: 0 };
    var anchor = options.includeId === undefined ? null : pool.find(function (q) { return q.id === options.includeId; });
    var unavailableAnchor = options.includeId !== undefined && !anchor;
    function rank(q) {
      var events = history.byQuestion.get(q.id), stat = stats.get(topicOf(q)), last = events && events[events.length - 1];
      var exposure = seenToday.has(q.id) ? -200 : (!events ? 100 : (!successfulRecall(last) ? 50 : 0));
      var need = stat.uniqueAttempted ? 1 - (stat.adaptiveCorrect + 1) / (stat.uniqueAttempted + 2) : 0.56;
      return exposure + 50 * need - 20 * (topicUse[topicOf(q)] || 0) + (hash(date + '|' + tier + '|' + q.id) % 1000) / 1000;
    }
    function add(q, chosenAnchor) {
      used.add(q.id); taken[contestOf(q)]++; selected.push(q.id); topicUse[topicOf(q)] = (topicUse[topicOf(q)] || 0) + 1;
      reasons[q.id] = (chosenAnchor ? 'Your chosen question · ' : tier === 'stretch' ? 'Stretch practice · ' : 'Targeted practice · ') + topicOf(q);
    }
    if (unavailableAnchor) quota = 0;
    if (anchor && quota) add(anchor, true);
    while (selected.length < quota * 2) {
      var remaining = pool.filter(function (q) { return !used.has(q.id) && taken[contestOf(q)] < quota; });
      if (!remaining.length) break;
      remaining.sort(function (a, b) { return rank(b) - rank(a) || a.id.localeCompare(b.id); });
      add(remaining[0], false);
    }
    selected = interleaveSources(selected, questionMap);
    var counts = sourceCounts(selected, questionMap);
    var description = unavailableAnchor ? 'That question does not match the current target, topic, or practice level. Change the selection or target in Settings.' : !selected.length ? 'A 50/50 practice set needs a GPT-generated and an AMC 10 question in this selection. No matching pair is available within ' + target.label + '. Choose all topics, another level, or change the target in Settings.' : counts.gptCount + ' GPT-generated + ' + counts.amc10Count + ' AMC 10 ' + (tier === 'stretch' ? 'stretch ' : '') + 'questions within ' + target.label + ', with untried questions prioritized.' + (selected.length < count ? ' The set is shorter to keep the sources evenly balanced.' : '');
    return Object.assign({ date: date, tier: tier, questionIds: selected, reasons: reasons, count: selected.length, requestedCount: count, practiceTargetId: target.id, practiceTargetMode: target.mode, summary: description }, counts);
  }

  function plainObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null); }
  function unsafeKeys(value, depth) {
    if (depth > 15) return true;
    if (!value || typeof value !== 'object') return false;
    return Object.keys(value).some(function (key) { return key === '__proto__' || key === 'prototype' || key === 'constructor' || unsafeKeys(value[key], depth + 1); });
  }
  function finiteNonnegative(value, max) { return Number.isFinite(value) && value >= 0 && value <= max; }
  function validEndTimestamp(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value) && Number.isFinite(dayNumber(value.slice(0, 10))) && Number.isFinite(Date.parse(value));
  }
  function normalizeSession(value, knownQuestions, active) {
    if (!plainObject(value)) throw new Error('Every session must be an object.');
    if (typeof value.id !== 'string' || !/^[A-Za-z0-9_.:-]{1,120}$/.test(value.id)) throw new Error('A session ID is invalid.');
    if (KINDS.indexOf(value.kind) < 0) throw new Error('A session kind is invalid.');
    if (!Array.isArray(value.questionIds) || !value.questionIds.length || value.questionIds.length > 500 || new Set(value.questionIds).size !== value.questionIds.length) throw new Error('Session questions must be a nonempty list without duplicates.');
    value.questionIds.forEach(function (id) {
      if (typeof id !== 'string' || id.length > 120 || (knownQuestions && !knownQuestions.has(id))) throw new Error('A session refers to a question outside this archive.');
    });
    if ((value.kind === 'placement' || value.kind === 'year') && value.questionIds.some(function (id) { return isGpt(knownQuestions ? knownQuestions.get(id) : { id: id }); })) throw new Error('GPT-generated questions must be labeled as mock or practice, not as an official AMC 8 test.');
    if (value.kind === 'mock') {
      if (!Number.isInteger(value.mockNumber) || value.mockNumber < 1 || value.mockNumber > 15 || value.questionIds.length !== 25) throw new Error('A GPT-generated mock session needs a valid mock number and all 25 questions.');
      var prefix = 'amc8-original-' + String(value.mockNumber).padStart(2, '0') + '-';
      if (value.questionIds.some(function (id, index) {
        var q = knownQuestions && knownQuestions.get(id);
        return id !== prefix + String(index + 1).padStart(2, '0') || (q && (!isGpt(q) || q.mockNumber !== value.mockNumber || q.number !== index + 1));
      })) throw new Error('A GPT-generated mock must keep all 25 questions from the same mock in order.');
    }
    if (!plainObject(value.answers || {})) throw new Error('Session answers must be an object.');
    var answers = {}, questionSeconds = {};
    Object.keys(value.answers || {}).forEach(function (id) {
      if (value.questionIds.indexOf(id) < 0) throw new Error('An answer refers to a question outside its session.');
      var answer = value.answers[id];
      if (answer === null || answer === '') return;
      if (!answerOf(answer)) throw new Error('Answers must be A, B, C, D, or E.');
      answers[id] = answerOf(answer);
    });
    if (typeof value.startedAt !== 'string' || !Number.isFinite(Date.parse(value.startedAt))) throw new Error('A session start time is invalid.');
    var submitted = own(value, 'submittedAt'), ended = own(value, 'endedAt');
    if (submitted && ended) throw new Error('A session cannot be both submitted and ended without submission.');
    if (active && (submitted || ended)) throw new Error('An active session cannot have a submission or end time.');
    if (!active && !submitted && !ended) throw new Error('An archived session needs a valid submission or end time.');
    if (submitted && (typeof value.submittedAt !== 'string' || !Number.isFinite(Date.parse(value.submittedAt)))) throw new Error('A completed session needs a valid submission time.');
    if (ended && !validEndTimestamp(value.endedAt)) throw new Error('An ended session needs a valid ISO end time.');
    if ((submitted && Date.parse(value.submittedAt) < Date.parse(value.startedAt)) || (ended && Date.parse(value.endedAt) < Date.parse(value.startedAt))) throw new Error('A submission or end time cannot precede its session start.');
    var flags = value.flags || [];
    if (!Array.isArray(flags) || flags.some(function (id) { return value.questionIds.indexOf(id) < 0; })) throw new Error('A review flag refers to a question outside its session.');
    if (value.durationSeconds !== undefined && !finiteNonnegative(value.durationSeconds, 366 * 86400)) throw new Error('A session duration is invalid.');
    if (value.questionSeconds !== undefined && !plainObject(value.questionSeconds)) throw new Error('Per-question timing is invalid.');
    Object.keys(value.questionSeconds || {}).forEach(function (id) {
      if (value.questionIds.indexOf(id) < 0 || !finiteNonnegative(value.questionSeconds[id], 366 * 86400)) throw new Error('Per-question timing is invalid.');
      questionSeconds[id] = value.questionSeconds[id];
    });
    var guesses;
    if (own(value, 'guesses')) {
      if (!plainObject(value.guesses)) throw new Error('Guessed answers must be an object.');
      guesses = {};
      Object.keys(value.guesses).forEach(function (id) {
        if (value.questionIds.indexOf(id) < 0 || typeof value.guesses[id] !== 'boolean') throw new Error('A guessed answer must be true or false for a question in its session.');
        guesses[id] = value.guesses[id];
      });
    }
    if (value.timed !== undefined && typeof value.timed !== 'boolean') throw new Error('Timed mode must be true or false.');
    var result = {
      id: value.id, kind: value.kind, label: typeof value.label === 'string' ? value.label.slice(0, 160) : value.kind,
      questionIds: value.questionIds.slice(), answers: answers, flags: Array.from(new Set(flags)),
      startedAt: value.startedAt, durationSeconds: value.durationSeconds || 0, questionSeconds: questionSeconds,
      timed: value.timed !== false
    };
    if (guesses !== undefined) result.guesses = guesses;
    if (value.kind === 'mock') result.mockNumber = value.mockNumber;
    if (own(value, 'timerVersion')) {
      if (value.timerVersion !== 2) throw new Error('A session timer version is invalid.');
      result.timerVersion = value.timerVersion;
    }
    if (own(value, 'paused')) {
      if (typeof value.paused !== 'boolean') throw new Error('A session pause state must be true or false.');
      result.paused = value.paused;
    }
    if (result.timerVersion === 2 && result.timed && result.durationSeconds > 2400) throw new Error('A timed session exceeds its 40-minute active time limit.');
    if (own(value, 'practiceTier')) {
      if (['all', 'foundation', 'bridge', 'core', 'stretch'].indexOf(value.practiceTier) < 0) throw new Error('A session practice tier is invalid.');
      result.practiceTier = value.practiceTier;
    }
    if (own(value, 'practiceTargetId')) {
      if (!findPracticeTarget(value.practiceTargetId)) throw new Error('A session practice target is invalid.');
      result.practiceTargetId = value.practiceTargetId;
    }
    if (value.submittedAt) result.submittedAt = value.submittedAt;
    if (ended) result.endedAt = value.endedAt;
    if (value.date !== undefined) {
      if (!Number.isFinite(dayNumber(value.date))) throw new Error('A practice date is invalid.');
      result.date = value.date;
    }
    if (value.year !== undefined) {
      if (!Number.isInteger(value.year) || value.year < 1985 || value.year > 2100) throw new Error('An exam year is invalid.');
      result.year = value.year;
    }
    ['deadline', 'lastTickAt'].forEach(function (key) {
      if (value[key] !== undefined && value[key] !== null) {
        if (!finiteNonnegative(value[key], 8640000000000000)) throw new Error('An active session timestamp is invalid.');
        result[key] = value[key];
      }
    });
    if (value.currentIndex !== undefined) {
      if (!Number.isInteger(value.currentIndex) || value.currentIndex < 0 || value.currentIndex >= value.questionIds.length) throw new Error('The current question index is invalid.');
      result.currentIndex = value.currentIndex;
    }
    return result;
  }
  function recordSession(state, session) {
    if (unsafeKeys(session, 0)) throw new Error('Unexpected unsafe session keys.');
    if (session && own(session, 'endedAt')) throw new Error('Use End session to archive an unfinished session without grading it.');
    var clean = normalizeSession(session, null, false);
    var next = clone(state || defaultState());
    if (!Array.isArray(next.sessions)) next.sessions = [];
    var existing = next.sessions.find(function (item) { return item.id === clean.id; });
    if (existing && existing.endedAt) throw new Error('An ended session cannot be submitted. Start a new session instead.');
    if (!existing) next.sessions.push(clean);
    if (next.activeSession && next.activeSession.id === clean.id) next.activeSession = null;
    return next;
  }
  function sameSessionIdentity(a, b) {
    return a && b && ['id', 'kind', 'startedAt', 'date', 'year', 'mockNumber'].every(function (key) { return a[key] === b[key]; }) && JSON.stringify(a.questionIds) === JSON.stringify(b.questionIds);
  }
  function endSession(state, session, endedAt) {
    if (!plainObject(state) || !Array.isArray(state.sessions) || !plainObject(session) || unsafeKeys(session, 0)) throw new Error('A valid active session is required before ending it.');
    var existing = state.sessions.find(function (item) { return item.id === session.id; });
    if (existing) {
      if (existing.endedAt && sameSessionIdentity(existing, session) && (!state.activeSession || state.activeSession.id !== existing.id)) return clone(state);
      throw new Error('This session has already been archived. Start a new session instead.');
    }
    if (!sameSessionIdentity(state.activeSession, session)) throw new Error('Only the current active session can be ended.');
    var clean = normalizeSession(session, null, true);
    clean.endedAt = endedAt === undefined ? new Date().toISOString() : endedAt;
    clean.paused = true;
    clean = normalizeSession(clean, null, false);
    var next = clone(state);
    next.sessions.push(clean);
    next.activeSession = null;
    if (clean.kind === 'daily' && clean.date && plainObject(next.dailyPlans)) delete next.dailyPlans[clean.date];
    return next;
  }

  /* Imports are rebuilt field by field. No code, HTML, network destinations or
   * question content is imported; only progress against known archive IDs. */
  function validateImport(object, bank) {
    try {
      if (unsafeKeys(object, 0)) throw new Error('This backup contains unexpected or excessively nested keys.');
      var raw = plainObject(object) && plainObject(object.state) ? object.state : object;
      if (!plainObject(raw) || raw.schemaVersion !== 1) throw new Error('This is not a supported AMC 8 progress backup.');
      var result = defaultState(), questions = byId(bank);
      if (!questions.size) throw new Error('Load the question archive before importing progress.');
      if (!plainObject(raw.profile)) throw new Error('The backup profile is missing.');
      if (typeof raw.profile.name !== 'string' || !raw.profile.name.trim() || raw.profile.name.length > 80) throw new Error('The learner name must have 1–80 characters.');
      if (!Number.isFinite(dayNumber(raw.profile.contestDate))) throw new Error('The contest date is invalid.');
      if (!Number.isInteger(raw.profile.dailyCount) || raw.profile.dailyCount < 1 || raw.profile.dailyCount > 25) throw new Error('Daily practice must contain 1–25 questions.');
      if (typeof raw.profile.reserveRecent !== 'boolean') throw new Error('The recent-paper setting is invalid.');
      if (own(raw.profile, 'practiceTarget') && raw.profile.practiceTarget !== 'auto' && !findPracticeTarget(raw.profile.practiceTarget)) throw new Error('Choose Automatic or a valid AMC 8 practice target.');
      result.profile = { name: raw.profile.name.trim(), contestDate: raw.profile.contestDate, dailyCount: raw.profile.dailyCount, reserveRecent: raw.profile.reserveRecent, practiceTarget: raw.profile.practiceTarget || 'auto' };
      if (!Array.isArray(raw.sessions) || raw.sessions.length > 10000) throw new Error('The sessions list is missing or too large.');
      var ids = new Set();
      result.sessions = raw.sessions.map(function (session) {
        var clean = normalizeSession(session, questions, false);
        if (ids.has(clean.id)) throw new Error('The backup has duplicate session IDs.');
        ids.add(clean.id); return clean;
      });
      if (raw.activeSession !== null && raw.activeSession !== undefined) {
        result.activeSession = normalizeSession(raw.activeSession, questions, true);
        if (ids.has(result.activeSession.id)) throw new Error('The active session is already archived.');
      }
      if (!plainObject(raw.dailyPlans || {}) || Object.keys(raw.dailyPlans || {}).length > 2000) throw new Error('The daily plan list is invalid.');
      Object.keys(raw.dailyPlans || {}).forEach(function (date) {
        if (!Number.isFinite(dayNumber(date))) throw new Error('A saved plan date is invalid.');
        var plan = raw.dailyPlans[date];
        if (!plainObject(plan) || !Array.isArray(plan.questionIds) || plan.questionIds.length > 25 || new Set(plan.questionIds).size !== plan.questionIds.length || plan.questionIds.some(function (id) { return !questions.has(id); })) throw new Error('A saved plan contains unknown or duplicated questions.');
        var reasons = {};
        plan.questionIds.forEach(function (id) { if (plan.reasons && typeof plan.reasons[id] === 'string') reasons[id] = plan.reasons[id].slice(0, 200); });
        result.dailyPlans[date] = { date: date, questionIds: plan.questionIds.slice(), reasons: reasons, targetBand: clamp(Number(plan.targetBand) || 2, 1, 5), count: plan.questionIds.length, summary: typeof plan.summary === 'string' ? plan.summary.slice(0, 600) : '' };
        ['newCount', 'reviewCount', 'gptCount', 'amc10Count', 'requestedCount'].forEach(function (key) { if (Number.isInteger(plan[key]) && plan[key] >= 0 && plan[key] <= 25) result.dailyPlans[date][key] = plan[key]; });
        ['recentPapersReserved', 'placementRecommended'].forEach(function (key) { if (typeof plan[key] === 'boolean') result.dailyPlans[date][key] = plan[key]; });
        if (Number.isInteger(plan.policyVersion) && plan.policyVersion >= 1 && plan.policyVersion <= 1000) result.dailyPlans[date].policyVersion = plan.policyVersion;
        if (typeof plan.policySignature === 'string' && /^[A-Za-z0-9|.-]{1,200}$/.test(plan.policySignature)) result.dailyPlans[date].policySignature = plan.policySignature;
        if (findPracticeTarget(plan.practiceTargetId)) result.dailyPlans[date].practiceTargetId = plan.practiceTargetId;
        if (plan.practiceTargetMode === 'auto' || plan.practiceTargetMode === 'manual') result.dailyPlans[date].practiceTargetMode = plan.practiceTargetMode;
      });
      if (!plainObject(raw.notes || {}) || Object.keys(raw.notes || {}).length > Math.max(1000, questions.size)) throw new Error('The notes list is invalid.');
      Object.keys(raw.notes || {}).forEach(function (id) {
        if (!questions.has(id)) throw new Error('A note refers to a question outside this archive.');
        var note = raw.notes[id];
        if (typeof note === 'string' && note.length <= 5000) result.notes[id] = note;
        else if (plainObject(note) && typeof note.text === 'string' && note.text.length <= 5000) {
          result.notes[id] = { text: note.text };
          if (typeof note.mistakeType === 'string') result.notes[id].mistakeType = note.mistakeType.slice(0, 80);
          if (typeof note.updatedAt === 'string' && Number.isFinite(Date.parse(note.updatedAt))) result.notes[id].updatedAt = note.updatedAt;
        } else throw new Error('A saved note is invalid or too long.');
      });
      return { ok: true, state: result, errors: [] };
    } catch (error) {
      return { ok: false, state: null, errors: [error.message || 'The backup could not be validated.'] };
    }
  }

  function validateBank(bank) {
    var errors = [], questions = arrayBank(bank), identifiers = new Set(), positions = new Set();
    questions.forEach(function (q, index) {
      if (!q || typeof q.id !== 'string' || !q.id) { errors.push('Question ' + (index + 1) + ' has no ID.'); return; }
      if (identifiers.has(q.id)) errors.push('Duplicate ID: ' + q.id);
      identifiers.add(q.id);
      if (!Number.isInteger(q.number) || q.number < 1 || q.number > 25 || (!isGpt(q) && !Number.isInteger(q.year))) errors.push('Invalid source year/number: ' + q.id);
      var position = contestOf(q) + '/' + String(isGpt(q) ? q.mockNumber : isAmc10(q) ? (q.exam || q.paperId || q.year) : q.year) + '/' + String(q.number);
      if (positions.has(position)) errors.push('Duplicate source position: ' + position);
      positions.add(position);
      if (!isAmc8(q) && !isAmc10(q) && !isGpt(q)) errors.push('Unknown contest: ' + q.id);
      if (isGpt(q)) {
        if (!Number.isInteger(q.mockNumber) || q.mockNumber < 1 || q.mockNumber > 15 || q.id !== 'amc8-original-' + String(q.mockNumber).padStart(2, '0') + '-' + String(q.number).padStart(2, '0')) errors.push('Invalid GPT-generated mock position: ' + q.id);
        if (q.contest !== 'GPT' || q.generated !== true || q.sourceType !== 'gpt-generated' || q.sourceLabel !== 'GPT-generated') errors.push('Missing GPT-generated source label: ' + q.id);
        if (typeof q.statement !== 'string' || !q.statement.trim() || typeof q.solution !== 'string' || !q.solution.trim() || !Array.isArray(q.choices) || q.choices.length !== 5 || q.choices.some(function (choice) { return typeof choice !== 'string' || !choice.trim(); }) || new Set(q.choices).size !== 5) errors.push('Invalid GPT-generated question content: ' + q.id);
        if (q.practiceTier !== practiceTierOf(q) || q.stretchEligible !== (q.number >= 21)) errors.push('Invalid GPT-generated practice tier: ' + q.id);
      }
      if (isAmc10(q) && (q.number > 18 || ['foundation', 'bridge', 'core', 'stretch'].indexOf(q.practiceTier) < 0)) errors.push('Invalid practice tier or position: ' + q.id);
      if (isAmc10(q)) {
        var expectedTier = q.number < 8 ? 'foundation' : q.number < 10 ? 'bridge' : q.number <= 15 ? 'core' : 'stretch';
        if (q.practiceTier !== expectedTier) errors.push('Practice tier does not match its source position: ' + q.id);
      }
      if (!answerOf(q.answer)) errors.push('Missing answer key: ' + q.id);
      if (TOPICS.indexOf(q.topic) < 0) errors.push('Unknown topic: ' + q.id);
      if (q.band !== undefined && (!Number.isInteger(q.band) || q.band < 1 || q.band > 5)) errors.push('Invalid difficulty band: ' + q.id);
    });
    return { ok: errors.length === 0 && questions.length > 0, errors: errors, count: questions.length, uniqueIds: identifiers.size };
  }

  return {
    version: '4.1.0', TOPICS: TOPICS.slice(), defaultState: defaultState,
    PRACTICE_TARGETS: clone(PRACTICE_TARGETS), recommendPracticeTarget: recommendPracticeTarget,
    resolvePracticeTarget: resolvePracticeTarget, questionInPracticeTarget: questionInPracticeTarget,
    buildPlacement: buildPlacement, buildFullPaper: buildFullPaper, buildMockPaper: buildMockPaper, buildDailyPlan: buildDailyPlan, buildPracticeSet: buildPracticeSet,
    isAmc8: isAmc8, isAmc10: isAmc10, isGpt: isGpt, practiceTierOf: practiceTierOf, questionLabel: questionLabel, balancedPracticeCount: balancedPracticeCount,
    scoreSession: scoreSession, summarize: summarize, recordSession: recordSession, endSession: endSession,
    validateImport: validateImport, validateBank: validateBank, localDay: localDay
  };
});

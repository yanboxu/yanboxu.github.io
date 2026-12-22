const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {runtimeFile} = require('./paths.cjs');
const Engine = require(runtimeFile('engine.js'));
const context = {window: {}};
for (const file of ['data.js', 'amc10-data.js']) {
  vm.runInNewContext(fs.readFileSync(runtimeFile(file), 'utf8'), context);
}
const amc8 = JSON.parse(JSON.stringify(context.window.AMC8_BANK));
const amc10 = JSON.parse(JSON.stringify(context.window.AMC10_BANK));
const combined = amc8.questions.concat(amc10.questions);

test('AMC 10 answers retain the independently checked key snapshots and disclose their coverage', () => {
  const audit = JSON.parse(fs.readFileSync(path.join(__dirname, '../amc10-answer-audit.json'), 'utf8'));
  const byId = new Map(amc10.questions.map(q => [q.id, q]));
  const checked = new Set();
  for (const check of audit.checks) {
    assert.equal(check.verified, true);
    assert.match(check.answers, /^[ABCDE]{25}$/);
    for (const id of check.selectedQuestionIds) {
      const q = byId.get(id);
      assert.ok(q, id);
      assert.equal(q.exam, check.exam);
      assert.equal(q.answer, check.answers[q.number - 1], id);
      checked.add(id);
    }
  }
  assert.equal(checked.size, audit.selectedAnswersCrossChecked);
  assert.equal(amc10.questions.length - checked.size, audit.selectedAnswersSourceOnly);
  assert.equal(audit.questionsSelected, amc10.questions.length);
});

test('practice metadata has unique contest/form IDs and the advertised bridge/core/stretch ranges', () => {
  assert.ok(amc10.questions.length >= 150);
  assert.equal(amc10.meta.questionCount, amc10.questions.length);
  assert.ok(Engine.validateBank(combined).ok);
  assert.equal(new Set(combined.map(q => q.id)).size, combined.length);
  for (const tier of ['bridge', 'core', 'stretch']) assert.ok(amc10.questions.some(q => q.practiceTier === tier));
  for (const q of amc10.questions) {
    assert.equal(q.contest, 'AMC10');
    assert.match(q.exam, /^20\d\d[AB]$/);
    assert.equal(q.paperId, 'amc10-' + q.exam);
    assert.equal(q.id, q.paperId + '-' + String(q.number).padStart(2, '0'));
    assert.equal(q.practiceTier, q.number < 10 ? 'bridge' : q.number <= 15 ? 'core' : 'stretch');
    assert.ok(q.number >= 8 && q.number <= 18);
    assert.equal(q.band, {bridge: 3, core: 4, stretch: 5}[q.practiceTier]);
    assert.match(q.solutionUrl, /\/problem\/\d+$/);
    assert.ok(!Object.hasOwn(q, 'question') && !Object.hasOwn(q, 'questionHtml') && !Object.hasOwn(q, 'solutions'));
  }
});

test('every AMC 10 view points into its own exact verified source paper', () => {
  const papers = new Map(amc10.meta.papers.map(p => [p.paperId || p.id, p]));
  assert.equal(papers.size, amc10.meta.papers.length);
  for (const q of amc10.questions) {
    const paper = papers.get(q.paperId);
    assert.ok(paper, q.id);
    assert.equal(q.pdfUrl, paper.pdfUrl);
    assert.match(paper.sha256, /^[a-f0-9]{64}$/);
    assert.ok(paper.bytes > 0 && paper.pages > 0);
    assert.ok(q.pdfParts.length > 0);
    for (const part of q.pdfParts) {
      assert.ok(part.page >= 1 && part.page <= paper.pages);
      assert.ok(part.rect[0] >= 0 && part.rect[1] >= 0);
      assert.ok(part.rect[2] > part.rect[0] && part.rect[3] > part.rect[1]);
      assert.ok(part.rect[2] <= part.pageWidth && part.rect[3] <= part.pageHeight);
    }
  }
});

test('the delivered combined bank keeps full AMC 8 tests and all new practice separate', () => {
  for (const year of amc8.meta.years) {
    const ids = Engine.buildFullPaper(combined, year);
    assert.deepEqual(ids, amc8.questions.filter(q => q.year === year).map(q => q.id));
  }
  const state = Engine.defaultState();
  const plan = Engine.buildDailyPlan(combined, state, '2026-12-22');
  assert.equal(plan.questionIds.length, 10);
  assert.ok(plan.questionIds.every(id => id.startsWith('amc10-')));
  assert.ok(plan.questionIds.every(id => amc10.questions.find(q => q.id === id).practiceTier !== 'stretch'));
  for (const tier of ['bridge', 'core', 'stretch']) {
    const set = Engine.buildPracticeSet(combined, state, {tier, count: 5, date: '2026-12-22'});
    assert.equal(set.questionIds.length, 5);
    assert.ok(set.questionIds.every(id => amc10.questions.find(q => q.id === id)?.practiceTier === tier));
    const answers = Object.fromEntries(set.questionIds.map(id => [id, amc10.questions.find(q => q.id === id).answer]));
    assert.equal(Engine.scoreSession(combined, {...set, answers}).correct, 5);
  }
});

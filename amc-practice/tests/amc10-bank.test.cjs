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
    assert.deepEqual(check.selectedQuestionIds, Array.from({length: 18}, (_, i) => 'amc10-' + check.exam + '-' + String(i + 1).padStart(2, '0')));
    for (const id of check.selectedQuestionIds) {
      const q = byId.get(id);
      assert.ok(q, id);
      assert.equal(q.exam, check.exam);
      assert.equal(q.answer, check.answers[q.number - 1], id);
      checked.add(id);
    }
  }
  assert.equal(checked.size, 216);
  assert.equal(checked.size, audit.selectedAnswersCrossChecked);
  assert.equal(amc10.questions.length - checked.size, audit.selectedAnswersSourceOnly);
  assert.equal(audit.questionsSelected, amc10.questions.length);
});

test('practice metadata includes every #1–18 question across all 22 papers with unique IDs and accurate tiers', () => {
  assert.equal(amc10.questions.length, 396);
  assert.equal(amc10.meta.exams.length, 22);
  assert.deepEqual(amc10.meta.questionRange, [1, 18]);
  for (const exam of amc10.meta.exams) {
    assert.deepEqual(amc10.questions.filter(q => q.exam === exam).map(q => q.number), Array.from({length: 18}, (_, i) => i + 1), exam);
  }
  assert.equal(amc10.meta.questionCount, amc10.questions.length);
  assert.ok(Engine.validateBank(combined).ok);
  assert.equal(new Set(combined.map(q => q.id)).size, combined.length);
  assert.deepEqual(amc10.meta.practiceCounts, {foundation: 154, bridge: 44, core: 132, stretch: 66});
  for (const tier of ['foundation', 'bridge', 'core', 'stretch']) assert.ok(amc10.questions.some(q => q.practiceTier === tier));
  for (const q of amc10.questions) {
    assert.equal(q.contest, 'AMC10');
    assert.match(q.exam, /^20\d\d[AB]$/);
    assert.equal(q.paperId, 'amc10-' + q.exam);
    assert.equal(q.id, q.paperId + '-' + String(q.number).padStart(2, '0'));
    assert.equal(q.practiceTier, q.number <= 7 ? 'foundation' : q.number < 10 ? 'bridge' : q.number <= 15 ? 'core' : 'stretch');
    assert.ok(q.number >= 1 && q.number <= 18);
    assert.equal(q.band, q.number <= 3 ? 1 : q.number <= 7 ? 2 : q.number <= 9 ? 3 : q.number <= 15 ? 4 : 5);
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

test('the delivered combined bank keeps every complete AMC 8 paper unchanged', () => {
  for (const year of amc8.meta.years) {
    const ids = Engine.buildFullPaper(combined, year);
    assert.deepEqual(ids, amc8.questions.filter(q => q.year === year).map(q => q.id));
  }
  assert.equal(amc8.questions.length, 375);
  assert.ok(amc10.questions.every(q => q.id.startsWith('amc10-')));
  assert.equal(combined.length, 771);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {runtimeFile} = require('./paths.cjs');
const Engine = require(runtimeFile('engine.js'));
const context = {window: {}};
vm.runInNewContext(fs.readFileSync(runtimeFile('data.js'), 'utf8'), context);
const data = JSON.parse(JSON.stringify(context.window.AMC8_BANK));
const bank = data.questions;
const audit = JSON.parse(fs.readFileSync(path.join(__dirname, '../answer-key-audit.json'), 'utf8'));

test('the real archive has exactly 15 complete contests and 375 canonical IDs', () => {
  assert.equal(bank.length, 375);
  assert.equal(new Set(bank.map(q => q.id)).size, 375);
  assert.equal(data.meta.years.length, 15);
  assert.ok(!data.meta.years.includes(2021));
  for (const year of data.meta.years) {
    const rows = bank.filter(q => q.year === year);
    assert.deepEqual(rows.map(q => q.number), Array.from({length:25}, (_, i) => i + 1));
    for (const q of rows) {
      assert.equal(q.id, `amc8-${year}-${String(q.number).padStart(2, '0')}`);
      assert.ok('ABCDE'.includes(q.answer));
      assert.equal(q.band, Math.ceil(q.number / 5));
    }
  }
});

test('every answer matches the independent audited source in printed question order', () => {
  let count = 0;
  for (const year of audit.years) {
    const key = bank.filter(q => q.year === year.year).map(q => q.answer).join('');
    assert.equal(key, year.independentAnswerKey, String(year.year));
    count += key.length;
  }
  assert.equal(count, 375);
});

test('each real question has a valid source-paper region and a matching paper record', () => {
  for (const q of bank) {
    const paper = data.meta.papers.find(p => p.year === q.year);
    assert.ok(paper);
    assert.match(paper.sha256, /^[a-f0-9]{64}$/);
    assert.equal(q.pdfUrl, paper.pdfUrl);
    assert.ok(q.pdfParts.length >= 1);
    for (const p of q.pdfParts) {
      assert.ok(p.page >= 1 && p.page <= paper.pages);
      assert.ok(p.rect[0] >= 0 && p.rect[1] >= 0);
      assert.ok(p.rect[2] > p.rect[0] && p.rect[3] > p.rect[1]);
      assert.ok(p.rect[2] <= p.pageWidth && p.rect[3] <= p.pageHeight);
    }
    assert.ok(!Object.hasOwn(q, 'question') && !Object.hasOwn(q, 'questionHtml') && !Object.hasOwn(q, 'solutions'));
  }
});

test('the delivered placement is the original complete 2024 paper with its correct key', () => {
  const ids = Engine.buildPlacement(bank);
  assert.equal(ids.length, 25);
  assert.equal(new Set(ids).size, 25);
  const rows = ids.map(id => bank.find(q => q.id === id));
  assert.deepEqual(rows.map(q => q.number), Array.from({length:25}, (_, i) => i + 1));
  assert.ok(rows.every(q => q.year === 2024));
  assert.deepEqual(ids, bank.filter(q => q.year === 2024).map(q => q.id));
  const result = Engine.scoreSession(bank, {questionIds: ids, answers: Object.fromEntries(rows.map(q => [q.id, q.answer]))});
  assert.equal(result.correct, 25);
  assert.equal(result.unanswered, 0);
});

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {runtimeFile} = require('./paths.cjs');

const context = {};
context.window = context;
context.globalThis = context;
vm.runInNewContext(fs.readFileSync(runtimeFile('gpt-data.js'), 'utf8'), context);
const bank = JSON.parse(JSON.stringify(context.GPT_BANK));
const source = JSON.parse(fs.readFileSync(path.join(__dirname, '../tools/gpt-source-bank.json'), 'utf8'));
const renderer = require(runtimeFile('gpt-questions.js'));
const byId = new Map(bank.questions.map(q => [q.id, q]));

test('all 375 authored statements, choices, answers, solutions, and SVG geometry survive the web conversion', () => {
  assert.equal(bank.questions.length, 375);
  assert.equal(byId.size, 375);
  assert.equal(source.questions.length, 375);
  for (const original of source.questions) {
    const q = byId.get(original.id);
    assert.ok(q, original.id);
    assert.equal(q.statement, original.statement, q.id);
    assert.deepEqual(q.choices, original.choices, q.id);
    assert.equal(q.answer, original.answer_letter, q.id);
    assert.equal(q.answerIndex, original.answer_index, q.id);
    assert.equal(q.answer, 'ABCDE'[q.answerIndex], q.id);
    assert.equal(q.answerValue, original.answer_value, q.id);
    assert.equal(q.solution, original.solution, q.id);
    assert.equal(q.pitfall, original.pitfall_explanation, q.id);
    assert.equal(q.coachPrompt, original.coach_prompt, q.id);
    const expectedSvg = original.diagram_svg && original.diagram_svg.replace(/(<\/?)ns\d+:/g, '$1').replace(/xmlns:ns\d+=/g, 'xmlns=');
    assert.equal(q.diagramSvg, expectedSvg, q.id);
    assert.equal(q.diagramAlt, original.diagram_alt, q.id);
  }
});

test('GPT provenance is explicit and no generated item impersonates a real contest PDF', () => {
  assert.equal(bank.meta.sourceLabel, 'GPT-generated');
  assert.equal(bank.meta.questionCount, 375);
  assert.equal(bank.meta.diagramCount, 107);
  const topics = new Set(['Arithmetic', 'Algebra', 'Geometry', 'Counting & Probability', 'Logic & Data']);
  for (const q of bank.questions) {
    assert.equal(q.contest, 'GPT');
    assert.equal(q.generated, true);
    assert.equal(q.sourceType, 'gpt-generated');
    assert.equal(q.sourceLabel, 'GPT-generated');
    assert.ok(topics.has(q.topic), q.id);
    assert.ok(q.band >= 1 && q.band <= 5);
    assert.equal(q.band, Math.ceil(q.number / 5));
    assert.equal(q.patternReference, 'amc8-' + q.patternYear + '-' + String(q.number).padStart(2, '0'));
    assert.equal(q.stretchEligible, q.number >= 21);
    for (const key of ['pdfUrl', 'sourceUrl', 'solutionUrl', 'pdfParts', 'year']) assert.equal(Object.hasOwn(q, key), false, q.id + ' ' + key);
  }
});

test('each of the 15 full mock definitions retains exactly positions 1–25 and the complete answer order', () => {
  assert.equal(bank.meta.mockCount, 15);
  assert.equal(bank.meta.mocks.length, 15);
  for (const mock of bank.meta.mocks) {
    assert.equal(mock.count, 25);
    assert.equal(mock.minutes, 40);
    assert.match(mock.label, /^GPT-generated Mock \d{2}$/);
    const questions = bank.questions.filter(q => q.mockNumber === mock.mockNumber);
    assert.deepEqual(questions.map(q => q.number), Array.from({length: 25}, (_, i) => i + 1));
    assert.deepEqual(mock.questionIds, questions.map(q => q.id));
    assert.equal(new Set(mock.questionIds).size, 25);
    assert.ok(questions.every(q => q.patternYear === mock.patternYear));
  }
});

test('all authored math expressions have precompiled native MathML with no parse-error fallback', () => {
  const expressions = new Set();
  for (const q of source.questions) {
    for (const text of [q.statement, ...q.choices, q.solution, q.pitfall_explanation, q.coach_prompt]) {
      for (const match of text.matchAll(/\$([^$]+)\$/g)) expressions.add(match[1]);
    }
  }
  assert.equal(bank.meta.uniqueMathExpressions, expressions.size);
  assert.equal(expressions.size, 1571);
  for (const q of bank.questions) {
    const fields = [[q.statement,q.statementHtml],[q.solution,q.solutionHtml],[q.pitfall,q.pitfallHtml],[q.coachPrompt,q.coachPromptHtml], ...q.choices.map((text,i) => [text,q.choicesHtml[i]])];
    for (const [plain, rendered] of fields) {
      assert.equal((rendered.match(/<math\b/g) || []).length, (plain.match(/\$([^$]+)\$/g) || []).length, q.id);
      assert.doesNotMatch(rendered, /katex-error|<script\b|<iframe\b|javascript:/i, q.id);
      if (rendered.includes('<math')) assert.match(rendered, /xmlns="http:\/\/www\.w3\.org\/1998\/Math\/MathML"/);
    }
  }
});

test('normal question rendering labels GPT content and keeps answers and teaching notes out of the question view', () => {
  for (const q of bank.questions) {
    const html = renderer.questionHtml(q);
    assert.match(html, /GPT-generated · AMC 8-style practice/);
    assert.ok(html.includes(q.statementHtml), q.id);
    assert.equal((html.match(/class="gpt-choice-label"/g) || []).length, 5, q.id);
    for (const choice of q.choicesHtml) assert.ok(html.includes(choice), q.id);
    assert.doesNotMatch(html, /gpt-solution|gpt-worked-solution|gpt-pitfall|gpt-coach|data-answer|answer-index/);
    assert.equal(html.includes(q.solutionHtml), false, q.id);
    if (q.diagramSvg) {
      assert.match(html, /role="img" aria-label=/);
      assert.match(html, /<svg aria-hidden="true" focusable="false"/);
    }
  }
});

test('worked solutions are exposed only by the separate solution renderer', () => {
  for (const q of bank.questions) {
    const html = renderer.solutionHtml(q);
    assert.match(html, /GPT-generated worked solution/);
    assert.ok(html.includes(q.solutionHtml), q.id);
    assert.ok(html.includes(q.pitfallHtml), q.id);
    assert.ok(html.includes(q.coachPromptHtml), q.id);
  }
});

test('synchronous rendering reports readiness and supports choice-free views without touching storage or network', () => {
  const q = bank.questions.find(item => item.diagramSvg);
  const container = {innerHTML: ''};
  assert.deepEqual(renderer.render(q, container), {ok:true,source:'gpt-generated',questionId:q.id});
  assert.ok(container.innerHTML.includes(q.statementHtml));
  assert.doesNotMatch(renderer.questionHtml(q, {includeChoices:false}), /class="gpt-choices"/);
  assert.equal(renderer.choiceHtml(q, 2), q.choicesHtml[2]);
  assert.throws(() => renderer.choiceHtml(q, 5), /Invalid answer choice/);
  assert.throws(() => renderer.render({contest:'AMC8'}, container), /data is incomplete/);
  renderer.renderSolution(q, container);
  assert.ok(container.innerHTML.includes(q.solutionHtml));
  const runtime = fs.readFileSync(runtimeFile('gpt-questions.js'), 'utf8');
  assert.doesNotMatch(runtime, /\bfetch\s*\(|XMLHttpRequest|localStorage|sessionStorage|sendBeacon|WebSocket/);
});

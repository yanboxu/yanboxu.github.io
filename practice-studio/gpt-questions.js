/* Synchronous display of static GPT-generated content. No network or storage. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.GPTQuestions = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';
  var LETTERS = ['A', 'B', 'C', 'D', 'E'];
  function escape(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c];
    });
  }
  function assertQuestion(q) {
    if (!q || q.contest !== 'GPT' || q.sourceType !== 'gpt-generated' || q.generated !== true ||
        !/^amc8-original-\d{2}-\d{2}$/.test(q.id || '') || !Array.isArray(q.choices) || q.choices.length !== 5 ||
        !Array.isArray(q.choicesHtml) || q.choicesHtml.length !== 5 || typeof q.statementHtml !== 'string') {
      throw new Error('The GPT-generated question data is incomplete. Reload the complete study files.');
    }
  }
  // HTML fields are produced from the bundled authored source by the strict
  // build-time compiler. No user input or imported progress becomes HTML.
  function choiceHtml(q, index) {
    assertQuestion(q);
    if (!Number.isInteger(index) || index < 0 || index > 4) throw new Error('Invalid answer choice');
    return q.choicesHtml[index];
  }
  function questionHtml(q, options) {
    assertQuestion(q);
    var html = '<section class="gpt-question" data-gpt-question-id="' + escape(q.id) + '">' +
      '<p class="gpt-source-label">GPT-generated · AMC 8-style practice</p>' +
      '<div class="gpt-statement">' + q.statementHtml + '</div>';
    if (q.diagramSvg) {
      html += '<figure class="gpt-diagram" role="img" aria-label="' + escape(q.diagramAlt || 'Diagram for this question') + '">' +
        q.diagramSvg.replace('<svg ', '<svg aria-hidden="true" focusable="false" ') + '</figure>';
    }
    if (!options || options.includeChoices !== false) {
      html += '<ol class="gpt-choices" aria-label="Answer choices">' + q.choicesHtml.map(function (choice, index) {
        return '<li><span class="gpt-choice-label">(' + LETTERS[index] + ')</span><span>' + choice + '</span></li>';
      }).join('') + '</ol>';
    }
    return html + '</section>';
  }
  function solutionHtml(q) {
    assertQuestion(q);
    if (typeof q.solutionHtml !== 'string' || typeof q.pitfallHtml !== 'string' || typeof q.coachPromptHtml !== 'string') {
      throw new Error('The GPT-generated worked solution is incomplete.');
    }
    return '<section class="gpt-solution" data-gpt-solution-id="' + escape(q.id) + '">' +
      '<p class="gpt-source-label">GPT-generated worked solution</p>' +
      '<div class="gpt-worked-solution">' + q.solutionHtml + '</div>' +
      '<p class="gpt-pitfall"><strong>Watch for:</strong> ' + q.pitfallHtml + '</p>' +
      '<p class="gpt-coach"><strong>Think it through:</strong> ' + q.coachPromptHtml + '</p></section>';
  }
  function render(q, element, options) {
    if (!element || typeof element.innerHTML !== 'string') throw new Error('A question display container is required.');
    element.innerHTML = questionHtml(q, options);
    return {ok: true, source: 'gpt-generated', questionId: q.id};
  }
  function renderSolution(q, element) {
    if (!element || typeof element.innerHTML !== 'string') throw new Error('A solution display container is required.');
    element.innerHTML = solutionHtml(q);
    return {ok: true, source: 'gpt-generated', questionId: q.id};
  }
  return {questionHtml: questionHtml, solutionHtml: solutionHtml, choiceHtml: choiceHtml,
          render: render, renderSolution: renderSolution};
});

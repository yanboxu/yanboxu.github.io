# Rebuilding the GPT-generated practice bank

`gpt-source-bank.json` is the editable source snapshot for all 375 newly authored
questions. It contains educational content only. It is the same edition as the
15-test pack delivered on December 23, 2026.

In a development checkout, the browser loads `dist/gpt-data.js` and
`dist/gpt-questions.js`. In a published flat studio folder, the same files live
beside `engine.js` at the folder root. The former holds
the explicitly labeled question bank, 15 full mock definitions, original SVG
figures, plain source text, and precompiled native MathML. The renderer displays
questions synchronously and exposes worked solutions separately; it performs
no network requests and reads or writes no learner data.

## Rebuild

Use Python 3 and Node.js. Run these commands from the development project root,
or from the published `practice-studio/` or `amc-practice/` folder that contains
`engine.js`, `tools/`, and `tests/`. Install the normal KaTeX package there:

```sh
npm install --no-save katex@0.16.47
python3 tools/build_gpt_bank.py
node --test tests/gpt-bank.test.cjs
```

The builder automatically writes to `dist/gpt-data.js` when it finds
`dist/engine.js`. When `engine.js` is at the project root, it writes to the
root-level `gpt-data.js` instead. The test path helper uses the same two layouts.
If neither layout exists yet, the builder defaults to a new `dist/` directory.

No package installation is needed to open the finished website. KaTeX is used
only by the build step. It emits native MathML with strict parsing and untrusted
TeX features disabled. Static prose is HTML-escaped, and SVG markup passes an
element/attribute allowlist before inclusion. There are no CDN scripts, remote
font downloads, or per-formula image assets.

An existing development installation can be selected with
`--katex-module /absolute/path/to/katex.mjs`; ordinary local `katex` is the default.
`--source` and `--output` can select different source/output paths.

KaTeX is an MIT-licensed build dependency. Its implementation is not copied into
the runtime bundle. See its [license](https://github.com/KaTeX/KaTeX/blob/main/LICENSE)
and [MathML output documentation](https://katex.org/docs/options.html).

## Source fields and identities

Keep the stable `amc8-original-MM-NN` IDs. Every source item has five ordered
choices, `answer_index` (zero-based), and the matching `answer_letter`. Changing
choice order requires changing the answer index and letter together. The build
preserves these fields exactly and checks all 15 sets contain positions 1–25.
The build checks structure and rendering; it does not solve an edited problem.
After changing mathematical content, independently check the answer and worked
reasoning before publishing. The original test pack contains the exact-answer
verification project for this edition.

The browser records provenance as `contest: "GPT"`, `sourceType:
"gpt-generated"`, `generated: true`, and visible label `GPT-generated`. Historical
question IDs are only editorial pattern references. They do not make the new
questions official AMC questions.

The build maps nine detailed subject categories into the studio's five existing
practice categories. Original topic/type/technique/pitfall annotations remain
available in the compiled bank. GPT questions 1–10 use the foundation tier,
11–15 the bridge tier, and 16–25 the core tier. Questions 21–25 are also eligible
for explicit stretch practice. The engine applies the learner's current target
range and balances the two practice sources; the content builder does not make
recommendations or alter saved progress.

The renderer's public functions are `questionHtml(q, options)`,
`solutionHtml(q)`, `choiceHtml(q, index)`, `render(q, element, options)`, and
`renderSolution(q, element)`. `questionHtml` includes labeled choices by default;
pass `{includeChoices: false}` to omit them. All rendering is synchronous.
`questionHtml` never inserts the answer, solution, pitfall, or coaching prompt.

The question bank's `meta.mocks` contains each mock's number, explicit GPT label,
25 IDs in order, 40-minute limit, and historical pattern year. These are original,
unofficial practice tests with editorial difficulty matching, not student-calibrated
score equivalents.

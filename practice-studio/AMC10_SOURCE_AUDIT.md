# AMC 10 practice bank: source and selection audit

Verified on **December 22, 2026**.

## Included practice

The bank contains **all 396 problems numbered 1–18** from **22 AMC 10A/B papers,
2015–2025**. For 2021, these are the **spring** A/B contests; the fall papers
are not included. The original AMC 8 metadata file is unchanged.

| Practice tier | Original AMC 10 positions | Selected questions |
| --- | --- | ---: |
| Foundation | 1–7 | 154 |
| Bridge | 8–9 | 44 |
| Core practice | 10–15 | 132 |
| Stretch practice | 16–18 | 66 |

These are editorial training tiers, not official MAA ratings or a statistically
calibrated equivalence to AMC 8 positions. Metadata bands are 1 for #1–3, 2
for #4–7, 3 for #8–9, 4 for #10–15, and 5 for #16–18. A student's familiarity
with the topic can matter more than the original question number.

The five study categories contain 63 Arithmetic, 109 Algebra, 99 Geometry,
88 Counting & Probability, and 37 Logic & Data questions. Categories are
assigned from the source's concept tags and are not official MAA categories.

## Source and display

The source is the [LIVE by Po-Shen Loh AMC 10 archive](https://live.poshenloh.com/past-contests/amc10).
The individual contest pages explicitly state that the MAA problems are used
with permission, for example [2024 AMC 10A](https://live.poshenloh.com/past-contests/amc10/2024A).
Problems remain © Mathematical Association of America. The source publisher's
permission is not a blanket license for this project to redistribute its books.

`dist/amc10-data.js` contains reference metadata, factual answer letters, study
tags, and coordinates in the published printable PDFs. It does not contain
the problem statements, diagrams, PDF bytes, or worked solutions. The reader
loads the source PDFs directly, as for the existing AMC 8 archive. Each record
links to its original exam, answer key, and individual worked-solution page.

All 22 PDF files were downloaded temporarily for maintenance. Their byte
lengths, page counts, and SHA-256 digests are recorded in the bank. Downloads
and source text are outside the repository and are not published with the app.

## Full range and prerequisite coverage

Every printed question #1–18 is included for every listed paper. The bank has
no prerequisite or topic exclusions. The expansion adds 182 records: 154
questions #1–7 plus 28 previously omitted questions in #8–18. All 214 existing
question records retain their original IDs, answer letters, source links, tags,
notes, and PDF coordinates; all 22 source-paper metadata records are unchanged.

Some questions involve mathematics beyond a younger learner's current study,
including polynomial roots, more advanced geometry, or infinite processes.
The app's target ranges and placement recommendations guide question selection;
the inclusion of a question does not claim an exact AMC 8 difficulty equivalent.
Original source concept tags remain available on each record. Existing notes
on elementary solution routes remain for previously reviewed questions:

- 2025 AMC 10A #15 uses the Pythagorean theorem, similarity, and two linear equations.
- 2024 AMC 10B #10 uses similarity and area subtraction; shoelace is unnecessary.
- 2024 AMC 10B #11 uses similar triangles and area subtraction; vectors are unnecessary.
- 2020 AMC 10A #18 is a parity count; determinant terminology is unnecessary.
- 2017 AMC 10B #11 is a percentage table and ratio; a Bayes theorem formula is unnecessary.

The AMC 10 IDs are disjoint from the AMC 8 archive. Historical competitions can
reuse mathematical ideas; no claim is made that every AMC 10 problem is
thematically independent of all AMC 8 problems. New daily practice never draws
actual AMC 8 IDs, and complete AMC 8 assessment papers remain unchanged.

## Answer and crop checks

For every paper, the PDF's question labels were independently parsed in order
1–25. Source array order, not the unrelated `amc8ProblemNumber` metadata field,
determines the question's printed position. The source's answer key supplies
the A–E answer letter.

For every one of the 396 questions, automated checks confirm that its source-PDF
regions are inside the page, contain all five answer-choice labels, and do not
contain a neighboring printed question label. Source PDF coordinates include
text, mathematical notation, and diagram vectors. The browser verifies a PDF's
digest before using these coordinates.

Fourteen representative rendered crops were visually inspected: 2025A #13/#15,
2025B #13, 2024A #16, 2024B #11, 2023A #18, 2022B #16, 2021A #13,
2020A #12, 2019A #8, 2018A #13, 2017B #15, 2016A #18, and 2015B #8.
Their statements, figures where present, and all answer choices are intact.
The last example crosses two PDF pages and was checked as a complete two-part
question. Some source pages contain extra whitespace beneath the choices.
For this expansion, the newly added 2025A #1, #9, and #18 crops were also
visually inspected; their statements, mathematical notation, and all answer
choices are intact.

**Independent full-key comparison covers 2020–2025 A/B:** all 300 answer
letters across those 12 complete papers agree with the separately published
Areteem answer keys. The exact verified letters, URLs, and selected-item
coverage are recorded in `amc10-answer-audit.json`. Example:
[2025 AMC 10A independent key](https://areteem.org/blog/2025-amc-10a-amc-12a-answer-key-released/).
The same previously verified full-paper keys now independently check **216 of
the 396 included answers**; the remaining **180 answers** use the source key.

The 2015–2019 A/B answers are source-key checked, without an independent
full-key comparison in this update. Do not describe every bank answer as
independently verified. A guessed Areteem 2019A URL redirected to a 2020 page;
that page was rejected as evidence for 2019 and did not change any answer.

## Maintenance

Run `python3 tools/build_amc10_bank.py` to regenerate this bank and the CSV
index. PyMuPDF is required only for maintenance. An optional `--cache-dir`
must point outside the repository. The builder validates the PDF regions and
rejects a source answer key that differs from an independently checked snapshot.

The original AMC 8 `dist/data.js` and its builder are separate. Regenerating
AMC 10 practice does not alter an AMC 8 paper, its original order, or its answers.

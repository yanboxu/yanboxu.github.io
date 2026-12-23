# AMC 8 source and answer-key audit

Audit date: December 21, 2026.

## Scope and result

The indexed collection contains the 15 most recent completed AMC 8 contests: 2011–2020 and 2022–2026. There was no 2021 AMC 8. Each contest contains 25 questions, for 375 total. The problem and answer metadata come from [LIVE by Po-Shen Loh](https://live.poshenloh.com/past-contests/amc8), whose archive states that it displays MAA problems with permission.

All 375 answer letters were compared against an additional source. Every letter matched. For 2011–2024, the additional source was an original MAA solutions document hosted by another archive. For 2025 and 2026, the additional sources were separately published answer keys. This is a transcription and cross-source agreement check; it is not a new mathematical proof of every answer.

## Why this application is a source-document reader

The local application distributes its own interface, practice logic, source references, question metadata, answer letters, and document coordinates. It does not redistribute the exam booklets or LIVE’s written solutions and hints as an embedded text database. The browser loads the source PDFs from the authorized archive, or a parent supplies a downloaded source PDF for local reading. Each question retains its original contest year and problem number. The original copyright and source credits should remain visible.

This choice follows the evidence available in the source documents, which does not establish a single unrestricted electronic-redistribution grant across all years:

- The [2014 original MAA question booklet, mirrored by UCLA](https://circles.math.ucla.edu/circles/lib/data/Handout-3935-3577.pdf), permits noncommercial educational copies of individual problems, including electronic/webpage copies, after the contest period if copyright credit is retained.
- The [2015 original MAA question booklet, mirrored by Kansas State](https://www.math.ksu.edu/outreach/mathcircle/arxiv/2016-2017/hw5_lev2_f16.pdf), limits its stated educational copying grant to paper copies.
- Original solutions pamphlets from 2015–2017 encourage teachers to share with students but also contain restrictive dissemination wording. These notices should not be presented as a blanket license to republish a digital database.
- The [2023 official solutions hosted directly by MAA](https://maa.org/wp-content/uploads/2024/08/2023_AMC8_Solutions_.pdf) encourage educational sharing with year/problem credit and require written permission for revenue-generating reproduction. That statement is attached to the 2023 competition and should not be silently generalized to every earlier edition.

The app does not claim that MAA or LIVE endorses Albert’s study site. Rights in the original problems remain with MAA; rights in any separate written explanations remain with their authors. External solution links are provided so those explanations can be read at their source.

## Independent answer-key checks

| Contest | Additional source | Method and result |
|---|---|---|
| 2011 | [Original MAA solutions](https://f.hubspotusercontent30.net/hubfs/981338/Math%20Competition%20Problems_PDFS/2011%20AMC8%20Solutions.pdf) | Numbered answer labels; 25/25 match |
| 2012 | [Original MAA solutions](https://drive.google.com/file/d/1bL9kZScniDws4pcEcylI5dOxpTkRDP_m/view) | Numbered answer labels; 25/25 match |
| 2013 | [Original MAA solutions](https://www.stemivy.com/2013%20AMC8%20solutions.pdf) | Aligned by printed question number; 25/25 match |
| 2014 | [Original MAA solutions](https://www.profved.com/wp-content/uploads/AMC8/2014-AMC8-Solutions.pdf) | Numbered answer labels; 25/25 match |
| 2015 | [Original MAA solutions](https://drive.google.com/file/d/1Crwlhfh6qZW1lM6HI5CxBvIkIshEEFS3/view) | OCR of answer labels in original scan; 25/25 match |
| 2016 | [Original MAA solutions](https://drive.google.com/file/d/1Q6IkXTOuud4n0KFbbStQ3u3EGN2xmZ0A/view) | Numbered answer labels; 25/25 match |
| 2017 | [Original MAA solutions](https://drive.google.com/file/d/1z_TOxCD0QnK7yupH53cSCkRvPu_5bkNv/view) | Numbered answer labels; 25/25 match |
| 2018 | [Original MAA solutions](https://drive.google.com/file/d/1RcfdsJkYkLvanhwRU9GWkLBt-2OlMOA0/view) | OCR of answer labels in original scan; 25/25 match |
| 2019 | [Original MAA solutions](https://drive.google.com/file/d/1LNwtmi2U96Fqq23aquyLcXk96BpgcqF4/view) | Numbered answer labels; 25/25 match |
| 2020 | [Original MAA solutions](https://drive.google.com/file/d/1pgLVYoFDn26DYpNrqfrtGWrh0JIpNOgE/view) | OCR of answer labels in original scan; 25/25 match |
| 2022 | [Original MAA solutions](https://drive.google.com/file/d/1h0XYnHhGAtM4i3JxvGUgozPrlhZiYZQb/view) | Numbered answer labels; 25/25 match |
| 2023 | [Original MAA solutions](https://drive.google.com/file/d/1HcFCV58BIcNGyqxt3UlbHDj9bCYjusL-/view) | Numbered answer labels; 25/25 match |
| 2024 | [Original MAA solutions](https://drive.google.com/file/d/1qi8W5ZI1wZwJgHEQsJsdxfC4Z0IdQf8W/view) | OCR of answer labels in original scan; 25/25 match |
| 2025 | [Areteem answer key](https://areteem.org/blog/2025-amc-8-answer-key-released/) | Published answer table; 25/25 match |
| 2026 | [Xue PDF answer key](https://drive.google.com/file/d/1m-p5vyBKthR-cfAAaXAfmciEZKXZmtDH/view) | Visual transcription of final-page key; 25/25 match |

The accompanying `answer-key-audit.json` contains the 25-letter keys, exact comparison sources, and results. The letters are ordered by original question number 1–25. The 2013 source is arranged as a printed booklet: raw text extraction can put questions 23–25 before earlier questions. The audit aligned answers by their printed numbers before comparison, avoiding a false discrepancy.

## Metadata extraction and authenticity

LIVE’s yearly archive page exposes structured data in its `__NEXT_DATA__` script, under `props.pageProps.baseQuestions`. The audit observed 25 records for the sampled years, with answer letters, concepts, and estimated difficulty. The canonical contest question number is the record’s position in this array, numbered 1–25, cross-checked against the displayed PDF. **Do not use the `amc8ProblemNumber` field as a canonical identifier:** the builder found repeated values that would collapse 375 entries into only 263 distinct IDs. All answer-key comparisons in this audit used array order and are unaffected by that issue. The site builder validates the completed metadata bank for all years.

The deliverable should retain only factual/reference fields required for indexing and practice, including:

- A stable identifier such as `amc8-2024-17` or an equivalent documented identifier.
- Original contest year and question number.
- Correct answer letter A–E, with the original option order retained.
- Source question, answer-key, and worked-solution URLs.
- PDF page and viewport coordinates used to display the corresponding original question.
- Topic tags and difficulty bands used by the app’s scheduling logic.

The placement test must select existing indexed question IDs. It must not generate replacement questions, alter numerical values, replace diagrams, or shuffle the A–E option order without remapping the answer key. PDF rendering preserves the actual source question instead of reconstructing it from a model’s memory.

The practice scheduler may adapt which real questions it selects. Such adaptation does not change the original question itself. Topic tags, question-order difficulty bands, and any third-party difficulty estimates are study-planning aids; they are not official MAA psychometric scales.

## Verification boundaries

This audit verifies source provenance and cross-source answer-letter agreement. The website implementation still needs its own checks for PDF loading, page/crop alignment, answer hiding before submission, scoring, timer persistence, progress backup, and daily selection. Source-document layouts can change, so the mapping should be regenerated or a previously verified document imported if source PDFs are replaced.

The official MAA [competition page](https://maa.org/student-programs/amc/) lists the next AMC 8 window as January 21–27, 2027. Albert’s exact assigned date depends on his administering school or competition site; the local app should allow the parent to set it.

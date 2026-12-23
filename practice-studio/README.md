# Albert's AMC 8 Studio

A study website for Albert's one-month AMC 8 preparation, usable locally or
on GitHub Pages. Study progress is saved locally, with optional private GitHub
synchronization between study devices.

## Open or edit the hosted website

Open [Albert's AMC 8 Studio](https://yanboxu.github.io/practice-studio/).
The hosted website needs only a browser; Python is used for the optional
local launcher.

The hosted runtime, regression tests, and editable GPT-bank source are in the
public [practice-studio/ folder](https://github.com/yanboxu/yanboxu.github.io/tree/master/practice-studio)
of `yanboxu/yanboxu.github.io`, on `master`, alongside the existing academic
homepage. Development checkouts use the `dist/` layout; published files use
the flat folder layout. Both layouts support the included tests and GPT bank
builder.

The older private `yanboxu/practice-studio` project has its own checks. It does
not automatically mirror changes to or from the public website. Publish by
committing the reviewed studio files to the public repository's `master` branch.

See [GITHUB_PAGES.md](GITHUB_PAGES.md) for the editing and publishing steps,
direct links to editable files, and transferring existing progress. See
[SYNC_SETUP.md](SYNC_SETUP.md) to connect each browser to the private progress
repository; hosting alone does not connect a browser.

## Start on Windows

1. Extract the entire ZIP into one folder.
2. Double-click **Start_Windows.bat**.
3. The website opens at **http://127.0.0.1:8768**. Keep the small launcher window open while studying.

The launcher uses Python 3, with no extra packages. If Python is not installed,
install it from https://www.python.org/downloads/ and then run the launcher again.

## Start on macOS or Linux

With Python 3 installed, open a terminal in this folder and run:

```bash
python3 start.py
```

On a Mac you can also run `bash Start_Mac.command`. To stop the local server,
press Ctrl+C in its terminal. Do not open `dist/index.html` directly: modern
browser PDF modules need the local web server.

## Start with a complete AMC 8 placement paper

Open **Placement test**. Albert receives the complete 2024 AMC 8 paper, a 40-minute
timer, five answer choices, navigation, and flags for questions to revisit.
The papers load before the timer starts. Answers and worked-solution links
stay hidden until Albert submits or ends the session. The 40-minute limit counts active study time.
Going Home, pressing Pause, hiding the tab, or leaving the page pauses all
clocks. Reloading restores the saved session in a paused state; choose Resume
to continue. The test submits when its 40-minute active-time budget is used.

The placement keeps all 25 original questions from one year in their printed
order. Other AMC 8 years are available as complete papers too. The result is a
practice score, not an official competition result or percentile. The 2025 and
2026 papers are suggested for later full-length mocks. Older mixed placement
results remain in saved history; they are not rewritten by this update.

## GPT-generated mock tests and equal-mix practice

Open **GPT mock tests** for 15 complete, newly written AMC 8-style tests.
Each has 25 questions, a 40-minute active-time limit, and explicit
**GPT-generated** labels. Questions, diagrams, answers, worked solutions,
common pitfalls, and coaching prompts are included. Cards show how many
questions have already appeared in the learner's saved practice history.
These are unofficial practice assessments; their difficulty is not
statistically calibrated against official AMC 8 scores.

The same 375 generated questions are available individually. Every new daily,
topic, or stretch set is **half GPT-generated and half AMC 10**. A 10-question
set contains five from each source. Practice sizes are even (2–24); older odd
preferences remain stored, while new sets round up within the limit. If a
chosen topic and target have fewer eligible pairs, the app offers a shorter
balanced set or explains that no pair is available. It never substitutes
outside the selected topic or target. An individual **Practice pair** action
keeps the chosen question first and adds one matching opposite-source item.

Real AMC 8 questions remain complete historical test sets. The existing real
2024 placement is unchanged. A completed generated mock can inform later
practice targets as a clearly labeled practice assessment. Correct guesses
still earn a point, but remain review items and do not establish mastery.
Already started sessions keep their saved questions, answers, and timings.

Generated formulas are compiled into native MathML and original diagrams are
inline SVG, so these questions need no source-PDF download or runtime math
service. See `tools/GPT_BANK_BUILD.md` for editing and rebuilding the bank.

## What is included

- **375 question records and answer letters** from the 15 most recent completed
  contests: 2011–2020 and 2022–2026.
- A separate **396-question AMC 10 practice bank** containing every question
  #1–18 from the existing 22 A/B papers in 2015–2025 (the 2021 papers are the
  spring A/B forms). Every original question number and answer is retained.
  See `AMC10_SOURCE_AUDIT.md` for coverage and source checks.
- **375 GPT-generated problems**, available as 15 full mock tests and as
  individual mixed-practice questions, with 107 original SVG diagrams.
- A source reference, original year and question number, study category,
  position band, and original PDF location for every record.
- A reader that displays the actual source PDF question, including its
  diagram, mathematical notation, and answer choices.
- Timed placement, full-year tests, topic-filtered practice, daily adaptive
  practice, saved reviews, and progress tracking.
- Automatic target recommendations based on assessment and practice results,
  plus four manual AMC 8 target ranges in Settings.
- A **Guessed: No / Yes** button and a separate cumulative timer on every
  question, with guess status and time retained in results and progress backups.
- JSON export/import for progress backups and moving progress between browsers.
- An optional local paper cache for offline use after the first download.

AMC 8 questions are used as complete assessment papers. New daily, regular,
and stretch practice selections use equal numbers of GPT-generated and AMC 10
questions. The historical banks retain their authentic source questions and
answer choices; every newly written item is explicitly labeled GPT-generated.

## How the daily practice adapts

Daily practice chooses equal numbers of GPT-generated and AMC 10 questions
within the current target range. It
gives more attention to weaker topics, schedules missed or guessed questions
for review the next day, and includes new material. Successful recalls without
a guess use longer review intervals: 3, 7, 14, then 30 days.

In **Settings → Practice target**, choose **Automatic** or one of these ranges:

| AMC 8 target | GPT-generated positions | Eligible AMC 10 questions | AMC 10 bank count |
| --- | --- | --- | --- |
| #1–10 | #1–10 | #1–3 | 66 |
| #10–15 | #10–15 | #4–6 | 66 |
| #15–20 | #15–20 | #7–10 | 88 |
| #20–25 | #20–25 | #10–18: regular #10–15, stretch #16–18 | 198 |

These are approximate coaching ranges, not official or statistically calibrated
difficulty equivalences. AMC 10 #10 overlaps the last two ranges. A manual
choice stays fixed and filters new daily practice, regular practice, stretch,
and the practice browser. It does not restrict complete AMC 8 assessment papers.

Automatic mode uses the latest completed full AMC 8 assessment or labeled
GPT-generated full mock. It checks
questions #1–10, #11–15, and #16–20 in order, starting at the first block with
fewer than 80% correct answers that were not reported as guessed. Passing all
three starts the highest target. Later advancement requires at least 10
distinct GPT-generated or AMC 10 questions in the current range after that
assessment, at least
8 of the latest 10 correct without guesses, and practice across at least two
sessions among the latest 20 distinct results. Earlier mixed placement results
remain in history but do not set the new full-paper placement target.

Only the highest target includes stretch questions. For daily sets of at least
eight questions, at most one stretch question is included. A new stretch
question in a topic requires at least three distinct recent core questions
with at least 75% correct without guesses (using up to the latest eight).
Missed stretch questions can be reviewed with the same daily cap. Explicit
stretch practice remains available voluntarily within the highest target.
Correct answers marked as guessed keep their score, but do not establish
mastery, count toward advancement, or demonstrate stretch readiness.

A started daily set stays fixed; the next day's set uses the latest completed
results. Existing active sessions survive an update, including an older AMC 8
daily set. Inactive legacy daily plans are replaced with balanced mixed selections.
The progress page distinguishes real AMC 8 paper results, GPT-generated full
mocks, and mixed practice; it also separates first attempts from later review.

## Guessed answers and question timing

Each active question has a **Guessed: No / Yes** toggle. New sessions start
with No; Albert can mark a guess before or after choosing A–E and can change
the mark before submission. The question navigator identifies marked guesses
separately from review flags. A correct guess still earns the usual point.
Unanswered questions are not counted as guessed answers.

**Time on this question** counts time while that source question has loaded
and the session page is visible. Moving to another question stops its timer;
returning continues its saved total. Leaving the session, hiding the tab,
loading a source question, or opening the submission confirmation pauses both
the question timer and the session clock. **Pause** hides the question and
freezes all clocks, including the 40-minute countdown. Going Home, hiding the
tab, or reloading also leaves the session paused until **Resume** is chosen.
Time while the page is closed is never added to an unfinished session.

This is visible question time, not a measure of attention: leaving a running
question visible while taking a break can still add time. It does not measure
work done on paper while another page is open. Use Pause before taking a break.
Timings are descriptive; they do not currently change the recommendation level.

After submitting or ending a session, review shows guess status and time beside every question,
and a Guessed filter makes those answers easy to revisit. Progress and session
history summarize guessed answers and average recorded question time. These
details are included in the usual export/import backup. Earlier results with
no guess report or timing are shown as not recorded; existing recorded times,
answers, and scores are preserved.

An unfinished session from an older version is restored paused. Its saved
elapsed duration or accumulated question time is retained, and an old absolute
deadline is replaced by the remaining active-time budget. Completed historical
session durations are not recalculated. Existing profiles do not need to enter
their name or retake placement to receive these improvements.

The default target date is **January 21, 2027**, the first day of the announced
January 21–27 competition window. Set Albert's actual scheduled date in
**Settings**. You can also change his name, daily question count, and whether
the newest two papers stay reserved until the final week, along with the
automatic or manual practice target.

## End a session and choose another

Use **Pause** when Albert plans to resume the same attempt. Use **End session**
when he wants to stop this attempt and choose a different test or practice set.
The End session button is available during study, on the paused session screen,
and beside the paused session on Home. Choosing a new activity while one is
open also offers a confirmation to end the current attempt first.

Ending stops all timers and saves the answers entered so far, guessed-answer
marks, review flags, and active time as an **ended, unsubmitted session**. The
partial work stays in history and in exported backups. Saved-work review makes
the correct answers and worked solutions available after the session ends.
It receives no score,
placement credit, or recommendation credit and is excluded from completed-session
statistics. Choose a new session afterward; use Pause instead if the current
attempt should remain resumable.

Ending a daily set does not mark today's practice complete. A replacement daily
set still uses an equal number of GPT-generated and AMC 10 problems within the
selected target. Completed results and other saved sessions are retained.
If the parent has enabled Albert's private progress connection, ended sessions
are included in that same optional snapshot sync. They are never published with
the website code.

## Papers, internet access, and offline use

The app package includes the complete index and answer keys. It does **not**
redistribute third-party question text, diagrams, or solution books. The reader
loads the published printable papers directly from LIVE by Po-Shen Loh,
whose archive states that it uses the MAA problems with permission:
https://live.poshenloh.com/past-contests/amc8

An internet connection is needed the first time a source paper is loaded.
Successfully loaded papers are cached in this browser. In **Settings**, use
the download/cache button to make the indexed AMC 8 and AMC 10 papers available for subsequent
offline study. Alternatively, import the exact linked printable PDFs that
you have downloaded. The reader verifies each source file before using its
question coordinates. If the publisher changes a PDF, the app reports the
mismatch instead of showing a potentially wrong question.

Worked solutions open at the original source and need an internet connection.
The factual answer letters and scoring work locally.

## Where progress is saved

Answers, attempts, ended partial sessions, settings, and notes are saved in this browser. Optional
**Settings → Sync across devices** synchronizes the complete progress snapshot
with `progress.json` in the dedicated private
[yanboxu/practice-studio-progress](https://github.com/yanboxu/practice-studio-progress)
repository. The public website and development source do not contain learner
progress. The local server listens only on this computer (127.0.0.1).

After each browser is connected, the app checks for updates every minute while
open, on reconnecting to the internet, and after completed sessions. It checks
the online copy on startup. **Save & switch device** pauses all study clocks,
saves progress, and confirms when the other connected device can continue.
The other device restores the unfinished session paused; choose Resume to
continue from the saved answers and remaining active-time budget.

GitHub access uses a fine-grained token restricted to this one private data
repository with Contents read/write permission. The token is held separately
from study records and excluded from exports and committed content. Its default
storage lasts for the browser tab's session; **Keep connected on this browser**
explicitly opts into saving it on that computer. See [SYNC_SETUP.md](SYNC_SETUP.md)
for the one-time parent setup.

The app does not run after the browser closes. Unsynced work remains local when
offline. If both devices changed their copy, synchronization pauses and asks
which complete copy to continue with; it does not combine incompatible answers
or timing totals. Both copies can be exported for recovery. Resetting or
importing local progress disconnects synchronization first, keeping the existing
GitHub copy until the parent deliberately reconnects and chooses a copy.

Keep using the same website address in the same browser: **http://127.0.0.1:8768**
for the local version, or **https://yanboxu.github.io/practice-studio/** for the
hosted version.
The local and hosted versions have separate browser storage. To move progress
between them, use **Settings → Export backup** on the old address and
**Settings → Import backup** on the new address, then cache the source PDFs again.
A different browser, private browsing window, port, or hostname also has separate
storage. Clearing browser/site data deletes local progress and cached papers.
Use **Export backup** regularly, especially before changing devices. Progress
backups do not include the PDFs; cache or import those again on the new device.
To review Albert's results on another device, connect that browser to the same
private progress repository, or transfer a progress backup there. PDF caches
remain local on each computer. Sync is limited to 900 KB per progress snapshot;
larger histories can still be exported locally.

The answer key resides in a local JavaScript file. This is a practice tool,
not a secure proctoring system: a technically knowledgeable user could inspect
the files. The normal test interface hides answers until the session is submitted or ended.

## Source accuracy and attribution

Every item retains its original contest, year, form, and question number. Problems
are © Mathematical Association of America. PDF typesetting and hosting are
credited to LIVE by Po-Shen Loh. The app and its study classifications are
independent and are not endorsed by MAA or LIVE.

`SOURCE_AUDIT.md` and `answer-key-audit.json` record the original AMC 8 checks.
`AMC10_SOURCE_AUDIT.md` documents the AMC 10 practice selection and validation.
`question_index.csv` is a convenient spreadsheet of the AMC 8 question
identifiers, answer letters, study tags, and source links; avoid opening it
with Albert before the placement test.

## For future maintenance

The website is plain HTML, CSS, and JavaScript. Its runtime has no package
installation step. PDF.js is bundled with its Apache 2.0 license in
`dist/vendor/PDFJS_LICENSE.txt`; its font and decoder assets retain their
supplied licenses.

The optional maintenance script `tools/build_bank.py` regenerates metadata
from the source and requires PyMuPDF in a development environment. It never
writes question or solution full text into the shipped bank. The corresponding
AMC 10 maintenance script is `tools/build_amc10_bank.py`. Tests can be
run with Node.js using `node --test tests/*.test.cjs`.

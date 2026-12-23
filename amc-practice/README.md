# AMC Practice Studio

A shareable, local-only practice site for learners preparing for AMC 8.

**Share this address:** https://yanboxu.github.io/amc-practice/

## A learner's first visit

1. Enter a first name or nickname. No account, email address, or sign-in is needed.
2. Read the placement instructions, then start the complete 2024 AMC 8 paper:
   25 original questions, in their original order, with 40 minutes.
3. Review the result and its recommended practice target, then begin adaptive
   daily practice. New practice is half GPT-generated and half AMC 10
   questions, selected within the recommended target range. Real AMC 8 papers
   remain complete tests; 15 labeled GPT-generated full mocks are also available.

The learner's name is remembered on this browser. Answers, guessed-answer
marks, question times, notes, daily plans, and unfinished sessions are saved
locally. Reloading restores an unfinished session in a paused state. Select
Continue or Resume when ready to keep working.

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

## Pausing and resuming

All study timers measure active session time. This applies to the 40-minute
placement and full-paper countdowns, practice session time, and time on each
question.

- Select **Pause** to stop both the session timer and the question timer.
- Returning Home or navigating to another studio page pauses the session.
- Switching away from the browser tab, closing the page, or reloading also
  pauses the session. Time away does not consume the test's remaining time
  or increase recorded practice time.
- Select **Continue** or **Resume** to restart from the saved time. Answers,
  guess marks, flags, and the current question are preserved.

The 40-minute limit is a budget of active working time. It no longer runs as
an uninterrupted wall-clock deadline. A timed paper is submitted when that
active-time budget is used up. Question timing starts only after the question
has loaded and adds time from later visits to the same question.

Completed historical sessions keep their recorded durations. For unfinished
sessions saved by the older timer, the studio uses already recorded session
or question time and opens paused; it does not charge the time since the last
visit. Unmeasured intervals from the older timer cannot be reconstructed.

## End a session and choose another

Use **Pause** for a break that will continue with the same attempt. Choose
**End session** to stop the current attempt and select a new test or practice
set. The button is available while studying, on the paused session screen,
and beside the paused session on Home. Starting another activity while a
session is open offers a confirmation to end that attempt first.

Ending stops all timers and retains entered answers, guessed-answer marks,
review flags, and active time as an **ended, unsubmitted session**. This partial
work remains in saved history and local export/import backups. Saved-work review
makes the correct answers and worked solutions available after the session ends.
It receives no
score, placement credit, or recommendation credit and does not count toward
completed-session statistics. Use Pause instead when the same attempt should
remain resumable.

An ended daily set does not count as today's completed practice. New daily
sets continue to use equal numbers of GPT-generated and AMC 10 problems within
the selected target. Ending the initial placement does not unlock the other
study activities; start the placement again and submit it when ready.

Ended sessions remain on the learner's own device, just like other progress.
They are not uploaded to the repository, the site owner, or a teacher.

## Practice targets

**Settings → Practice target** offers Automatic and four manual choices:

| Target skills | GPT-generated positions | Eligible AMC 10 positions |
| --- | --- | --- |
| AMC 8 #1–10 | #1–10 | #1–3 |
| AMC 8 #10–15 | #10–15 | #4–6 |
| AMC 8 #15–20 | #15–20 | #7–10 |
| AMC 8 #20–25 | #20–25 | #10–18: regular #10–15, stretch #16–18 |

These are broad training ranges, not official or statistically calibrated
equivalences between contest question numbers. AMC 10 questions keep their
original contest, year, form, number, answer choices, and source diagrams. All #1–18
questions are available in the bank, including items with unfamiliar algebra
or geometry; a target range is guidance, not a prerequisite guarantee.

Automatic starts with the latest completed full AMC 8 assessment or labeled
GPT-generated full mock. The initial placement remains the real AMC 8 paper. It checks
confident correct answers in the non-overlapping blocks #1–10, #11–15, and
#16–20, and starts at the first block below 80%. If all three are secure, it
recommends the #20–25 target. A correct answer marked as guessed is scored
correctly but does not establish confident mastery. Practice results can then
adjust the automatic recommendation. Advancing one target needs at least 10
distinct questions from the current range across at least two sessions, with
at least 8 of the latest 10 correct without a reported guess. Practice before
the latest assessment is not used to override its new starting point. Repeated
attempts at the same question do not count as separate questions. Later weaker
results can return the recommendation toward the assessment starting point;
a manual target remains fixed.

A manual choice fixes the eligible range. Daily sets, topic practice, reviews
selected for new sets, and the individual question browser stay within that
range. Weaker topics and due reviews receive more attention. Stretch questions
are available only in the #20–25 target; daily sets retain a small, readiness-
gated stretch allowance, while explicit stretch sessions are optional.

Changing a target updates new practice. It does not replace an already started
set, change past answers or timings, or alter an AMC 8 paper. Older progress
backups without a target setting default to Automatic. The setting is saved
only in this browser and is included in local export/import backups.

## Local data only

- No learner data is uploaded to GitHub, a database, the site owner, or a teacher.
- There are no account forms, GitHub tokens, cloud-sync features, analytics,
  or telemetry in this studio.
- The app downloads static website files and the original source PDFs. These
  requests do not contain learner names, answers, scores, notes, or timing data.
- Names remain in browser state and the interface; they are not added to page
  URLs, query strings, network requests, or repository files.
- A browser Content Security Policy blocks native form submissions and limits
  connections to the static site and the fixed source-PDF directory. Source-PDF
  requests omit credentials and referrer information.
- A separate localStorage key, `amc-practice-studio-v1`, and separate paper
  cache, `amc-practice-papers-v1`, keep this studio independent of the personal
  studio at `/practice-studio/`. It does not read, migrate, or reset that studio's
  progress or GitHub connection.

This is one learner's workspace per browser profile. Other children should use
their own device or a separate browser profile. Changing the displayed name
does not create another independent history. Clearing site data or using a
different browser can remove or hide locally stored progress.

**Settings → Export backup** includes completed results, ended partial sessions,
and any currently paused work in a JSON file downloaded directly to the user's
device. **Import backup** reads a file locally after confirmation. A parent
can transfer that file between devices manually. Neither action uploads it.
Keep backup files private; never commit them to the website repository.

Standard requests for the website and question PDFs still reach their hosts,
which can receive ordinary connection information. The application does not
send the child's study records in those requests.

## Content and attribution

The archive contains 375 AMC 8 records from 15 completed contests and all
396 AMC 10 questions #1–18 from 22 A/B papers in 2015–2025. For 2021, the
collection uses the spring A/B papers. Original question PDFs are loaded from
LIVE by Po-Shen Loh. Problems are © Mathematical Association of America;
PDF typesetting and hosting are credited to LIVE. This independent practice
tool is not endorsed by MAA or LIVE. Historical worked solutions open at their
source. A separate bank contains 375 newly written GPT-generated problems
with 107 original diagrams and inline worked solutions, arranged as 15 full
mock tests and also used for equal-mix practice.

Question time measures time spent in an active session with a loaded question.
All study timers pause when the learner pauses or leaves the session, including
when the tab is hidden or the page closes. Timers cannot measure attention.
Adaptive practice uses recent performance and treats a correct answer marked
as a guess as needing review. Practice tiers are selection heuristics, not
statistically calibrated AMC 8 difficulty equivalences.

## Maintenance and checks

The published files are in `amc-practice/` in the `yanboxu/yanboxu.github.io`
repository. All runtime code is plain HTML, CSS, and JavaScript. This folder is
independent of `practice-studio/`; do not modify the personal studio or its
private progress repository when maintaining this version.

From the website repository, run:

```sh
node --test amc-practice/tests/*.test.cjs
```

In the development checkout, runtime files are in `dist/`, and the equivalent
command is `node --test tests/*.test.cjs`. The included Python launcher serves
that checkout at `http://127.0.0.1:8770` by default. Its browser storage is
separate from the hosted site. Use a local export/import to transfer progress.

Publish runtime files, the verification tests, question-reference indexes,
source and answer-key audits, maintenance tools, licenses, and this README.
Do not publish student progress, credentials, downloaded PDFs, or cached source
question text. The AMC 10 builder in `tools/build_amc10_bank.py` supports both
the development checkout and this published folder layout. It requires
PyMuPDF and is not needed to run the website. Its source cache must stay outside
the repository.
The PDF.js runtime, fonts, and decoder assets retain their bundled licenses.

# AMC Practice Studio

A shareable, local-only practice site for learners preparing for AMC 8.

**Share this address:** https://yanboxu.github.io/amc-practice/

## A learner's first visit

1. Enter a first name or nickname. No account, email address, or sign-in is needed.
2. Read the placement instructions, then start the complete 2024 AMC 8 paper:
   25 original questions, in their original order, with 40 minutes.
3. Review the result and begin the adaptive daily practice. The studio keeps
   AMC 8 papers as complete tests and uses selected AMC 10 bridge, core, and
   stretch questions for practice.

The learner's name is remembered on this browser. Answers, guessed-answer
marks, question times, notes, daily plans, and unfinished sessions are saved
locally. Reloading resumes an unfinished test; its original deadline continues.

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

**Settings → Export backup** downloads a JSON file directly to the user's
device. **Import backup** reads a file locally after confirmation. A parent
can transfer that file between devices manually. Neither action uploads it.
Keep backup files private; never commit them to the website repository.

Standard requests for the website and question PDFs still reach their hosts,
which can receive ordinary connection information. The application does not
send the child's study records in those requests.

## Content and attribution

The archive contains 375 AMC 8 records from 15 completed contests and 214
selected AMC 10 practice records. Original question PDFs are loaded from
LIVE by Po-Shen Loh. Problems are © Mathematical Association of America;
PDF typesetting and hosting are credited to LIVE. This independent practice
tool is not endorsed by MAA or LIVE. Worked solutions open at their source.

Question time measures the time a loaded question is visible. It pauses while
the tab is hidden or the learner leaves the session, but cannot measure
attention. The separate 40-minute paper deadline continues when the page closes.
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

Publish runtime files, the verification tests, the two answer-key audits,
licenses, and this README only. Do not publish student progress or credentials.
The PDF.js runtime, fonts, and decoder assets retain their bundled licenses.

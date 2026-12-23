# Albert’s AMC 8 Studio — Quick Start

## 1. Open the website

Open **https://yanboxu.github.io/practice-studio/** in the browser Albert will
use for studying. For the optional local version, follow the steps below.

Extract **Albert_AMC8_Studio.zip** into a folder first.

**Windows:** Open the extracted folder and double-click **Start_Windows.bat**.
This needs Python 3. If it is missing, install it from https://www.python.org/downloads/ and run the launcher again. No extra Python packages are needed.

**Mac or Linux:** Open a terminal in the extracted folder and run `python3 start.py`.
On a Mac, `bash Start_Mac.command` works too.

The launcher opens **http://127.0.0.1:8768**. Keep its terminal window open while Albert studies. Use this same address and browser each time. Do not double-click the HTML file directly.

## 2. Set the date and prepare the papers

Open **Settings** and enter Albert’s actual contest date. The default is January 21, 2027; the announced AMC 8 competition window is January 21–27, 2027 ([MAA registration information](https://maa.org/amcreg/)).

Click **Save all papers offline** while connected to the internet and wait for
the displayed paper count to finish. This includes the AMC 8 tests and the
AMC 10 papers used for practice. The original papers load from the source
archive and are then kept in this browser. Worked-solution links still need
internet access.

## 3. Take the placement mock test

Open **Placement test** and choose **Start placement test**.

- The **complete 2024 AMC 8 paper**, with all 25 questions in their original order.
- **40 minutes of active study time**, with scratch paper and no calculator.
- Source papers preload before the timer begins.
- Answers, review flags, guessed-answer marks, and question times save automatically.
- Home, Pause, hiding the tab, and leaving the page stop all timers. Choose
  Continue or Resume when ready; reloading also restores the session paused.
- Correct answers and worked-solution links appear after submitting or ending the session.

The result is a study diagnostic, not an official AMC score or percentile. The recent 2025 and 2026 papers are kept fresh for later full-length practice by default.

### Stop this attempt and choose another

Choose **Pause** to return to the same attempt later. Choose **End session**
to save partial work and free the studio for another test or practice set.
End session is available while studying, while paused, and on Home. Confirm
the choice; the answers, guess marks, review flags, and active time remain in
history as an ended session, with correct answers and worked solutions available
in saved-work review. The partial attempt receives no score and does
not change placement or practice recommendations. It is included in local
backups and Albert's optional private sync. Choosing a new activity while a
session is open also lets Albert confirm ending the old attempt first.

## 4. Continue with mixed practice and GPT mock tests

Open **Daily practice**. The default 10-question set contains **5 GPT-generated
and 5 AMC 10 problems**, selected for the current target range and weaker topics.
Missed or guessed questions return for review. Already started sessions remain
unchanged; new sessions follow the equal-mix policy.

In **Settings → Practice target**, keep **Automatic** for the assessment and
performance recommendation, or choose one of these fixed ranges:

| AMC 8 target | GPT-generated positions | AMC 10 positions |
| --- | --- | --- |
| #1–10 | #1–10 | #1–3 |
| #10–15 | #10–15 | #4–6 |
| #15–20 | #15–20 | #7–10 |
| #20–25 | #20–25 | #10–18, including optional stretch #16–18 |

Use **Practice bank** for topic practice or a selected problem paired with one
from the opposite source. Set sizes are even. Sparse topic filters can yield
a shorter balanced set; the app explains when no matching pair exists.

Use **GPT mock tests** for any of the 15 newly written full tests: 25 questions
and 40 minutes of active study time. Cards show prior exposure, and every new
question is labeled GPT-generated. Solutions appear after submitting or ending
the session. These
are unofficial practice forms, not calibrated AMC score predictions.

Use **AMC 8 tests** for the 15 complete original papers. Their questions are
not drawn into new daily practice sets. The real placement test is unchanged.

## 5. Mark guesses and review question times

Every question has a **Guessed: No / Yes** button. Click it when Albert is
guessing; click again to change it back. The mark stays with that question
when he revisits it. Marking a guess does not change the score. Correct guesses
are scheduled for review and do not count as mastery or readiness to advance.

The separate **Time on this question** counter adds up all visits to the
loaded question while its session page is visible. It pauses when he changes
questions, leaves the session, or switches tabs. The session clock and
full-test countdown pause too. Click **Pause** before a break; use **Resume**
to keep working from the saved question and remaining time.

After finishing, open the session review to see each question's answer,
guessed status, and time. Use the **Guessed** filter to revisit uncertain
answers. **Progress** includes guess and timing summaries. Missing details
from earlier sessions are shown as not recorded.

## 6. Continue on another computer

The parent can connect **Settings → Sync across devices** on each computer to
the private `yanboxu/practice-studio-progress` repository. Follow
[SYNC_SETUP.md](SYNC_SETUP.md) for the one-time GitHub token setup.

Once connected, progress updates every minute while the studio is open and
after completed sessions. Before changing computers, click **Save & switch
device** and wait for the saved confirmation. Open the studio on the other
connected computer to load that history, then choose Resume. The remaining
active test time is preserved while switching devices.
If the computers have different unsynced work, the app asks which copy to use
and preserves recovery copies.

## 7. Keep a progress backup

Use **Settings → Export backup** regularly. Scores, ended partial sessions,
notes, guessed-answer marks, and timings are saved locally and synchronize only
after connecting that browser.
Import the backup to restore or move progress; importing disconnects sync until
you reconnect and choose the correct copy. PDF files are stored separately in
the browser cache. The studio cannot sync while the browser is closed.

The source code, README, question-source audits, and validation notes remain
in the GitHub development repository. Practice tiers are guidance for study,
not official difficulty conversions or predicted contest scores.

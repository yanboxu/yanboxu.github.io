# Continue learning across computers

The website is at **https://yanboxu.github.io/practice-studio/**. Learning
progress is kept in a separate private repository:
**https://github.com/yanboxu/practice-studio-progress**.

The parent-supplied backup has been uploaded as `progress.json`. Connect the
browser on Albert's laptop to load it. The GitHub connection inside ChatGPT
does not automatically connect a browser running this website.

## One-time parent setup

1. While signed in to GitHub as `yanboxu`, open
   [New fine-grained personal access token](https://github.com/settings/personal-access-tokens/new).
2. Give it a recognizable name, such as **Practice Studio laptop**, and choose
   an expiration date that covers the study period. A separate token per
   device makes it easier to disconnect one lost or replaced computer.
3. Set **Resource owner** to `yanboxu`. Under **Repository access**, choose
   **Only select repositories**, then select **practice-studio-progress**.
4. Under repository permissions, set **Contents** to **Read and write**.
   Metadata read access is included by GitHub. No other permission is needed.
5. Generate the token and copy it directly into the website's
   **Settings → Sync across devices → GitHub access token** field. Keep
   **GitHub owner** as `yanboxu` and **Private repository** as
   `practice-studio-progress`. Do not put the token in a chat, URL, source file,
   or progress backup.
6. Optionally check **Keep connected on this browser** on your own computer.
   This saves the credential on that browser. Leaving it unchecked retains it
   only for the current tab session, including reloads.
7. Click **Connect & sync**. A new browser with no work loads the saved GitHub
   copy. If both copies already contain different work, compare the displayed
   summaries and choose **Use GitHub copy** to load the uploaded history.

Repeat the connection on the other study computer or a parent's review
computer. The app refuses to send progress to a public repository. There is
no need to give the laptop access to the public website repository or the
private source-code repository.

## Daily use

With the browser connected and online, the studio checks for updates every
minute while open and after a session is completed. Changes continue saving
locally immediately. The status at the top shows whether they have reached
GitHub. The studio also checks on startup and when connectivity returns.

Before changing computers, click **Save & switch device** and wait for the
confirmation. This pauses all study clocks while saving. Continue on the other
connected device; original answers, guesses, cumulative question times, notes,
daily plans, target settings, and unfinished sessions are included. The session
restores paused; choose **Resume** to continue. A timed AMC 8 paper retains its
remaining active-time budget rather than counting time between devices.

Home, Pause, hiding the tab, and leaving the page also pause all clocks. An
older unfinished session is migrated to the active-time clock when opened;
completed history is preserved. The expanded question bank and target settings
do not require a new profile or another placement test.

The browser must be open for regular sync. If offline, continue locally and
sync before switching computers. Source PDFs are cached independently on each
device and are not included in the progress file.

## Different copies and recovery

If work changed independently on both computers, automatic synchronization
pauses. The app shows the two complete copies and asks which to continue with.
It never adds cumulative question timers together or mixes answer maps from
different versions of an unfinished test.

Both copies are retained locally for recovery. **Export both copies** downloads
separate ordinary progress JSON files for this device and GitHub, each usable
through the normal backup import. GitHub also retains earlier versions in the
private repository's history.

**Reset local progress** and **Import backup** disconnect automatic sync first.
They do not erase the GitHub copy. Reconnect only when ready to choose the copy
you want to continue with. If two tabs are open on the same browser, a tab with
stale data pauses and asks to reload rather than overwriting newer progress.

Use **Disconnect this browser** to stop its synchronization and remove the
locally saved token. Revoke the token in GitHub if a device is lost or should
no longer have access. An expired token can be replaced through the same
connection form.

## Technical limits and official references

Progress synchronization supports snapshots up to 900 KB. The app validates
every incoming snapshot against the known question bank, compares against its
last synchronized version, and uses the GitHub file SHA as an update
precondition. Credentials are separate from the progress state and are not
included in exported JSON or committed content.

- [GitHub: Managing personal access tokens](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)
- [GitHub: Repository contents API](https://docs.github.com/en/rest/repos/contents)
- [GitHub: Cross-origin API requests](https://docs.github.com/en/rest/using-the-rest-api/using-cors-and-jsonp-to-make-cross-origin-requests)

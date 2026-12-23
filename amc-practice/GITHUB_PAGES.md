# Hosting and editing on GitHub

Open the website at **https://yanboxu.github.io/practice-studio/**. It needs
only a browser; Python is used for the optional local launcher.

## Where the source and website live

| Purpose | Repository and location | Branch |
| --- | --- | --- |
| Private development source, tests, and maintenance tools | [yanboxu/practice-studio](https://github.com/yanboxu/practice-studio) | `main` |
| Public website files | [yanboxu/yanboxu.github.io → practice-studio/](https://github.com/yanboxu/yanboxu.github.io/tree/master/practice-studio) | `master` |

The public repository's existing GitHub Pages and Jekyll process publishes
the academic homepage together with the studio in its own subdirectory.
The private development repository remains private. Files copied to the public
website repository, including browser JavaScript, are public. Learner scores,
notes, and progress backups are not part of either repository.

**There is no automatic mirroring between these repositories.** A change on
the private repository's `main` branch runs checks but does not update the
website. Publishing requires copying the website files into the public
repository and committing them to `master`.

## Publish a change from the private development repository

1. Edit the app in `dist/` in `yanboxu/practice-studio`. Commit the change to
   `main`, or merge a reviewed pull request into `main`.
2. In **Actions**, confirm that **Check AMC 8 Studio** passes. The workflow in
   `.github/workflows/pages.yml` checks JavaScript syntax and runs the existing
   question-bank, practice, and PDF-cache tests. It only checks the source; it has no
   deployment job.
3. In a checkout of the public `yanboxu/yanboxu.github.io` repository on
   `master`, copy the **contents** of the private project's `dist/` directory
   into `practice-studio/`. The resulting entry point must be
   `practice-studio/index.html`, not `practice-studio/dist/index.html`.
   Include the entire `vendor/` directory and its licenses. Remove an obsolete
   app file from this folder if the corresponding file was removed from `dist/`.
4. Review the public repository's diff, commit the updated app folder, and
   push `master`. Its existing Pages process publishes the update. Check the
   public repository's **Actions** page for the build result.
5. Open https://yanboxu.github.io/practice-studio/ and check the changed feature.

Keep the academic homepage, the root Jekyll configuration, the existing
publishing workflow, and any custom-domain configuration in place. The root
`_config.yml` must retain `practice-studio/vendor` in its `include` list so
Jekyll publishes the PDF viewer's supporting assets. Do not replace the root
website with `dist/`, copy the private repository's workflow into the public
site, or add a root `.nojekyll` file.

Only the contents of `dist/` belong in the public app folder. Keep development
tools, local preview configuration, downloaded question PDFs, and personal
progress exports out of that folder.

## Make a small adjustment in GitHub

For a quick website edit, open a public file below, use GitHub's edit button,
and commit to `master` (or merge a pull request into `master`). The public
repository's existing Pages process publishes that commit. **Apply the same
edit to the corresponding private `dist/` file**, so the next copy from the
development repository preserves it. Public edits do not flow back automatically
and do not run the private repository's app checks.

| Change | Private development file | Public editable file |
| --- | --- | --- |
| Page layout, text, and interactions | `dist/app.js` | [practice-studio/app.js](https://github.com/yanboxu/yanboxu.github.io/blob/master/practice-studio/app.js) |
| Colors, spacing, and responsive styles | `dist/styles.css` | [practice-studio/styles.css](https://github.com/yanboxu/yanboxu.github.io/blob/master/practice-studio/styles.css) |
| Browser title and page shell | `dist/index.html` | [practice-studio/index.html](https://github.com/yanboxu/yanboxu.github.io/blob/master/practice-studio/index.html) |
| Placement selection and daily practice rules | `dist/engine.js` | [practice-studio/engine.js](https://github.com/yanboxu/yanboxu.github.io/blob/master/practice-studio/engine.js) |
| Cumulative active time on individual questions | `dist/timing.js` | [practice-studio/timing.js](https://github.com/yanboxu/yanboxu.github.io/blob/master/practice-studio/timing.js) |
| Source PDF display and local paper cache | `dist/viewer.js` | [practice-studio/viewer.js](https://github.com/yanboxu/yanboxu.github.io/blob/master/practice-studio/viewer.js) |
| Question references and verified answer letters | `dist/data.js` | [practice-studio/data.js](https://github.com/yanboxu/yanboxu.github.io/blob/master/practice-studio/data.js) |
| AMC 10 bridge, core, and stretch practice references | `dist/amc10-data.js` | [practice-studio/amc10-data.js](https://github.com/yanboxu/yanboxu.github.io/blob/master/practice-studio/amc10-data.js) |

Albert's name, contest date, and daily question count can be changed in the
website's **Settings** without editing code. Those settings belong to that
browser and do not change the shared defaults in the repository.

## Progress and parent review

**Cloud sync is not enabled.** Hosting makes the application available online;
answers, guess reports, question timings, scores, notes, settings, and downloaded papers remain in the browser
where they were saved. They are not uploaded to GitHub by the app. Opening the
website on a parent's separate device does not automatically show Albert's
results. To review results on another device, export a progress backup from
Albert's browser and import that file in the other browser.

Browser storage belongs to the site's origin. The local address and the
GitHub Pages address have separate histories and paper caches. To transfer
existing local progress to the hosted page:

1. On the local version, choose **Settings → Export backup**.
2. Open the hosted page and choose **Settings → Import backup**.
3. Choose **Save all papers offline** on the hosted page to cache the papers
   for that browser too. Progress backups do not contain the PDFs.

Use the same browser and website address for ongoing study. Export a backup
before clearing browser data or moving to another computer. Paths under
`https://yanboxu.github.io` share an origin, so placing a second copy of this
app in another subdirectory would not give it separate browser storage.

The hosted app caches source PDFs, but it has no service worker for a fully
offline application shell. An already loaded tab can read cached papers without
the network; opening the hosted website afresh while offline is not guaranteed.
The local launcher remains available for fully local startup.

## Source and maintenance

Keep question years, numbers, answer order, and attribution intact. The app
displays the source PDFs rather than publishing a copied problem database.
See `SOURCE_AUDIT.md` for provenance and `CROP_QA.md` for the verified document
regions. Regenerating metadata needs PyMuPDF in a development environment;
normal hosting and use do not.

Official reference:
[GitHub Pages and Jekyll](https://docs.github.com/en/pages/setting-up-a-github-pages-site-with-jekyll/about-github-pages-and-jekyll).

## GPT-generated bank maintenance

The published `amc-practice/` folder contains `gpt-data.js` and
`gpt-questions.js`, plus the editable source and builder in `tools/` and the
regression checks in `tests/`. Keep the **GPT-generated** provenance visible.
Use `tools/GPT_BANK_BUILD.md` to regenerate the static MathML/SVG content;
then run `node --test tests/*.test.cjs` from that studio folder. No learner
backup or progress snapshot belongs in a website commit.

# Dawgboard

A bookmarklet that shows your eLC (Brightspace) grades and upcoming work on one page, with your real
standing worked out from each course's syllabus weights. It runs inside your own signed-in eLC tab,
only reads your data, and sends nothing anywhere. A student project, not affiliated with UGA or D2L.

## Install

Open `install.html` (your copy, weights built in) or `dist/install.html` (clean copy for anyone),
drag the blue button to the bookmarks bar, then click it on any eLC page while signed in.

## Setting up courses

Press **Set up my courses** (the banner on first use, or the button at the bottom of the page).

1. **Copy prompt.** Dawgboard reads the grading sections of every syllabus plus the gradebook item names. Never scores.
2. Paste it into any AI chat and send it.
3. Paste the reply back, press **Review**, check the warnings, then **Save**.

The review flags weights that do not total 100, posted grades no part claimed, and courses the AI skipped.
Credit hours the AI finds in a syllabus fill in the GPA card. Nothing is saved until Save.

One course at a time still works from its card (**Edit weights**), by hand or with **Build AI prompt**.
**Export weights** gives text a classmate in the same section can paste and Apply. Weights are saved in the
browser, per course. A gradebook item added later joins the part whose name it contains.

## What it handles

- Percent or points courses, drop-lowest rules, extra credit, custom letter cutoffs.
- **Rules between parts:** a part can replace the lowest score in another, be averaged with it, or hand over its
  weight when it has no score. A part that only feeds a rule (an optional final) has weight 0.
- **Ranges, not false precision:** a posted zero shows both outcomes for the course and the GPA until you exclude it
  or leave it. A standing based on under 30% of the course says so.
- **Source quotes:** the AI returns the syllabus words behind each weight. The review checks each quote against the
  syllabus text and flags any it cannot find.
- **Name guesses are flagged:** an item placed in a part only because of its name is called out for you to confirm.
- **Exclude** on any posted grade (for placeholder zeros), remembered between visits.
- **What if %** on work still to come, including rules like "best 3 of 4".
- Overdue assignments you have not submitted, with a Hide button for ones that do not apply.
- Projected semester GPA on UGA's 4.0 scale, with editable credit hours and room for courses that are not on eLC.
- Reopening shows the last results at once and refreshes behind them. They are kept for that tab only and
  only shown to the same signed-in user.
- A course that fails to load says so on its own card. **Create debug info** (under settings) describes how
  the gradebooks are built, with no names, ids or scores, for reporting a problem.
- **New grades are flagged for a day.** Dawgboard keeps a fingerprint of each posted grade in the browser, never the
  grade itself, and nothing is flagged the first time a course is seen.
- **Term changes:** between terms it keeps showing the term that just ended. When your course list changes, settings
  for courses that left are archived (restorable from the settings page) and the setup banner returns.
- **Fewer requests:** how a gradebook is set up, where the syllabus is and which assignments are already submitted are
  remembered for a day, so a normal open makes about 21 requests for four courses instead of 35. Refresh asks for
  everything again. Each request has a timeout and at most one retry.
- **Back up or restore settings** (bottom of the page) moves weights, exclusions and credit hours between browsers.
  Restore also accepts a classmate's export or a `{ courseId: weights }` bundle such as a file from `schemes/`.

Not handled: quiz completion (eLC does not let students read it), courses that are not on eLC, and
rules the parts model cannot express (they go in the course note).

## Files

| Path | What |
|---|---|
| `src/engine.js` | Grade maths, no browser code. Tested. |
| `src/ui.js` | The interface and all eLC requests. |
| `schemes/*.json` | Syllabus weights built into your own copy, keyed by eLC course id. Per term. |
| `test/` | `node --test test/*.test.js`. Engine maths, a full page render from sample data, a read-only check, a colour contrast check, and a run in real Chrome against a stand-in eLC (skipped on a machine without Chrome; set `CHROME_BIN` to point at one). |
| `build.py` | `python3 build.py` rebuilds everything. |
| `dist/` | Local build output. Not committed; the workflow builds the live site. |
| `.github/workflows/release.yml` | Tests, then builds and deploys the site. |

## How it is hosted

The site at `https://dawgboard.github.io/` is built by `.github/workflows/release.yml`, never by hand.
On every push it runs the tests. On `main` or `beta` it then rebuilds the whole site: the stable files from
`main` and the beta files from `beta`. Nothing built is committed to the repository.

Anyone using the bookmark is trusting this repository with their eLC session, so `main` only moves forward
to commits whose tests have passed.

## Safety rules the tests enforce

- Every request goes through `readOnly()` in `src/ui.js`: GET only, this site only, eLC API and course files only.
- Weights from a paste are validated before anything is saved, and item-name matching is plain text, never a pattern.
- `build.py` runs the tests first and builds nothing if one fails.

## Releasing a patch

1. Commit the change and push it to `beta`: `git push origin HEAD:beta`. The workflow tests it and updates the beta files.
2. Check it with the beta bookmark from `https://dawgboard.github.io/beta.html` on a real eLC page.
3. Promote the same commit: `git push origin HEAD:main`. The workflow rebuilds the stable files.

`python3 build.py` still builds everything locally, including your own `install.html` from `schemes/`.

The API versions are pinned in `src/ui.js` (`PIN`). After a Brightspace upgrade, rerun the tests and
check a live page before bumping them.

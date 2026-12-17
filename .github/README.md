# Maintainer commands

## Setup

Requires Node.js 22+, Python, Git and GitHub CLI.
Authenticate with an account that can close contribution issues.

```bash
gh auth login --hostname github.com
git submodule update --init --recursive
python -m pip install -r requirements.txt
npm ci
npx playwright install chromium
npm run thumbnails:setup
```

## Import contributions

The [makerpanel_contrib](https://github.com/ranch-hand-robotics/makerpanel_contrib)
checkout defaults to `../makerpanel_contrib`; override with `--contrib <path>`.
Keep that checkout current: the importer reads the publication checkbox from its submission form.
To opt in to secret scanning, pass `--scanner <path>` or set `GITLEAKS_BIN` to a Gitleaks 8.30.1 executable.

Review the design, licenses and publication permission. Remove blocking labels
(`pending`, `incomplete`, `rejected`, `nsfw`), then apply `approved` last.
Finalize the panel name first: it names the contribution folder. A duplicate
gets a suffix such as `keyboard-panel-2`.

```bash
npm run panels:import                 # Import all approved submissions
npm run panels:import -- --issue 42    # Or import one
```

The command writes gallery files and copies uploads and editable files into
the contribution checkout when there are attachments. It then closes unchanged
issues through `gh`. It does not stage, commit, push, or roll back files.
Review and push the changes yourself. If you back
out a successful import, reopen the issue manually if it should be reconsidered.

## Tests before check-in

CI runs only `npm run test:ci`. Run the full suites locally, in this order:

```bash
npm test
npm run test:customizer:browser
npm run test:customizer:scroll
npm run test:photo-fit:browser
npm run test:panel-covers
```

## Legacy submissions

[Process Legacy Panel Submission](workflows/process-panel.yml) is only for
existing issues in this repository, not contribution-repository issues.

<!--
Copyright (c) 2026 Ranch Hand Robotics, LLC.
SPDX-License-Identifier: MIT
-->

# Maintainer commands

## Setup

Requires Node.js 22+, Python, Git and GitHub CLI.
Authenticate with an account that can close contribution issues.

```bash
gh auth login --hostname github.com
git submodule update --init --recursive
npm run python:setup
npm ci
npx playwright install chromium
npm run thumbnails:setup
```

Run `npm run python:setup` in each checkout or worktree. It creates an ignored
local `.venv` using `python` on PATH and installs `requirements.txt`; rerun it
when those requirements change. npm's Python commands use that environment
without activation. Use `npm run dev` for preview, `npm run docs:build` for a
strict documentation build, or `npm run python -- <arguments>` for other Python commands.

## Import contributions

The [makerpanel_contrib](https://github.com/ranch-hand-robotics/makerpanel_contrib)
checkout is not needed. To opt in to secret scanning, pass `--scanner <path>`
or set `GITLEAKS_BIN` to a Gitleaks 8.30.1 executable.

Review the design, licenses and the terms the submitter checked. The importer
checks the box, not the exact wording. Remove blocking labels
(`pending`, `incomplete`, `rejected`, `nsfw`), then apply `approved` last.
After a title, body, or comment edit, review the issue and remove and re-add `approved`.
Finalize the panel name first: its sanitized form is the stable gallery ID,
contribution folder, and customizer URL parameter. A duplicate gets a suffix
such as `keyboard-panel-2`.

```bash
npm run panels:import                 # Import all approved submissions
npm run panels:import -- --issue 42    # Or import one
```

The command writes the gallery entry and `docs/contrib/<panel-name>/cover.png`,
plus the processed top-level SCAD and its SVG when supplied. Original uploads
stay on the issue. For covers rendered from SCAD, the importer also saves
`cover-dark.png` so the gallery can switch themes without rebuilding thumbnails.
The web customizer uses the shared MakerPanel libraries
from the site build, not copies bundled in the ZIP. Cover-only listings link to
the issue. The command then closes unchanged issues through `gh`. It does not
stage, commit, push, or roll back files.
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

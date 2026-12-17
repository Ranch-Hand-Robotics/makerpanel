# Panel Submissions and Legacy Automation

New third-party panel submissions belong in
[makerpanel_contrib](https://github.com/ranch-hand-robotics/makerpanel_contrib),
which only feeds the [main website gallery](https://makerpanel.tech/gallery.html).
Use its [panel submission form](https://github.com/ranch-hand-robotics/makerpanel_contrib/issues/new?template=submit-panel.yml)
or the customizer's **Share on MakerPanel.tech** action. Maintainers review
submissions and apply the `approved` label before CI imports them.

Specification and website changes, bugs, and feature requests stay in this
repository. The main repository's issue chooser redirects gallery submissions
to the contribution repository.

## CI and local validation

The Pages workflow runs `npm run test:ci`: fast customizer, photo-fit logic,
specification, theme, thumbnail-selection, gallery, metadata and importer tests.
CAD-rendering tests and browser integration suites run locally before check-in,
not in CI. The importer also skips its cover-renderer integration test.
Production thumbnail/cover generation, strict site builds and publication
validation remain enabled.

Run the full checks locally before check-in (with npm/Python dependencies,
submodules, Playwright Chromium and the pinned thumbnail runtime installed):

```bash
npm test
npm run test:customizer:browser
npm run test:customizer:scroll
npm run test:photo-fit:browser
npm run test:panel-covers
```

The customizer browser command builds the runtime assets and strict MkDocs site
used by the other browser suites.

## Workflow: Import Approved Gallery Panels

**Files**: [workflow](workflows/import-approved-panels.yml),
[importer](scripts/import_approved_panels.py).

### Setup and approval

1. Publish the changes in both repositories. In `makerpanel_contrib`, run
   **Actions → Configure Submission Labels** to create or update `pending`,
   `incomplete`, `approved`, `rejected`, and `nsfw`. New submissions start as
   `pending` (awaiting review). Use `incomplete` only when more information is
   needed from the submitter; return to `pending` when ready for review again.
2. Keep triage/write/maintain/admin access limited to trusted reviewers. GitHub
   does not provide per-label permissions; anyone with those roles can label
   issues. Ordinary issue authors cannot apply labels.
3. Review the design license, dimensions, fit checks, images, comments, and ZIP
   contents. Remove `pending`, `incomplete`, `rejected`, and `nsfw`, then apply `approved`
   **last**, after all edits and discussion are complete. A blocking label
   always overrides approval.
4. Configure the main repository's Actions secret `CONTRIB_TOKEN` with a
   fine-grained token scoped to `ranch-hand-robotics/makerpanel_contrib`, granting
   **Contents: read/write** (backups) and **Issues: read/write** (closing published
   submissions). Use a fine-grained personal access token valid for the entire
   job, which can run for up to two hours. Do not store a GitHub App installation
   token as this secret: installation tokens expire after one hour, and this
   workflow does not generate or refresh them. Do not put credentials in source
   files or issue content.
5. Manually run **Actions → Import Approved Gallery Panels** in the main
   repository. Optionally supply one contribution issue number; otherwise all
   **open**, approved, non-blocked issues are selected. Closed issues are never
   imported. There is no schedule or automatic label-triggered import.

The website's own `GITHUB_TOKEN` reads public issues, commits website files, and
dispatches deployment. `CONTRIB_TOKEN` checks out and pushes contribution backups
and closes source issues. Branch protection in both repositories must permit the
chosen bot/token identity to push; failures are explicit and leave issues open.
The contribution repository's own workflow configures issue labels.

### Automatic requests for changes

When metadata, licensing/permission fields, ZIP safety/size, or cover validation
fails for a specific submission, CI adds `incomplete`, comments with a safe
explanation and next steps, and removes `approved`. Invalid uploaded covers,
missing/ambiguous CAD, missing dependencies, compilation failures, empty/non-3D
geometry and model-rendering timeouts require a corrected upload or a raster
cover. Raw source, submitted field values, filenames and renderer logs are not
copied into the public comment. Identical feedback for unchanged content is not
posted twice after reapproval.

The issue remains open and is not rejected. After the submitter fixes it, a
maintainer must review the changes, remove `incomplete` (and any other blocking
labels), and apply `approved` last. The first failing submission stops the batch
before either repository push; rerun the manual job to process the remaining
approved issues. Other submissions are not marked incomplete just because the
batch failed.

CI rechecks the issue contents and approval before posting feedback; changed,
closed or newly blocked issues are left for maintainer review. Network/API
outages, missing renderer tools/runtime, archive-integrity problems, secret-scan
failures, website build/push/deployment failures and other unattributed CI errors
do not automatically change moderation labels or post contributor feedback.
GitHub API failures during feedback stop the job explicitly. Labeling and
commenting are not transactional: if feedback fails partway through, maintainers
must check the issue and repair any partial label/comment updates.

### Preservation and publication

- One **Submit a Panel Design** form handles general designs and customizer
  exports, including fenced JSON settings, fractional HP/U dimensions, purchase
  URLs, and attachments. The importer still understands legacy field names from
  the former separate photo-sharing form. HP/U form fields are optional only
  because settings can supply them; the importer requires both dimensions.
- New imports require a design license, a separate **Listing content license**
  or explicit permission for listing materials, and the submitter's checked
  **Publication permission** confirmation. Older issues missing these terms must
  be clarified with the submitter before review and reapproval; approval alone
  is not a license grant. Previously imported archives are not retroactively
  relicensed or treated as consenting to new terms.
- Gallery cards and detail pages show the creator/rights holder (or submitter
  attribution for legacy data), design license, listing-content terms, and
  original submission link. Missing licenses on existing catalog entries are
  not assumed to be MIT. Commercial listings may state
  `Listing only - design files not supplied`; that is not a reusable design
  license. Only files authorized for redistribution may be attached. Preserve
  all third-party license files and notices in uploads and editable backups.
- Stable `contrib-{issue-number}` slugs prevent duplicate names or title changes
  from overwriting other submissions. Conflicts with unrelated entries fail.
- Each import archives the full original issue API response, all paginated
  comments, and approval event as
  `docs/panels/contrib-{number}/submissions/{revision}/submission.json`.
  Unknown fields, blank lines, Unicode, settings, and attribution are retained.
- GitHub-uploaded images and attachments from the issue and comments are copied
  byte-for-byte, with original URLs, names, and SHA-256 checksums in
  `attachments.json`. Website ZIPs remain intact. External design and
  purchase links remain in the archived submission and detail page; arbitrary
  third-party websites are not mirrored. Non-raster executable/web file types
  (including raw SVG) are stored as `.bin`; the editable ZIP stays intact.
- Only **Cover image** (or the legacy **Thumbnail Image** field) supplies an
  uploaded main image: PNG, JPEG, WebP or GIF. Raw SVGs, trace-preview PNGs under
  **Design attachments**, other photos and comment images remain supplemental.
  An invalid explicitly supplied cover fails validation rather than falling back.
  Uploaded covers are decoded during ingestion so corrupt images are caught
  before publication, without replacing the original uploaded cover.
- Without an uploaded cover, CI renders an 800×520 PNG from the original archived
  SCAD or safely extracted ZIP, using the existing browser-isolated OpenSCAD WASM
  renderer. Include dependencies in the ZIP; arbitrary external design URLs are
  not downloaded. A single SCAD file is selected automatically; for multi-file
  ZIPs, specify **OpenSCAD entry file** relative to the ZIP root. Photo to panel
  exports are recognized automatically and rendered as an assembly without the
  traced debug object. Other saved model defaults are preserved.
- Generated covers are committed under
  `docs/panels/contrib-{number}/covers/{revision}.png`, referenced by gallery cards
  and detail pages, and checksum-verified on retries. Original uploads and
  PR-edited backups are not changed. Missing/ambiguous models, missing dependencies,
  empty/non-3D geometry, rendering errors and timeouts stop publication and leave
  issues open; there is no placeholder fallback. Commercial listings without CAD
  must upload a cover. Detail pages retain every submitted field, comments and
  attachment links. Submitted HTML is escaped instead of executed.
- An approval is imported once. Later author edits/comments are not automatically
  published. To import changes, review them, remove `approved`, and reapply it.
  If an issue changes between approval and its first import, CI fails explicitly
  and requires reapproval. Previous revisions and unrelated gallery metadata
  are preserved.
- An unchanged rerun verifies its archived files/checksums and does not commit
  duplicate entries. Downloads and generation are staged before updating files.
  Any API/download/validation/backup/push failure stops the job; source issues
  remain open. Cross-repository commits are not transactional: a successful
  backup push can remain even if the later website push fails. Rerunning the
  manual job safely resumes without duplicating entries.
- Before website publication, CI commits a backup to
  `makerpanel_contrib/panels/contrib-{number}/submissions/{revision}/` containing
  the original JSON, uploads, manifest and checksums. ZIP contents are also
  expanded under `editable/{attachment-id}/`, with original directory structure,
  source files, images, attribution and licenses. Non-ZIP uploads are copied to
  editable attachment directories using safe original filenames.
  ZIP path traversal, symlinks, special files, case-insensitive duplicate paths,
  encrypted members, and unsafe Windows paths are rejected. Limits are 2,000
  members, 50 MiB per file and 250 MiB expanded per ZIP; violations fail the job,
  not silently discard files. Submitted programs are not run on the host;
  only approved CAD is evaluated in the renderer's isolated WASM filesystem.
- Users can submit PRs against those `editable/` files in the contribution repo.
  Keep the original archive and checksum files immutable. Rerunning an import
  never overwrites existing editable-file or README changes. Merged contribution
  PRs are not automatically republished; request maintainer review/publication.
- Before either repository push, a checksum-pinned Gitleaks scan checks the
  gallery catalog, all imported website panel files, and contribution backups,
  including original uploads and exploded editable files. It uses the default
  detection rules, scans archives up to three levels and encoded content up to
  five levels, and ignores repository allowlists and inline suppression comments.
  Findings, scanner failures, and reported read/archive errors stop publication
  and leave issues open. Scans run before CAD rendering and again on final
  publication files. Scanner output is withheld from CI logs; investigate
  locally with full redaction. Detection is not a guarantee that every possible
  secret or private detail is recognized: reviewers must still inspect the
  submission and its attachments. Ignored build output and Git credential
  configuration are not scan targets.
- CI runs importer tests, gallery-hook tests, and a strict documentation build
  before committing. It explicitly dispatches the abbreviated Pages validation
  and deployment workflow because `GITHUB_TOKEN` pushes do not trigger it.
  The manual job waits up to 90 minutes for its uniquely identified deployment,
  verifies that it ran the committed website SHA, and only then closes the
  imported issues as completed. Failed/cancelled/timed-out deployments leave
  issues open; rerun the manual job to retry. An empty selection does not deploy.
- Immediately before closure, CI verifies backups and rechecks approval, issue
  contents, timestamps and all comments. Changes during publication cause an
  explicit failure, leaving affected issues open for review. Closure API failures
  also fail the job; already closed issues are safe on retry. Closing multiple
  issues is not transactional, so an API failure can leave some completed and
  the remainder open; the next manual run selects only those still open.

Changing moderation labels stops future imports; it does not erase previously
published archives. To retract an already-published submission, remove its
gallery entry and panel directory in a reviewed main-repository change and
deploy it. Git history and previously downloaded copies cannot be recalled.
Do not approve sensitive, unlicensed, rejected, or NSFW material.

### Local validation

```bash
npm run test:submissions
npm run test:panel-covers
python -m mkdocs build --strict
```

The cover test requires the existing npm dependencies, Playwright Chromium and
the pinned runtime (`npm ci`, `npx playwright install chromium`,
`npm run thumbnails:setup`).

For a real local import, set `GITHUB_TOKEN` without placing it in shell history,
then run `python .github/scripts/import_approved_panels.py --issue <number>`.
Omit `--issue` to select all open approved issues. The importer alone writes local
website files but does not commit, deploy or close the source issue.
Leave `CONTRIB_TOKEN` unset to avoid modifying contribution issues during local
validation: providing it enables the same automatic incomplete-label/comment
feedback as CI in the importer, backup command and cover generator.
The workflow uses a temporary selection manifest to back up and close exactly
those selected issues, including unchanged imports retried after a failure.
To generate covers locally, give the importer `--manifest <path>`, then run
`python .github/scripts/generate_panel_covers.py --manifest <path>` before
validating or publishing the imported files. Use the same Node/browser/runtime
setup as the cover test; the importer alone does not generate covers.

## Workflow: Process Legacy Panel Submission

The automation below is retained only for existing submission issues in the
main repository. It does not read or close issues in `makerpanel_contrib`.
Do not pass a contribution-repository issue number to it.

**File**: `workflows/process-panel.yml`

### Purpose

Automates the process of adding a panel to the gallery from a GitHub issue created using the "Submit a Panel Design" template.

### How to Use

1. **Identify an existing panel issue** in the main repository
   - Legacy submissions used the `new-panel` label and the former "Submit a Panel Design" template

2. **Maintainer reviews the submission**
   - Check that all required information is provided
   - Verify images are present and appropriate
   - Ensure the design meets specification requirements

3. **Run the workflow**
   - Go to [Actions → Process Legacy Panel Submission](https://github.com/Ranch-Hand-Robotics/makerpanel/actions/workflows/process-panel.yml)
   - Click "Run workflow"
   - Enter the issue number
   - Click "Run workflow"

4. **Automated processing**
   The workflow will:
   - ✅ Fetch the issue data
   - ✅ Parse all form fields
   - ✅ Download thumbnail and additional images
   - ✅ Create panel directory: `docs/panels/{panel-slug}/`
   - ✅ Generate panel markdown file: `docs/panels/{panel-slug}/index.md`
   - ✅ Save images to: `docs/panels/{panel-slug}/images/`
   - ✅ Upsert panel metadata in `docs/gallery.json`
   - ✅ Commit and push changes
   - ✅ Trigger the deployment workflow
   - ✅ Comment on the issue with success message
   - ✅ Close and label the issue as `processed`

### What Gets Created

For a panel named "Dual Potentiometer Control", the workflow creates:

```
docs/panels/dual-potentiometer-control/
├── index.md              # Panel detail page
└── images/
    ├── thumb.png         # Thumbnail from issue
    ├── image-1.png       # Additional photos
    ├── image-2.png
    └── ...
```

### Manual Steps (if needed)

The workflow handles most tasks automatically, but you may want to:

1. **Review generated files** before they go live
   - Check `docs/panels/{panel-slug}/index.md` for formatting
   - Verify images downloaded correctly

2. **Review gallery.json update**
   - Confirm `docs/gallery.json` has the expected panel metadata
   - Verify category, thumbnail path, and panel URL are correct

3. **Handle edge cases**
   - Custom categories not in the standard list
   - Special formatting requirements
   - Large image files that need optimization

### Script: process_panel_issue.py

**File**: `scripts/process_panel_issue.py`

The Python script that does the heavy lifting:

- Fetches issue data from GitHub API
- Parses the issue form body
- Extracts images URLs and downloads them
- Generates panel markdown from template
- Creates proper directory structure
- Posts status comments to the issue

**Usage** (manual):
```bash
python .github/scripts/process_panel_issue.py <issue_number>
```

### Environment Variables

The script uses these environment variables:

- `GITHUB_TOKEN` - GitHub API token (provided by workflow)
- `GITHUB_REPOSITORY` - Repository name (provided by workflow)
- `GITHUB_REPOSITORY_OWNER` - Repository owner (provided by workflow)

### Troubleshooting

**Issue not processed**
- Verify the issue has the `new-panel` label
- Check that all required fields are filled in
- Review workflow logs in Actions tab

**Images not downloading**
- Ensure images were uploaded to the issue (not linked externally)
- Check image URLs are in markdown format: `![alt](url)`

**Gallery not updating**
- Verify `docs/gallery.json` was updated
- Check gallery browser console for JSON loading errors

**Deployment not triggered**
- Verify the deploy workflow has `workflow_dispatch` enabled
- Check permissions in workflow file

### Testing Locally

To test the script locally, enter the token at the prompt so it is not stored in
your shell history:

```bash
# Install dependencies
pip install requests

# Set environment variables
read -rsp "GitHub token: " GITHUB_TOKEN && export GITHUB_TOKEN && echo
export GITHUB_REPOSITORY="Ranch-Hand-Robotics/makerpanel"
export GITHUB_REPOSITORY_OWNER="Ranch-Hand-Robotics"

# Run the script
python .github/scripts/process_panel_issue.py <issue_number>
```

### Future Enhancements

- [x] Move gallery rendering to `gallery.json` + client-side UI generation
- [ ] Add image optimization (compress/resize)
- [ ] Validate specification compliance automatically
- [ ] Generate preview comment with rendered panel page
- [ ] Support for multiple panel submissions in one issue
- [ ] Automated tests for the processing script

## Contributing

Improvements to the automation workflow are welcome! Please test thoroughly before submitting PRs that modify the processing logic.

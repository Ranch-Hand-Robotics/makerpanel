<!--
Copyright (c) 2026 Ranch Hand Robotics, LLC.
SPDX-License-Identifier: MIT
-->

# Makerpanel AI Coding Instructions

## Project Overview

**Makerpanel** is an open specification and gallery for modular maker panels. It's a documentation-driven project (not a code library) that defines technical standards for hardware panel design compatible with standard T-slot rails—similar to Eurotrack synthesizer modules but generalized for maker applications.

**Key Architecture**:
- **MkDocs-based documentation**: All content is Markdown in the `docs/` folder
- **CI/CD pipeline**: GitHub Actions automatically builds and deploys to GitHub Pages on main branch push
- **Modular content structure**: Specification, gallery, contributing guide, and individual panel pages
- **Community-driven gallery**: User-submitted panel designs with standardized template format

## Critical Developer Workflows

### Documentation Build & Deployment

```bash
# Local preview (development)
mkdocs serve  # Runs at http://localhost:8000

# Production build
mkdocs build  # Generates static site in ./site/

# Dependencies installed via pip (see requirements.txt)
```

**Important**: The `deploy.yml` workflow automatically triggers on push to `main`. Any documentation changes must be validated locally first to avoid broken deployments.

- Keep CI tests abbreviated (`npm run test:ci`); keep the production site build and deployment. Run the full suites locally before check-in, including the slow Photo to panel browser test. See the [maintainer commands](README.md).
- Keep the public README user-facing. Put internal workflows and commands in the maintainer guide or these instructions. Keep them brief and remove superseded scripts, wrappers, and workflows when replacing them.

### Adding Panel Designs to Gallery

- Third-party submissions go through the [contribution form](https://github.com/ranch-hand-robotics/makerpanel_contrib/issues/new?template=submit-panel.yml), not through the specification repo.
- The gallery reads `docs/gallery.json`. The importer writes catalog entries and selected assets; do not hand-add cards to `docs/gallery.md`.

### Content Validation

- MkDocs config uses `strict: true` mode—all Markdown must be valid or build fails
- Navigation must be defined in `mkdocs.yml`—missing references prevent deployment

## Project-Specific Conventions

### Specification & Standards

The **Makerpanel Specification** defines universal mechanical/electrical standards:

- **Width in HP units**: 1 HP = 5.08 mm (common sizes: 4, 6, 8, 12, 16, 20, 24 HP)
- **Height**: U x 44.45 mm; 3U (133.35 mm) standard or 1U (44.45 mm) compact
- **Depth limit**: 60 mm max from front surface
- **Mounting**: MakerRail slots have 6.9 mm openings and 3 mm ribs; reference panels use 3.5 mm M3 holes inset 5.5 mm on 11 mm rails. Match nut bodies and threads; there is no fixed 25 mm mounting grid.
- **Compliance checklist** in spec must be verified for all submissions

### Gallery Organization

Gallery cards and category filters are driven by the catalog in `docs/gallery.json`.

### Documentation Markdown Extensions

The project uses specific MkDocs extensions (see `mkdocs.yml`):
- `pymdownx.tabbed`: Category tabs in gallery
- `pymdownx.superfences`: Code blocks
- `pymdownx.highlight`: Syntax highlighting
- `tables`: Markdown tables for BOMs and specs
- `toc`: Table of contents with permalink generation

## Integration Points & Dependencies

### External Resources

- **GitHub Pages**: Deployment target; workflows publish to GitHub Pages environment
- **Material for MkDocs**: Referenced in docs but replaced with `readthedocs` theme in current config
- **Panel submission workflow**: Supports both pull requests (Git) and GitHub Issues for non-technical contributors

### File Dependencies

```
mkdocs.yml  ← Central config; defines nav, theme, markdown_extensions, strict mode
docs/index.md  ← Home page; links to spec, gallery, contributing
docs/specification.md  ← Defines all compliance standards; referenced by contributing guide
docs/gallery.md  ← Gallery page that displays the catalog
docs/gallery.json  ← Gallery catalog
docs/contrib/{panel-name}/  ← Imported cover, entry SCAD and SVG
.github/workflows/deploy.yml  ← Auto-deployment; triggers on main push
```

### Build Strictness & Validation

- Any broken internal link or missing navigation entry fails the build in CI
- Verify new panels appear in the catalog and that their links and assets resolve.
- Image references must resolve or build fails

## Key Files for AI Agents

| File | Purpose |
|------|---------|
| [mkdocs.yml](../mkdocs.yml) | Build config; defines nav, theme, extensions, strict mode |
| [docs/specification.md](../docs/specification.md) | Master reference for all technical standards; **read before approving panel designs** |
| [makerpanel_contrib submission form](https://github.com/ranch-hand-robotics/makerpanel_contrib/issues/new?template=submit-panel.yml) | Third-party panel submission template for the website gallery |
| [docs/gallery.md](../docs/gallery.md) | Gallery index; shows current panel count and categories |
| [examples/joystick/README.md](../examples/joystick/README.md) | Example panel with gallery metadata and assembly details |
| [workflows/deploy.yml](workflows/deploy.yml) | CI/CD pipeline; understand for release coordination |

## Common Tasks & Patterns

### Reviewing a Panel Submission

1. **Verify specification compliance** using the checklist in [docs/specification.md](../docs/specification.md)
2. Verify required form fields, licenses, and consent. Finalize editorial changes, including the panel name, before applying `approved`.
3. Use an uploaded finished-panel cover or render a cover locally from the attached OpenSCAD design. The trace preview is not a gallery cover.
4. Review the catalog entry and asset links. Run `npm run customizer:build` and `mkdocs build --strict` before pushing.

### Adding New Specification Sections

- Update `docs/specification.md` with clear rationale
- Include concrete examples or reference designs
- Verify related docs (e.g., `contributing.md`) still make sense
- Test build; reference changes often break existing panels

### Local Contribution Import and Moderation

- Keep one importer: `npm run panels:import` (or `npm run panels:import -- --issue <number>`). Use the existing `gh` login for GitHub API calls and issue updates; give a clear login instruction if signed out. Do not put approved contribution ingestion back in Actions. `process-panel.yml` is only for legacy issues in this repository.
- Remove blocking labels (`pending`, `incomplete`, `rejected`, `nsfw`), then apply `approved` last. The importer writes to the local MakerPanel checkout and closes only unchanged approved issues. It does not stage, commit, push, wait for deployment, or roll back. The maintainer reviews and pushes manually. Gitleaks is opt-in, not required. Run `npm run test:submissions` to test without touching live issues.
- Keep original uploads on the issue. Extract ZIPs only into ignored scratch space; do not write to the contribution checkout. Publish only the cover and, for customizable submissions, the processed top-level SCAD and its passive SVG. Do not generate detail pages, manifests, or GitHub snapshots for new imports.
- Resolve includes to canonical MakerPanel and Photo to panel libraries from this repository. The website build packages them at the customizer's same-origin web endpoint. Do not use library copies from a submission.
- Use one stable slug for each contribution's catalog entry, `docs/contrib/<slug>` folder, and customizer URL. Derive it from the sanitized approved panel name and add `-2`, `-3`, etc. only for collisions. Match reimports by source repository and issue number, not by title. Gallery cards open the web customizer for SCAD contributions and the original issue for cover-only listings.
- Keep one required publication checkbox for listing publication, archiving, and editorial consent; keep the design license separate. The importer checks that the box is marked, not that the wording matches the latest form. Review the actual terms before approving; request clarification if they do not cover the planned use.
- Editorial changes are allowed before import and after acceptance, within the agreement's limits on misrepresentation, attribution, licenses, and design files. The agreement limits remedies only for authorized edits and preserves non-waivable rights.
- Link the [takedown form](https://github.com/ranch-hand-robotics/makerpanel_contrib/issues/new?template=takedown-request.yml) from the submission note and contribution README. Accept removal requests at any time and promise review, not a timeline or automatic removal. Reject suspected illegal material and report it to GitHub and, where appropriate or legally required, to relevant authorities.

### Photo to Panel Downloads

- Keep the traced SVG inside the ZIPs; do not add a separate SVG download button to the customizer. Do not include the original photo.
- **Download your design** saves the design ZIP; **Share your design** only opens the prefilled GitHub form. Keep the manual step visible: attach the ZIP under **Design attachments** and wait for the upload before submitting. GitHub issue links cannot upload files.

## Architecture Rationale

This is intentionally a **documentation project, not a software library**:
- Makerpanel is a *specification standard*, not code to be installed
- MkDocs chosen for simplicity, visibility, and ease of community contribution
- Panel designs are *example implementations*, not enforced
- Flexibility explicitly encouraged (custom heights, integrated systems, powered rails)—documentation reflects this

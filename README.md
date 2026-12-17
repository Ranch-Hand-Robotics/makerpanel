<!-- Copyright (c) 2025 Ranch Hand Robotics, LLC. All rights reserved. Licensed under MIT License. -->

# Makerpanel

**Specification and Gallery of Maker Panels**

![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)

## Overview

Makerpanel is an open specification for modular control panels designed for makers, DIY enthusiasts, and electronics projects. Based on the Eurotrack synthesizer standard but adapted with **T-slot compatible rails** for universal mounting, Makerpanel provides a flexible framework for building custom control interfaces.

## Features

- **Universal Mounting System**: Uses standard T-slot rails with M5/M6 twist nuts for universal mounting
- **Modular Design**: Mix and match panels for your specific needs
- **Community Driven**: Open specification allowing anyone to design and share panels
- **Gallery of Designs**: Browse and download community-contributed panel designs

For a printable open-top enclosure with internal tiers and an integrated
MakerRail rim, start with the
[MakerStack Control Box](examples/makerstack_control_box/README.md).

## Documentation

Visit our [documentation site](https://makerpanel.tech/) for:

- **[Specification](https://makerpanel.tech/specification.html)**: Detailed technical specifications for designing Makerpanel-compatible panels
- **[Gallery](https://makerpanel.tech/gallery.html)**: Browse community-contributed panel designs
- **[Contributing](https://github.com/ranch-hand-robotics/makerpanel_contrib/issues/new?template=submit-panel.yml)**: Submit your panel design for gallery review in the contribution repository

## Quick Start

### Viewing the Documentation

The website uses MkDocs as a static publishing engine with a fully custom
HTML/CSS theme. No frontend framework or JavaScript bundler is required.

To view the documentation locally:

```bash
# Install dependencies
python -m pip install -r requirements.txt
npm ci
npm run customizer:build

# Serve locally
npm run dev

# Build static site
python -m mkdocs build --strict
```

Open the local address printed by MkDocs (normally `http://127.0.0.1:8000`).
`npm run dev` builds the site, serves it with live reload, and watches the
documentation and custom theme. It uses the Python dependencies installed
above; thumbnail generation remains a separate step. Pass server options with
`npm run dev -- --dev-addr 127.0.0.1:8001` to use a different port.

### Working on the website

- `theme/main.html`: shared navigation, footer, and documentation layout.
    Navigation links remain visible at all screen sizes and wrap on narrow screens.
- `theme/home.html`: editorial homepage; metadata lives in `docs/index.md`.
- `theme/assembly.svg`: original, illustrative hardware assembly, not a CAD
    drawing. Its exploded view is enhanced by `docs/js/site.js`.
- `docs/css/site.css`: responsive site styles, including reduced-motion rules.
- `docs/css/theme.css` and `docs/js/theme.js`: system-aware light/dark colors
    and a sun/moon toggle. Explicit choices persist in browser storage; without
    JavaScript, the palette follows the operating system.
- `docs/gallery.md` and `docs/js/gallery.js`: searchable gallery. Filters can be
    shared using `?q=keyboard`, `?category=Digital%20I%2FO`, and `?sort=width`.
- `docs/customizer.md` and `docs/js/customizer.js`: themed OpenSCAD parameter
    controls, 3D preview, and browser-only STL/SVG ZIP downloads. OpenSCAD gallery
    cards navigate here; the source-file link remains available.
- `.github/hooks.py`: existing build hook synchronizes the gallery catalog
    from `examples/`; a build can update `docs/gallery.json`.

Run the catalog, theme, and thumbnail unit tests with `npm test`
(Node.js 22 or newer). Before publishing, also run the strict build and check
desktop/mobile navigation, the exploded view, gallery filters, and docs links.
The home page and documentation work without JavaScript; the gallery includes
a direct source-directory fallback. Generated `site/` files are not committed.

### Example gallery metadata

Add YAML front matter at the very beginning of `examples/<name>/README.md`
(before the heading or any comments). For example:

```yaml
---
title: Trackball Panel
category: Digital I/O
description: >-
    Panel for an underside-mounted meishi trackball, with a rectangular
    access opening and four module mounting points.
contributor: Ranch Hand Robotics
---
```

- Supported fields: `title`, `description`, `category`, `contributor`,
    `horizontalPitch`, `verticalUnits`, `manufacturingNote`, `otherItemsNeeded`,
    and `gallery`. All are optional.
- Set `gallery: false` to keep an example's source in the repository without
    listing it in the website gallery or packaging it as a customizer model.
    Omit this field or set it to `true` to include the example. The value must
    be a YAML boolean. Catalog sync removes previously published entries for
    excluded examples; thumbnail generation removes their generated previews.
- Text fields must be strings. Use `>-` for a folded multiline description;
    descriptions are plain text, not rendered Markdown.
- HP/U values must be positive YAML numbers, not quoted strings. Omit them
    to keep existing defaults or automatic SCAD dimension discovery.
- `manufacturingNote` is an optional plain-text fabrication warning displayed
    above the download choices and on the gallery card. For example:
    `manufacturingNote: Laser-cut only; not suitable for 3D printing.`
    It is advisory and does not disable export formats. Omit it to show no warning.
    The same field can be added directly to third-party entries in
    `docs/gallery.json`, including designs that link to external source files
    or sellers rather than the browser customizer.
- `otherItemsNeeded` is a list of purchase items shown below the panel preview
    in the customizer. Each item requires `name` and an absolute HTTP(S) `url`;
    optional `quantity` must be a positive integer and `notes` must be plain text.
    Optional `when` maps customizer parameter names to exact string, boolean,
    or numeric values. All conditions must match to show the item; items without
    conditions always appear. The list updates with parameter changes and resets.
    Links open in a new tab and carry `sponsored`, `noopener`, and `noreferrer`.
    A visible disclosure explains that Ranch Hand Robotics may earn affiliate
    commissions through MakerPanel.tech at no additional cost to the buyer.
    Omit the list or set it to `[]` to remove panel-specific items.
- All required purchase items, including mounting hardware, must be listed
    independently in each example's `otherItemsNeeded` front matter. No screws,
    nuts, or other hardware are inferred from the part selector or added from
    shared defaults. Omit the list or use `[]` to hide the section entirely.
    Check rail-profile compatibility, screw length, and head fit before ordering.
    Clamshell fasteners remain panel-specific; a self-tapping screw is not a
    substitute for a modeled through-bolt and nut connection.
- README values override the built-in metadata in `.github/hooks.py`.
    Missing, null, or blank text fields retain the defaults. Examples without
    front matter continue working unchanged; ordinary README prose is not parsed.
- Only the example's root README is read (filename case is ignored). Other
    front matter keys are ignored, so unrelated README metadata is allowed.
- Malformed YAML or invalid supported values fail the build with the README
    path in the error, rather than silently publishing an incorrect catalog.

Run `npm run catalog` after editing metadata, or build the website; both
extract it into `docs/gallery.json`. Do not hand-edit generated example entries.
Thumbnail/source selection remains in `thumbnails.config.json`; README metadata
does not change CAD geometry or thumbnail rendering settings.

Example purchase-item metadata:

```yaml
otherItemsNeeded:
  - name: SaiDian 4-axis joystick potentiometer
    url: https://link.amazon/B0fko0yZH
    notes: Order one per joystick opening. Verify dimensions before assembly.
```

Example configuration-dependent item:

```yaml
otherItemsNeeded:
  - name: Elgato Stream Deck Module (6 keys)
    url: https://www.elgato.com/us/en/p/stream-deck-module-6-keys
    quantity: 1
    when:
      module_type: 6_key
```

### Browser customizer

Run `npm run customizer:build` before MkDocs preview or a standalone strict
build, and again after changing model sources or dependencies. This packages
pinned npm runtime assets and each local gallery model's includes and imported
assets into ignored `docs/generated/customizer/` files. No sibling checkout,
CDN, API, or payment service is required. Submodules must be initialized.
`npm run build` and the deployment workflow include this step.

Part selectors come from the catalog's source-derived `scadParts`. Users select
parts and can change STL/SVG format individually. `_2d`, `_laser`, and matching
catalog SVG assets default to SVG; assemblies and previews start unchecked.
Parameter comments are used as control labels, with readable names when no
comment exists. String option lists, including single-option lists, are dropdowns.
Parameter edits automatically rerender after a short typing delay; the preview
shows a wait cursor and progress overlay while working, without an extra status
header that shifts the display. Update preview remains available for manual
retries; errors and download progress remain visible.
Every example also exposes a filament-color dropdown. The name-to-hex mapping
is shared in `makerpanel/common.scad` and packaged into the browser model.
The 3D preview uses that color independently of the site theme; exported STL
geometry is uncolored, with the selection recorded in `parameters.json`.
The parameters scroll inside the fixed-height "Shape your design" box beside
the preview (below it on narrow screens). Its border and heading stay fixed.
Wheel scrolling over the controls stays inside that area,
including at its boundaries. Tab into the customizer to scroll it with Page Up
and Page Down; scrolling elsewhere moves the page.
Reset view, Update preview, and Reset parameters share an untitled box below
the preview, matching its width, with instructions beneath the buttons.
Downloads sit alongside it below the parameters. The fixed-height, scrolling
"Other items needed" panel sits below the view controls, bottom-aligned with
the Downloads and Cart box. Spacing between the view controls and hardware
stays consistent even with long download lists. On narrow screens, these boxes stack.
The manufacturing worker uses full CSG rendering rather than OpenSCAD preview
mode, rejects compiler errors, and creates no download if any selected part
fails. Each render has a five-minute timeout. 2D profiles preview as SVG;
3D parts have an interactive camera. Wheel and trackpad pinch gestures over the
3D preview zoom the model without scrolling or zooming the page; browser gestures
outside the preview retain their normal behavior.
ZIPs include `parameters.json` for reproducibility
and `ATTRIBUTION.txt` with the design's source link, original README, and relevant
source/dependency license notices. Preserve these notices when sharing exports;
individual designs may have different licenses from the shared MakerPanel library.

The customizer redistributes Ranch Hand Robotics' OpenSCAD WASM build under GPL-2.0-or-later, separately
from MakerPanel's MIT license. The page links to the bundled OpenSCAD license
and the [Ranch Hand Robotics runtime source](https://github.com/Ranch-Hand-Robotics/openscad-wasm).

Run `npm run test:customizer:browser` (after installing Playwright Chromium)
to verify real WASM previews, local dependencies, a mixed STL/SVG ZIP, exported
dimensions, parameter snapshots, mobile layout, and theme switching.
Run `npm run test:customizer:scroll` for focused desktop/mobile wheel and
keyboard scrolling checks without rendering models or building runtime assets.

`npm test` includes the metadata tests and requires the Python dependencies
from `requirements.txt`. Run only these tests with `npm run test:metadata`.

### Photo to panel

Open **Create panel → Start with a photo** for three connected stage tabs
(arrow keys, Home and End also select available stages):

1. Enter the approximate object width and height and select Letter or A4 paper.
   Print the matching ArUco target if needed; the tool minimizes sheets by
   preferring landscape and switching to portrait only when it saves sheets.
2. Choose a PNG or JPG photo (or use direct camera capture on mobile), adjust the threshold
   and trace, and check its measured dimensions.
   Marker disagreement above 1.2 mm now produces an approximate-calibration warning
   rather than blocking the trace; errors above 5 mm remain blocked. An overhead
   photo can still have paper, printing, lens or marker-detection inconsistencies.
   Manually measure and correct the outline before confirming it.
3. Open the 3D OpenSCAD customizer with the standalone photo-fit clamshell and
   your SVG-shaped cavity already loaded. Set **Object thickness** to the
   measured depth (8 mm is only a starting value), and adjust **Upper lip
   overlap** to retain the object without covering controls. HP and U default
   to the next whole sizes that fit the shell, retainer and rail strips.
   Sizing checks the actual rear retainer and fastener footprint, not rail
   strips around all four upper-shell edges: a 153.25 × 60 mm trace at zero
   tilt fits 35 HP × 2U with the default clearance in either mounting mode.
   Tilt starts at zero. **Above MakerPanel only** keeps the assembled back at
   Z=0 and uses screws from underneath into blind pilots, leaving the mounting
   bosses closed on top. Choose screw lengths that cannot bottom out in the
   6 mm pilots. **Show traced object** adds a debug reference excluded from STL exports.
   The embedded customizer expands with its content, leaving only the main page
   and parameter controls to scroll. **Download Parts** renders every printable
   part from the part selector (`makerpanel` and `bottom`) into one ZIP as separate
   STLs, with settings and attribution; assembly/debug views are excluded.
   The ZIP also includes editable `photo-fit.scad` with the current settings
   already set, `traced-object.svg`, and all required SCAD dependencies.
   Extract the full ZIP to edit it in desktop OpenSCAD; no preset loading is needed.
   **Print bed size** defaults to 300 x 300 mm. Oversized parts use the shared
   MakerStack sliding-dovetail masks and export as individually bed-sized tiles;
   empty cells in the opening are omitted. Dovetail clearance defaults to
   0.15 mm per side. Test the prototype joints and qualify retention against
   Z-axis sliding before loading the panel.
   Project data stays in the current browser tab.

Photo to panel is a top-level web feature, not a gallery example.
Its SVG-only geometry lives in [`features/photo-fit/clamshell.scad`](features/photo-fit/clamshell.scad)
and [`features/photo-fit/tiles.scad`](features/photo-fit/tiles.scad); the browser
workflow lives in `docs/js/photo-fit*.mjs` and `docs/js/photo-fit.js`.
`scripts/build-customizer.mjs` packages the feature geometry independently of
the gallery. Both ZIP types include `photo-fit-clamshell.scad` and
`photo-fit-tiles.scad`, plus the shared MakerPanel libraries, with no monitor
template, monitor presets or example dependency.

Photo tracing and interactive rendering stay on-device. Choose **Share on MakerPanel.tech** to open
the **Submit a Panel Design** GitHub issue template directly in a new tab, prefilled with
the customizer settings. Enter **Panel Name** and an optional purchase link
in that issue form, not on the customizer page. The Share button's tooltip explains
the handoff.
Sharing also downloads a ZIP containing the SVG, an 800 × 800 PNG preview of the
SVG, editable SCAD, library attribution and current settings. Attach the ZIP
manually before submitting; optionally attach its extracted `svg-preview.png`
under **Design attachments** as a reference trace. GitHub new-issue links cannot
upload attachments. Supply a finished-panel **Cover image** if desired;
otherwise ingestion CI renders an 800×520 PNG from the OpenSCAD assembly, not
the raw SVG or trace preview. Missing or unrenderable CAD without a cover stops
publication. The original photograph is never included.
Submissions require a design license and maintainer review before gallery inclusion.

After `npm run customizer:build` and `python -m mkdocs build --strict`, run
`npm run test:photo-fit:browser` to verify stage navigation, target PDFs, live
tracing, mobile capture, SVG customizer rendering, STL downloads and sharing
handoff in Playwright Chromium.
This slow browser suite is manual-only; the deployment workflow does not run it.

### Generate gallery thumbnails

Thumbnail generation uses the Ranch Hand Robotics OpenSCAD WASM build, not
desktop OpenSCAD. Install Node.js 22+, the Python requirements above, and check
out submodules (`git submodule update --init --recursive`). Then run:

1. `npm ci`
2. `npx playwright install chromium` (Linux CI also needs `--with-deps`)
3. `npm run thumbnails:setup` downloads the checksum-pinned WASM release in
    `thumbnails.config.json`.
4. `npm run thumbnails` syncs the catalog through the existing MkDocs hook and
    generates both light and dark 800×520 PNGs.
5. `npm run dev` previews the result, or `npm run build` generates
    thumbnails and builds the strict production site.

The deployment build job uses Ubuntu 24.04, supported by the pinned Playwright
version. Keep this runner explicit: `ubuntu-latest` can move to an unsupported OS.

To use your own WASM build instead of downloading one, pass its directory:
`npm run thumbnails -- --wasm-dir ../babylon_ros/openscad-wasm-build/build`.
It must contain `openscad.js`, `openscad.wasm.js`, `openscad.wasm`, and
`openscad.fonts.js`. No environment variables or desktop OpenSCAD are required.
Use `--slug rail_panel` to regenerate one entry, or `--force` to bypass caching.
CLI options belong to `npm run thumbnails`, not `npm run build`.

**Source precedence**, configured per slug in `thumbnails.config.json`:

- An explicit `image` (repository-relative path) takes precedence. Existing
  non-placeholder `thumbnail` paths in `gallery.json` are also honored; local
  paths there are relative to `docs/`. Remote image URLs remain external and
  are not downloaded by the generator.
- Otherwise `scadFile` overrides the catalog's SCAD source. The generator
  preserves relative SVG/DXF imports and includes from `makerpanel/`,
  `examples/`, and `docs/panels/` in an isolated virtual filesystem.
- Optional `parameters` supplies scalar OpenSCAD `-D` overrides (for example,
  `{"part":"panel"}`); `module` calls a named no-argument module for files
  without a top-level object. `camera` sets a three-number viewing direction.
  CAD sources must be local, reviewed files; remote SCAD is not executed.

Uploaded images retain their colors and are fitted onto theme-matched
backgrounds. CAD is compiled to STL and rendered with a consistent lime material,
intentionally overriding **all** source colors rather than altering SCAD files.
These are design previews, not material or manufacturing guarantees.

The gallery reads `docs/images/panels/generated/manifest.json` and switches
image variants with the sun/moon control. The separate manifest survives MkDocs
catalog synchronization. Ordinary MkDocs builds never invoke CAD; without a
generated manifest the gallery uses supplied images or honest placeholders.

Source/assets, configuration, generator code, dependency lockfile, and WASM
bytes are fingerprinted. Unchanged previews are reused. Outputs and caches are
ignored by Git and generated in CI before the final MkDocs build. Errors are
recorded in `.cache/thumbnails/report.json`; missing inputs, empty geometry,
or timed-out renders fail the command instead of silently publishing success.
The Pages workflow validates pull requests targeting main, main pushes and
manual dispatches. Validation runs the full unit suite, thumbnail generation,
strict site build, shared customizer/scroll browser tests and photo-to-panel
browser tests. Thumbnail diagnostics and photo-workflow screenshots are uploaded
as workflow artifacts. The photo integration test renders and exports actual parts;
its 15-minute timeout allows headroom for slower CI runners. Build jobs have
read-only repository permissions; only a
successful non-PR run on main can upload the Pages site and deploy with Pages
permissions. PR updates cancel older validation runs without canceling production
deployments. Panel-submission processing delegates generation to that
deployment workflow. To update the pinned WASM release, update both its URL
and SHA-256, then rerun `npm run thumbnails:setup`.

### Contributing

We welcome contributions!

- **[Submit your panel design](https://github.com/ranch-hand-robotics/makerpanel_contrib/issues/new?template=submit-panel.yml)** — gallery submissions go to the contribution repository; no Git required!
- Report bugs or suggest features
- Improve the specification or documentation

Gallery submissions start as `pending` (awaiting review); `incomplete` means more
information is needed from the submitter. A reviewer removes blocking labels
(`pending`, `incomplete`, `rejected`, `nsfw`) and applies `approved` last. Manually
run **Import Approved Gallery Panels** to import open approved issues, back up
their original data and exploded editable designs in the contribution repo,
and validate and deploy the gallery. Issues close only after backup and website
deployment succeed. Later issue edits need reapproval; previous revisions remain.

Contributors specify their design license, listing-content license or permission,
creator attribution, and publication permission. These terms follow the panel
into the gallery and archives; the repository's MIT license does not override
third-party licenses. Commercial listing-only submissions need not release
design files. See the [contribution licensing policy](https://github.com/ranch-hand-robotics/makerpanel_contrib#licensing-and-publication-permission).

See our [submission and CI guide](.github/README.md) for setup and details.

## Project Structure

```
makerpanel/
├── docs/                  # MkDocs documentation source
│   ├── index.md          # Home page
│   ├── specification.md  # Technical specification
│   ├── gallery.md        # Panel gallery
│   ├── contributing.md   # Contributing guide
│   ├── panels/           # Individual panel detail pages
│   │   ├── pot-panel.md
│   │   ├── led-panel.md
│   │   └── usb-panel.md
│   └── images/           # Images and thumbnails
│       └── panels/
├── mkdocs.yml            # MkDocs configuration
└── .github/
    └── workflows/
        └── deploy.yml    # GitHub Pages deployment workflow
```

## License

Ranch Hand Robotics' original repository tooling and documentation are licensed
under the [MIT License](LICENSE), unless otherwise noted. Third-party designs,
listing content, and bundled dependencies retain their stated licenses and
notices; gallery inclusion does not relicense them or grant reuse rights.

## Acknowledgments

Inspired by the Eurotrack synthesizer module standard, reimagined for general maker applications.

---

**Maintained by**: [Ranch Hand Robotics](https://github.com/Ranch-Hand-Robotics)

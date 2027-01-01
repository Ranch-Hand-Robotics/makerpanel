<!--
Copyright (c) 2025-2026 Ranch Hand Robotics, LLC.
SPDX-License-Identifier: MIT
-->


# Makerpanel

**Specification and Gallery of Maker Panels**

![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)

## Overview

Makerpanel is an open specification for modular control panels designed for makers, DIY enthusiasts, and electronics projects. Inspired by the Eurotrack synthesizer standards but adapted with **T-slot compatible rails** for universal mounting, Makerpanel provides a flexible framework for building custom control interfaces and portable computing systems.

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

### Browser customizer

Open an OpenSCAD design from the [gallery](https://makerpanel.tech/gallery.html)
to customize it in your browser. Adjust parameters, inspect the preview, select
parts, and download a ZIP with STL or SVG files. Check any manufacturing warnings
and the **Other items needed** list before making or assembling a panel.

The filament-color selector changes the preview; exported STL geometry is uncolored.
ZIPs include `parameters.json` for reproducibility
and `ATTRIBUTION.txt` with the design's source link, original README, and relevant
source/dependency license notices. Preserve these notices when sharing exports;
individual designs may have different licenses from the shared MakerPanel library.

The customizer redistributes Ranch Hand Robotics' OpenSCAD WASM build under GPL-2.0-or-later, separately
from MakerPanel's MIT license. The page links to the bundled OpenSCAD license
and the [Ranch Hand Robotics runtime source](https://github.com/Ranch-Hand-Robotics/openscad-wasm).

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
   overlap** to retain the object without covering controls. Width adjusts in
   whole HP and height in half-U steps starting at 1U. Both default to the
   smallest sizes that fit the shell, retainer and rail strips.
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
otherwise the gallery cover is rendered from your OpenSCAD assembly, not
the raw SVG or trace preview. Provide renderable CAD or a cover image for
publication. The original photograph is never included.
Submissions require a design license and maintainer review before gallery inclusion.

## Contributing

We welcome contributions!

- **[Submit your panel design](https://github.com/ranch-hand-robotics/makerpanel_contrib/issues/new?template=submit-panel.yml)** — gallery submissions go to the contribution repository; no Git required!
- Report bugs or suggest features
- Improve the specification or documentation

Gallery submissions are reviewed before publication. You may be asked for more
information or revisions; changes to an approved submission require another review.

Contributors specify their design license, listing-content license or permission,
creator attribution, and publication permission. These terms follow the panel
into the gallery and archives; the repository's MIT license does not override
third-party licenses. Commercial listing-only submissions need not release
design files. See the [contribution licensing policy](https://github.com/ranch-hand-robotics/makerpanel_contrib#licensing-and-publication-permission).

## License

Ranch Hand Robotics' original designs, code, tooling, and documentation are
licensed under the [MIT License](LICENSE). Retain the copyright and license
notices in copies or substantial portions. Third-party designs,
listing content, and bundled dependencies retain their stated licenses and
notices; gallery inclusion does not relicense them or grant reuse rights.

## Acknowledgments

Inspired by the Eurotrack synthesizer module standard, reimagined for general maker applications.

---

**Maintained by**: [Ranch Hand Robotics](https://github.com/Ranch-Hand-Robotics)

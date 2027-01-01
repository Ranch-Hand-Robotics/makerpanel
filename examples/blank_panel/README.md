---
title: Blank Panel
category: Other
description: >-
  Blank MakerPanel with standard mounting holes and no component cutouts.
otherItemsNeeded:
  - name: M3 T Nuts
    url: https://link.amazon/B03Go05sK
    notes: For panel-to-rail mounting. Order one per rail mounting hole; verify nut fit in your rail.
  - name: M3-0.5x8mm Flat Head Screws
    url: https://link.amazon/B06CMNqVg
    notes: For panel-to-rail mounting. Order one per rail mounting hole; verify length and head fit for your panel and rail.
---
<!--
Copyright (c) 2026 Ranch Hand Robotics, LLC.
SPDX-License-Identifier: MIT
-->


# Blank Panel

[blank_panel.scad](blank_panel.scad) provides a general-purpose blank plate
with MakerPanel mounting holes, without component cutouts.

## Customization

- Select `part = "makerpanel"` for the 3D mounting/measuring panel,
  `panel_2d` for 2D export, or `assembly` for the preview.
- Set `horizontalPitch` and `verticalUnits` to fit the available space.
- Review `blank_panel_depth` for the intended panel material (default 3 mm).
- Use the design's flat or extruded geometry for cutting or printing.

The default remains 35 HP by 4U. Allow clearance for mounting hardware and
confirm panel stiffness for the chosen span and material.

## Presets

Open [blank_panel.scad](blank_panel.scad) and select a preset from the
Customizer. The matching [blank_panel.json](blank_panel.json) provides:

| Preset | Height (U) | Width (HP) |
| --- | --- | --- |
| `1Ux9HP` | 1 | 9 |
| `2Ux18HP` | 2 | 18 |
| `3Ux27HP` | 3 | 27 |
| `4Ux36HP` | 4 | 36 |

Each preset selects the 3D `makerpanel` output. Select `panel_2d` to export
the same profile as SVG/DXF, or `assembly` for a colored preview.

## Demonstration graphics

These one-off, transparent SVG overlays match the four preset footprints.
Each technical placard shows height in U and width in HP. Horizontal and
vertical dimension arrows annotate a proportional panel diagram, with
separate millimeter and inch measurements for each axis. The arrows measure
the diagram, not the artwork border. The index ticks above the diagram are
spaced exactly 1 HP apart at actual print size.

Near-white lettering and bright cyan, amber, lilac, or lime accents are
intended for printing on black tiles. The SVG background stays transparent.
Main linework is 2.25 times thicker than the initial arrow artwork, with
heavier accent-colored frame ends, colored index ticks, and filled mounting
dots in the diagram. The thinnest rule is about 0.46 mm on the smallest tile.

| Artwork | Size (mm, width x height) | Size (in, width x height) |
| --- | --- | --- |
| [1Ux9HP.svg](1Ux9HP.svg) | 45.72 x 44.45 | 1.800 x 1.750 |
| [2Ux18HP.svg](2Ux18HP.svg) | 91.44 x 88.90 | 3.600 x 3.500 |
| [3Ux27HP.svg](3Ux27HP.svg) | 137.16 x 133.35 | 5.400 x 5.250 |
| [4Ux36HP.svg](4Ux36HP.svg) | 182.88 x 177.80 | 7.200 x 7.000 |

Print at **100% / actual size**, with fit-to-page disabled. The SVG canvas
is the full panel footprint; align its edges with the matching blank.
The continuous outer colored line is the full-size cutting guide, not the
inset decorative frame. Cut along its **outside edge** for the listed
width and height. The line extends 0.5 mm inward from the canvas boundary.
Do not trim to the smaller diagram in the center.

Four accent-colored rings mark the actual 3.5 mm mounting holes, with their
centers 5.5 mm from each adjacent edge. Each has a centered crosshair with
5.5 mm arms tip-to-tip and a 0.5 mm stroke. These targets intentionally print
in the mounting areas; other artwork still leaves a 4 mm radius clear.
Apart from the cutting guide, the edge chamfer remains clear.
Lettering is outlined, so no fonts are required.

These are graphics and manual label-trimming guides, not changes to the
SCAD model or machine-cutting files. Use a printing process that can deposit
opaque white/light ink on black; an ordinary printer's unprinted white
areas will not show on black stock. If using a label sheet, cut or punch
the mounting holes separately.

## Cutting SVGs

These separate files contain only one closed rectangular outside contour
and four circular mounting-hole contours, without labels or crosshairs:

| Preset | Cutting file |
| --- | --- |
| `1Ux9HP` | [1Ux9HP_cut.svg](1Ux9HP_cut.svg) |
| `2Ux18HP` | [2Ux18HP_cut.svg](2Ux18HP_cut.svg) |
| `3Ux27HP` | [3Ux27HP_cut.svg](3Ux27HP_cut.svg) |
| `4Ux36HP` | [4Ux36HP_cut.svg](4Ux36HP_cut.svg) |

Dimensions match the preset sizes above. All four holes are nominally
3.5 mm in diameter, with centers inset 5.5 mm from each adjacent edge.
The outside corners are square, matching the `panel_2d` footprint.

Import at **1:1 in millimeters**. Use vector cutting on the **centerlines**
of the red contours, not a stroke-to-outline conversion. The 0.1 mm display
stroke does not represent kerf; set material-specific kerf compensation in
your cutting software. These files do not include the 3D panel's chamfer.
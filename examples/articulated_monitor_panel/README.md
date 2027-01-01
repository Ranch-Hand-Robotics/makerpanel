---
title: Articulated Monitor Panel
category: Monitor
description: >-
  Articulated monitor support with pivoting braces, paired hook racks,
  a folding VESA plate, and IsoGrid panel skins.
otherItemsNeeded:
  - name: 13.3-Inch OLED Portable Monitor Touchscreen
    url: https://link.amazon/B0feoe5II
    quantity: 1
    notes: Verify monitor dimensions, mounting-hole spacing, and manufacturer-approved screw length before assembly.
  - name: M3 T Nuts
    url: https://link.amazon/B03Go05sK
    notes: For panel-to-rail mounting. Order one per rail mounting hole; verify nut fit in your rail.
  - name: M3-0.5x8mm Flat Head Screws
    url: https://link.amazon/B06CMNqVg
    notes: For panel-to-rail mounting only, not the M4 pivots or docking bolts. Order one per rail mounting hole; verify length and head fit.
---
<!--
Copyright (c) 2026 Ranch Hand Robotics, LLC.
SPDX-License-Identifier: MIT
-->


# Articulated monitor panel

This is the articulated design formerly located in `examples/monitor_panel`.
The `monitor_panel` name is reserved for a future fixed monitor panel.
The rename does not change the geometry or existing export filenames.

The MakerPanel base carries paired hook racks and brace pivots. Two braces
connect it to the separate VESA plate. Select `dock_row = 0` to fold flat;
the last rack position uses `up_angle` (90 degrees by default). Unload the
monitor, lift rearward, then reseat both docking bolts to change position.

**Prototype, not load-rated.** Source checks do not establish strength,
creep resistance, stability, or safe carrying loads.

## Inputs and mounting

| Input | Default |
| --- | --- |
| `horizontalPitch` / `verticalUnits` | 35 HP / 2U |
| `panel_depth` / `face_thickness` | 4.2 / 4 mm |
| `monitor_width` / `monitor_height` / `monitor_depth` | 700 / 190 / 15 mm |
| `monitor_offset_x` / `monitor_offset_z` | 50 / 0 mm |
| `monitor_row_offset` | 90 mm from the monitor bottom along its back |
| `dock_row` / `rack_rows` | 0 / 4 |
| `up_angle` | 90 degrees |
| `show_monitor` / `show_hardware` | true / true |
| `base_isogrid` / `face_isogrid` | true / true |

Coordinates are **-Y front, +Y rear, +Z up**. The monitor mounting pattern
is a two-hole row with 75 mm center spacing and 4.5 mm through-bores.
Check that the monitor manufacturer permits this pattern and select
manufacturer-approved monitor screws.

The source specifies M4x20 pivot screws with locknuts and M4 docking bolts
with a default 40 mm under-head length. Do not clamp away the running
clearance; the docking bolts need a smooth bearing span through the racks.
Verify hardware fit, rail fastening, cable clearance, and printed joint
strength before loading.

## Exports and validation

Use [monitor.scad](monitor.scad) with these unchanged part selectors:

| `part` | Output |
| --- | --- |
| `assembly` | Posed base, VESA plate, braces, and optional previews |
| `makerpanel` | Standalone mounting base with hook racks and pivots |
| `vesa_panel` | Standalone VESA plate with tabs and folded-position feet |
| `brace` | Extruded brace |
| `brace_2d` | 2D brace profile |

Existing STL, GLB, and SVG files move with the design. The rename does not
regenerate them or certify that they match the current source; regenerate
manufacturing outputs with the intended settings before use.

From the repository root, run:

```sh
node --test examples/part-selectors.test.cjs tests/panel-chamfers.test.mjs
```

These are source-contract checks, not mesh certification or FEA. The retained
`fixed-mount.test.cjs` belongs to the previous fixed-angle revision and does
not validate this articulated model. Use the URDF editor's embedded OpenSCAD
renderer for visual verification, with the repository root in its library
search paths so the MakerPanel and IsoGrid includes resolve.

## MakerPanel compatibility

The library yields a 177.8 x 88.9 mm base at 35 HP/2U, with four 3.5 mm
panel bores. Choose compatible rail screws and nuts.
The [specification](../../docs/specification.md) and shared library use
`u_to_mm(u) = u * 44.45`, giving a 133.35 mm panel at 3U. The articulated assembly
and display overhang are custom extended geometry, not a claim of
whole-assembly compliance with the standard 60 mm envelope.

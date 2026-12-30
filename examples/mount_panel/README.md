---
title: Mount Panel
category: Other
description: >-
  3 mm mounting panel with a mod-grid or shared Jetson Nano, Raspberry Pi
  and LattePanda SBC screw-hole patterns, and a solid rail-mounting border.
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


# Mount Panel

[mount_panel.scad](mount_panel.scad) follows the
[stud panel's](../stud_compatible_panel/README.md) centered grid, solid border,
flat underside, and outside-edge chamfer style. It has its own `mountType`
selector for mounting patterns; studs and pin sockets are not carried over.
Choose **Mod-grid compatible** or **SBC screw patterns**. The default remains
the original mod-grid; selecting SBC patterns replaces the square grid.

## Mod-grid compatible

- `mountType = "mod_grid"` places **5 x 5 mm square through-holes**.
- Holes have **3 mm edge-to-edge gaps**, giving **8 mm center spacing**
  in both directions. These are nominal dimensions without a fit adjustment.
- The MakerPanel is **3 mm thick**, with its underside at Z = 0.
- Only complete holes are placed. The grid is centered, dividing unused
  space equally between opposite edges.
- `inset = 15` mm is the minimum border outside the holes. It must be at
  least the library's 11 mm rail height so grid holes do not enter the
  rail mounting strips. Panels too small for one complete hole fail explicitly.

The defaults are **35 HP x 4U**, or **177.8 x 177.8 mm** using the library's
nominal U conversion. They give an **18 x 18 grid (324 holes)**, a
**141 x 141 mm** perforated footprint, and **18.4 mm** actual borders.
Adjust `horizontalPitch`, `verticalUnits`, and `inset` to fit your build.

The panel retains the library's four 3.5 mm rail bores, 5.5 mm edge inset,
and a 45-degree outside chamfer beginning at Z = 1.2 mm. The square holes
remain straight through the full thickness; their edges are not chamfered.
No external OpenSCAD dependency is required.

## SBC screw patterns

Set `mountType = "sbc"`, then choose `sbc = "nano"`, `"pi"`, `"latte"`,
or `"all"` (the SBC-mode default). These are **through holes for screws and
separate spacers**, matching the cyberdeck templates, not printed standoffs.
Both STL and `panel_2d` exports use the same holes.

The [shared SBC helper](../../makerpanel/sbc_mounts.scad) is also used by the
[control-box floor](../makerstack_control_box/README.md). It reuses the board
dimensions already stored in MakerStack instead of duplicating a board table.

| Pattern | Hole spacing | Screw diameter | Hole diameter at default clearance |
| --- | --- | --- | --- |
| Jetson Nano | 90 x 70 mm | 2.5 mm | 2.8 mm |
| Raspberry Pi | 58 x 49 mm | 2.5 mm | 2.8 mm |
| LattePanda Alpha/Beta | 108 x 74 mm | 3 mm | 3.3 mm |

`sbc_hole_clearance = 0.3` adds diametral clearance to each screw diameter.
The Pi pattern shifts +25 mm in X to align its right mounting edge with
LattePanda, as in the cyberdeck template; the deck's bay placement and
180-degree rotation are not applied. The existing MakerStack/Grid Plate
centered printed-standoff layouts are unchanged.

All selected boards and holes must fit inside the solid `inset` border
with an additional 2 mm margin. Undersized panels fail explicitly rather
than dropping mounting holes. The default 35HP x 4U panel fits all patterns.
Verify the exact board revision, spacer height, screw length, underside
components and connector clearances before printing or cutting.

## Export and print

- `part = "makerpanel"` exports the 3D mounting panel.
- `part = "panel_2d"` exports the selected mounting pattern and rail bores
  for cutting 3 mm sheet.
- Print with the flat underside on the bed. Test-fit a small sample before
  printing a full panel; nominal grid dimensions do not certify hardware fit,
  fastener bearing, or load capacity.

The [specification](../../docs/specification.md) remains authoritative.
As with the stud panel, panel height is U x 44.45 mm: 133.35 mm at 3U.

## Validation

From the repository root:

```powershell
node --test tests\mount-panel.test.mjs tests\makerstack-control-box.test.mjs tests\panel-chamfers.test.mjs examples\part-selectors.test.cjs
```

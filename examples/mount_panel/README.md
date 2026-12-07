---
title: Mount Panel
category: Other
description: >-
  3 mm-thick mounting panel with mod-grid-compatible 5 mm square holes,
  3 mm gaps, and a solid rail-mounting border.
otherItemsNeeded:
  - name: M3 T Nuts
    url: https://a.co/d/0g53iKBS
    notes: For panel-to-rail mounting. Order one per rail mounting hole; verify nut fit in your rail.
  - name: M3-0.5x8mm Flat Head Screws
    url: https://a.co/d/0doZaJv7
    notes: For panel-to-rail mounting. Order one per rail mounting hole; verify length and head fit for your panel and rail.
---

# Mount Panel

[mount_panel.scad](mount_panel.scad) follows the
[stud panel's](../stud_compatible_panel/README.md) centered grid, solid border,
flat underside, and outside-edge chamfer style. It has its own `mountType`
selector for mounting patterns; studs and pin sockets are not carried over.
The first and currently only type is **Mod-grid compatible**.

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

## Export and print

- `part = "makerpanel"` exports the 3D mounting panel.
- `part = "panel_2d"` exports the same square-hole and rail-bore layout
  for cutting 3 mm sheet.
- Print with the flat underside on the bed. Test-fit a small sample before
  printing a full panel; nominal grid dimensions do not certify hardware fit,
  fastener bearing, or load capacity.

The [specification](../../docs/specification.md) remains authoritative.
As with the stud panel, the library uses U x 44.45 mm for nominal heights,
rather than the specification's separate 128.5 mm standard 3U face height.

## Validation

From the repository root:

```powershell
node --test tests\mount-panel.test.mjs tests\panel-chamfers.test.mjs examples\part-selectors.test.cjs
```

---
title: Stud Compatible Panel
category: Other
description: >-
  MakerPanel with selectable 8 mm-pitch studs or retaining pin holes,
  adjustable print fit, and a flat printed underside.
otherItemsNeeded:
  - name: M3 T Nuts
    url: https://a.co/d/0g53iKBS
    notes: For panel-to-rail mounting. Order one per rail mounting hole; verify nut fit in your rail.
  - name: M3-0.5x8mm Flat Head Screws
    url: https://a.co/d/0doZaJv7
    notes: For panel-to-rail mounting. Order one per rail mounting hole; verify length and head fit for your panel and rail.
---

# Stud Compatible Panel

[StudCompatiblePanel.scad](StudCompatiblePanel.scad) uses the
[VentPanel](../vent_panel/README.md) mounting layout and solid border, replacing
the ventilation area with a selectable building-brick-compatible surface.
Choose **Studs** or **Pin holes** in the `surfaceType` Customizer dropdown.
The printed back remains flat: this is a mounting surface, not a stackable brick.
Fan holes, ventilation patterns and the finger opening are not carried over.

- `surfaceType = "studs"` is the default front-facing stud grid.
- `surfaceType = "pin_holes"` accepts nominal Technic-style slotted connector
  pins through recessed circular sockets, not protruding pins or axle holes.

Each surface has its own inset and fit controls. Inactive surface settings
do not affect geometry or trigger that surface's validation.

## Dependency setup

[MCAD](MCAD/) is a Git submodule, like the VentPanel's IsoGridScad dependency.
The submodule pins upstream revision
`bd0a7ba3f042bfbced5ca1894b236cea08904e26`; do not substitute an unreviewed
library revision when expecting the documented dimensions.

From the repository root:

```powershell
git submodule update --init --recursive
```

The wrapper uses `block()` from
[MCAD's brick generator](MCAD/lego_compatibility.scad), whose header declares
that file public domain and credits nefercheprure. Other MCAD files retain
their upstream licenses. The original dependency filename and notices are
unchanged; the panel's name and geometry contain no brand logos.

Each stud uses a centered 1 x 1 MCAD block with just a 0.01 mm base embedded
in the MakerPanel. Scaling is applied to each block independently, so
diameter and height calibration do not rescale the stud grid or add raised
brick bases to the seating surface.
The native rail-hole profile is cut through the complete surface so embedded
MCAD bases cannot cover mounting bores at small stud insets.

Pin holes use native OpenSCAD circle grids and extrusions; no additional
dependency is needed.

## Defaults and customization

| Control | Default | Meaning |
| --- | --- | --- |
| `surfaceType` | `studs` | Studs or retaining pin holes |
| `horizontalPitch` | 35 HP | Plate width: 177.8 mm |
| `verticalUnits` | 4U | Nominal plate height: 177.8 mm |

### Stud surface

| Control | Default | Meaning |
| --- | --- | --- |
| `panelThickness` | 3 mm | Stud-mode plate thickness, excluding studs |
| `inset` | 5 mm | Minimum border outside the complete MCAD stud footprints |
| `studDiameterAdjustment` | 0 mm | Diametral correction to the MCAD 4.8 mm stud |
| `studHeight` | 2 mm | Height above the plate; adjustable to 1.6-2 mm |

The default is a centered **21 x 21 grid (441 studs)** on **8 mm centers**.
Total printed height is **5 mm**, and its minimum Z is zero. The grid uses
only complete footprints; unused space is divided equally between opposite
edges. Diameter calibration can change the count near a footprint boundary;
even-count grids straddle the panel center by half a pitch.

- Positive diameter correction tightens the fit; negative correction loosens
  it. The correction range is -0.2 to +0.2 mm **on diameter**, not radius.
- The 2 mm height comes from MCAD, not a guarantee of a particular brick's
  underside clearance. Try 1.8 mm if measured parts need a shorter stud.
- The existing 5 mm inset is retained. Choose at least 11 mm if you need
  separate unobstructed rail mounting strips, and allow room for fastener heads.
  Small panels or excessive insets that cannot hold one complete footprint fail
  explicitly rather than producing an empty field or partial studs.

### Pin hole surface

| Control | Default | Meaning |
| --- | --- | --- |
| `pinInset` | 15 mm | Border around the pin grid; adjustable down to 0 mm |
| `pinFieldThickness` | 7.8 mm | Panel stock and socket thickness before the outside bevel; range 7.6-8 mm |
| `pinDiameterAdjustment` | 0 mm | Diametral correction to both bore and recesses |
| `endReliefDepth` | 0.7 mm | Depth of each end recess; range 0.3-1 mm |

The default grid region is **147.8 x 147.8 mm**, containing a centered
**18 x 18 grid (324 holes)** on **8 mm centers**. Only complete sockets
with at least 1.4 mm edge wall are placed. The independent `pinInset` does
not change the stud inset. Set it to **0 mm** to use the whole panel footprint
for the grid; the default panel then has a **22 x 22 grid**.

Insets below 11 mm let the grid enter the rail mounting strips. Rail bores
remain cut through the full panel thickness, but nearby pin sockets can
overlap them and lose their retaining shoulders. Allow room for fastener heads
and account for the thicker mounting surface when choosing screw lengths.

The **pin-mode stock is 7.8 mm thick** throughout the grid and border, apart
from the outside chamfer. There is no raised field or thinner rail strip.
Its flat back starts at Z = 0,
and its flat front is at Z = 7.8 mm. `panelThickness` applies only to stud mode.
Each socket has a **4.85 mm straight bore** and **6.16 mm recesses at both
faces**, each **0.7 mm deep**. The **6.4 mm-long narrow bearing region**
leaves annular shoulders for the reference pin's nominal **5 mm end lip**;
this is not a large clearance hole through a thin sheet.

The bore and two mouth grids are each united in 2D before extrusion. Preview
therefore uses three grid cutters instead of three cylinders per socket,
avoiding the 100000-element CSG normalization abort without lowering circle
resolution or changing the socket profile.

These starting dimensions follow the
[reference pin-connector profile](https://github.com/cfinke/Technic.scad/blob/41f17a4696b582850097a2e3779348bc27c87f47/Technic.scad):
7.8 mm connector height, 4.85 mm bore, and 7.36 mm outer diameter with
0.6 mm mouth walls (7.36 - 2 x 0.6 = 6.16 mm). This is an implementation
reference, not a manufacturer's specification or approval.

Positive diameter correction **loosens** pin fit; negative correction tightens
it, opposite to stud adjustment. The range is -0.15 to +0.1 mm, producing
4.70-4.95 mm bores narrower than the reference lip. Calibrate diameter,
recess depth and socket thickness together against actual pins.

### Rail mounting and dimensions

Stud-mode plate thickness is limited to 3 mm to retain the VentPanel-style
1.2 mm-start outside chamfer without opening rail bores into the edges.
Pin mode retains the same **1.8 mm-deep, 45-degree outside bevel**, starting
at Z = 6 mm on the default 7.8 mm stock. It automatically becomes shallower
when edge sockets need the existing **1.4 mm minimum wall**. For the default
35 HP / 4U panel with `pinInset = 0`, the bevel is **0.42 mm deep**.
Hole count, pitch and socket depth stay unchanged. An exact footprint fit can
leave no room for a bevel. Starting the bevel at Z = 1.2 mm instead would
remove 6.6 mm from the top edges and open the rail bores.

The model retains the MakerPanel API's 3.5 mm rail holes, 5.5 mm edge inset,
and nominal U conversion (`u_to_mm()` = U x 44.45 mm). This preserves the
existing library interface; the [specification](../../docs/specification.md)
separately defines a standard 3U face as 128.5 mm, not the nominal 133.35 mm.
The stud-mode 3 mm chamfer leaves approximately 1.95 mm of upper rail-hole
edge land, as in VentPanel; check fastener bearing before fabrication.

## Export and print

- `part = "makerpanel"` exports the complete selected surface.
- `part = "panel_2d"` exports the mounting outline and rail holes. Stud mode
  has no stud features in this output. Pin mode adds the **straight-bore layout
  only**, omitting recesses and socket depth; a 3 mm sheet cannot reproduce
  the retaining sockets.
- Print with the flat underside on the bed, features upward. Stud mode
  generates no underside sockets, tubes or unsupported hollow studs.
- Pin mode's bottom recesses leave short annular bridges; inspect slicer
  settings and test print quality.
- Keep rear clearance for inserted pin tips and removal. **A flat-backed
  printed panel is not necessarily flush when pins are installed.**

**Prototype; test-fit before a full print.** Print a small panel first,
measure your parts and printer output, and adjust the selected surface's fit.
Slotted pins must flex during insertion; do not force tight pins or bricks.
Geometry validation does not certify insertion force, clutch strength,
wear resistance, load capacity or any manufacturer's approval.

## Validation

From the repository root:

```powershell
node --test tests\stud-compatible.test.mjs tests\pin-compatible.test.mjs examples\part-selectors.test.cjs tests\panel-chamfers.test.mjs
```

For the native OpenSCAD preview regression, set `OPENSCAD_BINARY` to your CLI
executable before running the same command, for example:

```powershell
$env:OPENSCAD_BINARY = 'C:\Program Files\OpenSCAD\openscad.com'
```

That test generates native ThrownTogether preview PNGs for default, zero-inset
and maximum Customizer-sized pin grids. This exercises the same CSG normalizer
without costly OpenCSG depth compositing on software graphics, rejects warnings
and checks that the normalized tree stays below 100000 elements.
It is explicitly skipped when no CLI executable is configured.

Focused checks cover grid counts, centering, pitch, fit corrections, edge
clearance, active-surface guards and the pinned MCAD dimensional contract.
Separate mesh validation checks uniform pin-mode thickness across the grid
and border, unchanged stud geometry, inactive-setting isolation, calibrated
panels, 2D layouts, pin bore/recess diameters, a flat printed back and four
unobstructed rail bores. Physical fit still requires a sample.

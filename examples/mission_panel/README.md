---
title: Mission Panel
category: Other
description: >-
  A shallow MakerStack rail tier with flush-bottom mounting pads for
  bolting onto a matching MakerRail set.
contributor: Ranch Hand Robotics, LLC
horizontalPitch: 35
verticalUnits: 3
manufacturingNote: >-
  Single-piece print; qualify rail fit and fasteners. Low-voltage, unrated use only.
---
<!--
Copyright (c) 2026 Ranch Hand Robotics, LLC.
SPDX-License-Identifier: MIT
-->


# Mission Panel

[MissionPanel.scad](MissionPanel.scad) follows the
[MakerStack Control Box](../makerstack_control_box/README.md), but contains
**one shallow rail tier**, with no base floor, additional tiers or lid.
Ordinary MakerPanels attach to its top slotted rim.

The four shortened columns form mounting pads **flush with the skirt at
Z=0**. Their **1 mm locating nubs** project below that seating plane into
the lower rail slots. The flat column shoulders sit on a matching MakerRail set and
be bolted down through the existing top-down M3 screw seats. The underside
and central equipment bay remain open.

[Preview and customize](https://makerpanel.tech/customizer.html?panel=mission_panel)
in your browser. Add the repository root to the OpenSCAD library search path
for desktop use. See the [MakerStack extension](../../docs/makerstack.md)
and [MakerPanel specification](../../docs/specification.md).

## Dimensions and controls

| Control | Default | Purpose |
| --- | --- | --- |
| `horizontalPitch` | 35 HP | Supported panel's outer width |
| `verticalUnits` | 3 U | Supported panel's outer span |
| `part` | `assembly` | Upright preview or bare model export |
| `filament_color` | Dark Green | Preview color, not material selection |
| `greebles` | true | Decorative relief on all four faces |
| `greeble_style` | Cyberpunk | Cyberpunk, Spaceship, Aircraft, Steampunk or None |

Use whole units, at least 24HP and 1U. Tier depth is **14 mm**, independent
of panel height; there is no 1U column extension or layer-count control.
Depth is derived from the **3 mm slotted rail cap + 7 mm under-rail nut
channel + 1 mm channel floor + 3 mm underside screw seat**, with no extra
stacking interval. The shallower channel leaves a solid floor below its
taper instead of ending at the rail support's underside. The floor spans
Z=3 to 4 mm; the channel ends at Z=4 mm, below the cap underside at Z=11 mm.
The default body size before relief is **179.8 x 135.35 x 14 mm**.
The **1.5 mm outer wall** grows **1 mm beyond the standard 11 mm MakerRail
outline on each side**, keeping the nut channel unchanged. The **2 mm inner
wall grows into the cavity**, not into the nut channel or outside footprint.
Width is `horizontalPitch * 5.08 + 2` mm;
length is `verticalUnits * 44.45 + 2` mm. The nubs add 1 mm below the body,
making the full printed Z envelope **15 mm**.
The cavity is **152.8 x 108.35 mm** by default, without oversized corner
reinforcement. At 1U, its length is **19.45 mm**.
At `verticalUnits=1`, the body is 46.45 mm long and the front/back
rail-center spacing is 33.45 mm; the same four corner joints are retained.
The short side rails remain solid because a standard 29.21 mm slot does
not fit between their end bridges. Use the front/back rails for panel
mounting; the corner screw and locating-key openings remain available.
This example omits the control box's floor mounts, SBC patterns and rear-panel
opening. It retains the same greeble styles through the
[shared greeble helper](../../makerpanel/greebles.scad), scaled to the shallow
faces. Relief adds at most 1.2 mm outward per side, without increasing the
14 mm depth or obstructing rail slots and mounting access. Set `greebles=false`
or `greeble_style="none"` for smooth faces.

The top panel seating plane is Z=14 mm. The shared MakerStack rim is
retained; this model uses a 7 mm nut channel with a 1 mm floor.
The full-height corner mounting
pads are **11 x 11 mm**, matching the MakerRail width without protruding
into the cavity beyond the continuous inner walls. There is **2.4 mm of
column material** between the 6.2 mm driver shaft and each column face.
The corner slot is locally filled around the shaft; ordinary slots beyond
the columns remain. The **3 mm screw seats** and **3.4 mm through bores**
are unchanged. The **5.7 x 5.7 x 1 mm square locating keys** leave 0.6 mm
clearance per side within the 6.9 mm MakerRail opening; their central screw
bores remain open.
Four mounting axes are at
**X=+/-83.4 mm, Y=+/-61.175 mm** by default:
`X=+/-(horizontalPitch * 5.08 - 11) / 2`,
`Y=+/-(verticalUnits * 44.45 - 11) / 2`.

## Rail mounting

Use a matching MakerStack-compatible rail set with the same HP/U footprint
and corner slots. The reference MakerStack rails reserve openings at those
axes. Ordinary MakerRail ribs can obstruct them: check all four screw
axes against the actual slots before fabrication. No fixed mounting grid
or compatibility with arbitrary commercial T-tracks is assumed.

HP measures panel width, not rail-center spacing. At 35HP the mounting axes
are 166.8 mm apart, matching the side-rail spacing of a 35HP cyberdeck bay.
The skirt extends 1 mm beyond the supported panel on each side; allow room
for it and any decorative relief. Earlier rail-center-sized tiers at the same
HP setting are 11 mm wider and must be regenerated to mate.

1. Prepare matching nuts beneath the lower rails, with space to insert and
   turn them.
2. Lower the locating nubs into the four reserved corner slots until the
   flush shoulders and skirt reach the lower rail seating plane.
3. Install four M3 screws from above using a slender driver through the rim
   and column shafts, then tighten into the lower rail nuts.
4. Fit equipment and removable top MakerPanels only after tightening the
   mounting screws. Keep the corner slots and tool paths accessible.

The reference joint has a **3.4 mm through bore**, **3 mm screw seat height**
above the bottom, and **6.2 mm head/driver shaft**. The MakerStack prototype
uses M3x12 screws, 5.5 mm heads and 5 x 8 x 2 mm nuts; verify engagement
and hardware fit against your lower rails rather than assuming those
dimensions suit every rail set. Allow clearance below the rails for nuts
and screw tips.

The **10 mm-wide nut channel** has a **1.5 mm outside wall** at its
straight entry; its **inside wall is 2 mm thick** along the entire perimeter.
This clears the
reference 5 x 8 mm nut's turning diagonal plus 0.5 mm total clearance,
away from the reinforced corners. Qualify extrusion
width, wall bonding, nut rotation and stiffness before use; the sloped
channel flanks thicken below the entry. Other nut bodies may not fit.

This shallow tier is a rail mount, not a 1U equipment bay. Account for the
11 mm rim support, panels, components, cables and tool access. This is a low-voltage,
unrated prototype, not a sealed enclosure or certified structural mount.
Qualify alignment, fastener retention, stiffness, creep and insulation.

## Export and printing

| `part` | Output |
| --- | --- |
| `assembly` | One upright tier, shoulders at Z=0 and nubs down to Z=-1; no reference rails or hardware |
| `makerpanel` | Same bare tier in assembly coordinates |

Both outputs use the same upright coordinates. Choose printing orientation
later in your slicer. Qualify screw-seat bridges, rail-slot bridges and print fit.
There is no MxN splitting in this single-piece example: the default footprint
fits a nominal 220 x 220 mm usable bed even with relief; larger HP/U settings require a
larger printer. Check usable XY and Z capacity, including brims.

MIT, as for the repository.

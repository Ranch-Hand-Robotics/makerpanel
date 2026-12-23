---
title: MakerRail Rack Faceplate
category: Other
description: >-
  Mount MakerPanels to 10-inch or 19-inch racks, or build custom HP/U bridges.
manufacturingNote: >-
  Laser-cut suitable sheet metal rather than 3D printing. At 1U and above,
  remove any enabled temporary bridges after cooling, then bend enabled
  perforated inner flanges rearward. Test the kerf, bend and breakaway necks in your material first.
otherItemsNeeded:
  - name: M6 Screws
    url: https://link.amazon/B0dawRcM2
    notes: For mounting to a networking rack. 


---

# MakerRail Rack Faceplate

[RailPanel.scad](RailPanel.scad) uses the shared rack library to create a
faceplate, individual straight rail, or custom HP/U bridge.

## Customization

- Set `rackWidthInches` to `10` or `19` for standard EIA rack mounting.
  Align the bottom edge to a rack-unit boundary. At half-U heights, the
  partial unit at the top has only the first EIA hole pair.
- Select **Custom (HP)** (`rackWidthInches = 0`) and set `horizontalPitch`
  for a bridge width in whole HP (1 HP = 5.08 mm, minimum 12 HP).
  Custom bridges use MakerPanel M3 side holes inset 5.5 mm, rather than EIA
  rack holes. Below 1U there is one centered hole per side; at 1U and above
  there are four corner holes.
- Set `verticalUnits` for a faceplate or custom bridge in half-U steps
  (0.5U = 22.225 mm). The specified U height is the overall outside height.
- Set `verticalUnits = 0` for one straight, 11 mm-high rail with no side
  tabs. Its end holes are centered vertically. Position a second rail at the
  required panel mounting-center spacing (panel height minus 11 mm); rotation
  does not add an offset.
- Select `part = "makerpanel"` for the 3D mounting/measuring part or
  `part = "rail_panel_2d"` for a flat cutting profile.
- Review `panelThickness` for the intended material.

Laser-cut this design rather than 3D printing it. Use the `rail_panel_2d`
SVG output for fabrication; the 3D part is for preview and measurement.

## Bend flanges and temporary bridges

Rail sets **1U and taller** include top and bottom inner flanges by default.
There are no side flanges. `flangeDepth` selects **3-5 mm** (default 4 mm)
of material extending into the existing center opening in the flat blank;
outside dimensions, rail slots and mounting holes stay unchanged.
Set `innerFlanges = false` to omit the flanges; breakaway bridges can remain
enabled independently. Disable both `innerFlanges` and `breakawayTabs` for
the original open profile. Single rails (0U) and 0.5U faceplates are unchanged
regardless of either setting.

The bend lines have rounded **5 x 0.5 mm through-slots** separated by
**1.5 mm uncut webs**. A **1 mm end relief** at each side frees each flange
from the side walls. These dimensions are named in the SCAD Hidden section
for fabrication tuning; they are not kerf compensation.

With `breakawayTabs = true`, rounded **3 mm-wide temporary bridges** connect
the free edge of the top flange to the free edge of the bottom flange.
With `innerFlanges = false`, the bridges instead span the full opening,
attaching directly to the inner edges of the top and bottom rails;
`flangeDepth` is ignored.
Their centers form a symmetric horizontal pattern on **1U (44.45 mm) pitch**;
the leftover space is shared equally at the ends. Narrow **0.8 mm necks**
at both ends allow clipping the bridges free. Set `breakawayTabs = false`
to omit bridges while keeping any enabled bend flanges. Bridges are intended to restrain the rails
during cutting and cooling, not to carry loads in the finished assembly.

1. Export `rail_panel_2d` as SVG and cut the flat blank. Both part selections
   show the flat, unbent manufacturing geometry, including enabled bridges.
2. Let the blank cool while supported flat. Clip both necks of every bridge,
   remove the bridges, and deburr the remaining nubs.
3. If enabled, bend both flanges **90 degrees rearward**, away from the front-mounted
   panel. Do not bend with bridges still attached.
4. Check the finished opening and nut/screw clearance with the intended
   panel and electronics before assembly.

Rearward bending moves the flange depth out of the front opening instead of
leaving a 3-5 mm lip in the usable area. Actual clearance depends on sheet
thickness, bend radius and bend allowance; the model does not compensate for
these or show the formed state. Validate a coupon before cutting a full
faceplate. Perforations reduce the bend force but also weaken the fold:
stiffness and reduced heat warping require physical testing. Use sheet metal
and tooling suitable for the bend; do not cold-bend brittle acrylic.

Keep the repository root available as a library search path. Check rack
hole spacing, rail mating, fasteners, and material stiffness before fabrication.

The prototype [rail fab block](../../tools/rail_fab_block/README.md) provides
a printed base, dowelled upper clamp and tapered forming punch for these
inner flanges, including split tooling for 19-inch rails. Qualify it on a
material coupon; it is not a load-rated press die.
---
title: MakerRail Rack Faceplate
category: Other
description: >-
  Mount MakerPanels to 10-inch or 19-inch racks, or build custom HP/U bridges.
manufacturingNote: >-
  Recommend using Laser-cut Metal or Acrylic instead of 3D Printing. Rails may be too weak for some assembies.
otherItemsNeeded:
  - name: M6 Screws
    url: https://link.amazon/B0dawRcM2
    notes: For mounting to a networking rack. 


---
<!--
Copyright (c) 2026 Ranch Hand Robotics, LLC.
SPDX-License-Identifier: MIT
-->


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

Keep the repository root available as a library search path. Check rack
hole spacing, rail mating, fasteners, and material stiffness before fabrication.
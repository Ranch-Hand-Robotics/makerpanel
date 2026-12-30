<!--
Copyright (c) 2026 Ranch Hand Robotics, LLC.
SPDX-License-Identifier: MIT
-->

# MakerStack extension

MakerStack adds vertically stacked MakerRail hosts to the
[MakerPanel specification](specification.md). Panel dimensions, mounting holes
and rail profiles follow that specification unchanged.

## Stack interface

- **Tiers:** Each tier provides a MakerRail seating plane for removable
  MakerPanels. Supports and columns carry loads between tiers; panels are not
  structural connectors.
- **Footprint:** HP and U measure the supported panel's outer width and height.
  Rail-center spacing on each axis is that panel dimension minus the rail
  width. A 35HP host on 11 mm rails has 166.8 mm between side-rail centers,
  matching a standard 35HP panel and a 35HP cyberdeck bay.
  Mating tiers share the same footprint and corner-joint geometry.
- **Corner connections:** Four joints sit at the rail-centerline intersections.
  In the reference joint, **11 x 11 mm** upper-tier columns bear on the lower
  rail, matching its width without oversized corner blocks.
  Keys locate the tier; screws installed from above engage nuts beneath the
  lower rail. The reference locating nubs are square, **5.7 x 5.7 mm** and
  **1 mm deep**, leaving 0.6 mm clearance per side within the 6.9 mm
  MakerRail opening. Both planar dimensions follow the slot opening and fit
  allowance; the central screw bore remains open.
- **Tier pitch:** Pitch is the vertical distance between corresponding panel
  seating planes, expressed in U. It is independent of panel height.
  Layer counts include the base.

## Clearance and access

Tier pitch is **not usable equipment clearance**. Subtract supports, panels,
components, screw ends and cable space from the interval between seating planes.
MakerPanel's depth allowance does not guarantee that equipment fits between tiers.

Keep corner joints, nut-loading areas and driver paths accessible. The reference
joint assembles and disassembles from the top down; a loaded middle tier is not
independently removable.

The reference nut channel has a 2.5 mm straight entry below the rail and
45-degree flanks that meet at a peak when printed rail-side down. This avoids
a flat bridge across the channel in that orientation without changing the
MakerRail slot. Check nut rotation and screw engagement on a fit print.

## Reference implementations

- [Standalone rail host](https://github.com/Ranch-Hand-Robotics/makerpanel/blob/main/makerpanel/makerstack.scad):
  configurable tiers and the reference corner joint.
- [Customize the MakerStack Control Box](customizer.md?panel=makerstack_control_box):
  preview wall-bearing tiers with a bottom floor, adjust dimensions and download parts.
- [Customize the Mission Panel](customizer.md?panel=mission_panel):
  one shallow 14 mm rail tier with a skirt extending 1 mm beyond each
  outside rail edge, a 7 mm nut channel with a 1 mm floor, and flush mounting
  shoulders. Locating nubs engage a matching MakerRail set; there is no
  1U column extension or base floor.

Base mounting, reinforcement, walls, electronics mounts and print-bed splitting
are implementation choices, not additional MakerPanel requirements. See each
model's controls and documentation for configuration and fabrication.

Earlier MakerStack models interpreted HP as side-rail center spacing, making
the same HP setting one rail width too wide. Regenerate all mating tiers
together; old and corrected tiers at the same HP setting do not mate.
Outer skirts and enclosure walls can still extend beyond the supported panel.

The reference joints are prototypes with no established load rating. Qualify
hardware fit, stiffness and the complete assembly for the intended load.

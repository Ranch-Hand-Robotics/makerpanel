---
title: Stream Deck Module Panel
category: Digital I/O
description: >-
  Tild MakerPanel mount for 6-, 15-, or 32-key Stream Deck OEM modules.
otherItemsNeeded:
  - name: Elgato Stream Deck Module (6 keys)
    url: https://www.elgato.com/us/en/p/stream-deck-module-6-keys
    quantity: 1
    when:
      module_type: 6_key
    notes: Verify the module revision and dimensions before fabrication.
  - name: Elgato Stream Deck Module (15 classic keys)
    url: https://www.elgato.com/us/en/p/stream-deck-module-15-keys
    quantity: 1
    when:
      module_type: 15_key
    notes: Verify the module revision and dimensions before fabrication.
  - name: Elgato Stream Deck Module (32 keys)
    url: https://www.elgato.com/us/en/p/stream-deck-module-32-keys
    quantity: 1
    when:
      module_type: 32_key
    notes: Verify the module revision and dimensions before fabrication.
  - name: M3 T Nuts
    url: https://link.amazon/B03Go05sK
    notes: For panel-to-rail mounting. Order one per rail mounting hole; verify nut fit in your rail.
  - name: M3-0.5x8mm Flat Head Screws
    url: https://link.amazon/B06CMNqVg
    notes: For panel-to-rail mounting only, not the capture clips or rear frame. Order one per rail mounting hole; verify length and head fit.
---
<!--
Copyright (c) 2026 Ranch Hand Robotics, LLC.
SPDX-License-Identifier: MIT
-->


# Stream Deck Module Panel

[streamdeck_panel.scad](streamdeck_panel.scad) integrates a Stream Deck
module into a MakerPanel using a sleeve and four removable rear capture clips.

## Numeric 32-key cutout reference

`streamdeck_32_cutout_2d()` now uses numeric geometry instead of importing the
reference DXF. The drawing specifies:

- Rounded opening: **158.756 x 81.524 mm**, with **7 mm** corner radii.
- Four mounting holes: **4 mm** diameter, on **151.2 x 89 mm** centers.
- Combined bounds: **158.756 x 93 mm**, centered by the helper.
- Relative to those bounds, the opening center is at **(0, 1.58) mm** and
  the mounting-pattern center is at **(0.34, 0) mm**.

These values are taken directly from the drawing's millimeter coordinates,
without scaling. The DXF remains an archival reference, not a runtime dependency.
The helper is not used by the assembled sleeve: its provisional **170 x 103 mm**
32-key body envelope and current front opening remain unchanged. A panel-cutout
drawing does not establish the device's outer dimensions or depth.

## Customization

- Choose `module_type` for the `6_key`, `15_key`, or `32_key` module.
- Set `tilt_angle`, `horizontalPitch`, and `verticalUnits` for the layout.
- `top_mount_only = true` (default) keeps the module and retainer at or above
  the MakerPanel underside, Z=0. The outer base stays 3 mm thick; only four
  local clip bosses rise to the depth needed for the blind screw pilots.
  The raised sleeve still clears the tilted device and its rear tabs.
- `top_mount_max_depth` limits that mounting height to 30 mm by default;
  an assertion reports configurations that exceed it.
- Use the `part` selector to inspect the assembly and individual components.
  `bottom` lays out the four clips compactly with their flat pads on Z=0;
  `assembly` keeps them in their installed positions.

The top-only clips bear on short side-edge patches at the four corners,
leaving the rear open for cables instead of using a clamshell cup. Their pads
recess into local bosses, with bottom screw-head pockets and 2.5 mm blind M3
pilots in the fixed panel. Each boss leaves a 3 mm lower wall around its pad pocket
and joins the thin base and sleeve. Pads have 2 mm rounded vertical corners;
the matching pockets and bosses use concentric rounding to preserve clearance
and wall thickness. Exposed boss tops have a 2 mm roll-over; the undersides,
clip mating faces, and roof above each blind pilot remain flat. This top
rounding does not change the clip fit or mounting height. Re-export `makerpanel`
for the rounded boss tops. Re-export both
`makerpanel` and `bottom` when replacing the earlier square-cornered pads.
Use screws suited to the printed material; measure the
head and length so they engage without bottoming out. The 5 mm bearing patches
avoid the provisional 15-key metal-tab reliefs.

Set `top_mount_only = false` to retain the original 3 mm base, underside cup,
flange plane, bolt pattern, and single-piece `bottom` export. The following
seat and tab dimensions apply to both modes.

The 15-key retainer includes clearance for rear module tabs. Check your exact
module revision, tab placement, cable access, and fastener lengths before
fabrication. This is a module mount, not a guaranteed fit for a complete
retail enclosure.

The bottom retaining face is recessed **3 mm forward into the top sleeve**
along the tilted device axis (`rear_seat_recess`). This compensates for the
tab-inclusive depth. The original 0.2 mm seating allowance remains; on the
15-key module the bearing face is now at local Z = **−10.2 mm**.

The four bottom-only tab openings are **6 × 9 mm** in X/Y, with 2 mm
clearance per side. They extend from local Z = −18.3 to −9.7 mm so the
recessed seat cannot cap them. Switching to top-only mounting requires
re-exporting both `makerpanel` and `bottom`; old cup exports are not compatible
with the recessed clips. Confirm the fit before tightening.
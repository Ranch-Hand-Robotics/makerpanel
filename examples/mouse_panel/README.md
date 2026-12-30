---
title: Mouse Pad Panel
category: Input
description: >-
  Flat MakerPanel surface for a mouse pad.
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


# Mouse Pad Panel

[MousePadPanel.scad](MousePadPanel.scad) provides a plain mouse pad support
surface with MakerPanel mounting geometry, without component cutouts.

## Customization

- Select `part = "makerpanel"` for the 3D mounting/measuring panel,
  `mousepad_panel_laser` for 2D export, or `assembly` for the preview.
- Set `horizontalPitch` and `verticalUnits` to fit the available space.
- Review `mousepad_panel_depth` for the intended panel material.
- Use the design's flat or extruded geometry for cutting or printing.

Allow clearance for mounting hardware and select a suitable mouse pad or
surface finish. Confirm panel stiffness for the chosen span and material.
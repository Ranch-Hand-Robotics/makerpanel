---
title: LilyGo T-Encoder Pro Panel
category: Analog Control
description: >-
  Panel with aLilyGo T-Encoder Pro rotary encoder.
otherItemsNeeded:
  - name: LILYGO T-Encoder Pro
    url: https://lilygo.cc/en-us/products/t-encoder-pro
    quantity: 1
    notes: Verify housing fit, PCB clearance, and attachment method before assembly.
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


# LilyGo T-Encoder Pro Panel

[design/lilygo_t-encoder-pro.scad](design/lilygo_t-encoder-pro.scad) creates
an extruded panel with a central circular encoder opening.

## Customization

- Use `part = "makerpanel"` (the default) for the 3D mounting/measuring panel.
- Set `horizontalPitch` and `verticalUnits` for the panel size.
- Review `lilygo_radius` against your encoder housing.
- Review `panel_depth` for the intended material and mounting method.

Keep the MakerPanel library available to the renderer. Confirm housing fit,
PCB clearance, and how the encoder will be secured before fabrication.
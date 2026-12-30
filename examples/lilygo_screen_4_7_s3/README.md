---
title: LilyGo 4.7-inch S3 Display Panel
category: Visual Feedback
description: >-
  Mounting panel for a LilyGo 4.7-inch S3 display.
otherItemsNeeded:
  - name: LILYGO T5 4.7-inch e-Paper
    url: https://lilygo.cc/products/t5-4-7-inch-e-paper-v2-3
    quantity: 1
    notes: Verify the display revision, dimensions, ribbon routing, and attachment method before assembly.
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


# LilyGo 4.7-inch S3 Display Panel

[lilygo_screen.scad](lilygo_screen.scad) provides the panel and reference
geometry for positioning the display and rear electronics.

## Customization

- Set `horizontalPitch` and `verticalUnits` for the panel size.
- Adjust `ribbon_cutout_w` and `ribbon_cutout_h` for the cable opening.
- Use `ribbon_cutout_offset_x` and `ribbon_cutout_offset_y` to position it.

Verify the display revision, attachment method, ribbon bend radius, and rear
clearance against your hardware before fabrication.
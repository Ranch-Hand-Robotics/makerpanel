---
title: Prime79 Keyboard Panel
category: Keyboard
description: >-
  Single-piece keyboard mounting panel with a Yushakobo Prime79 Mechanical Keyboard.
otherItemsNeeded:
  - name: Yushakobo Primer79 Kit
    url: https://shop.yushakobo.jp/en/products/5384?_pos=1&_sid=0b85b6b17&_ss=r
    quantity: 1
    notes: Verify the keyboard outline, PCB, and mounting method before assembly.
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


# Prime79 Keyboard Panel

The source is named [prime97_panel.scad](prime97_panel.scad), despite the
`prime79_panel` folder name. It uses the Prime79 DXF outline for its keyboard
opening.

## Customization

- Set `horizontalPitch` and `verticalUnits` to size the surrounding panel.
- Review the `keyboard_cutout` reference and keep its DXF asset available.
- Inspect the flat and extruded variants before exporting for fabrication.

Confirm the outline against the intended keyboard, PCB, and mounting method.
The source and folder naming difference is retained rather than silently
renaming design assets.
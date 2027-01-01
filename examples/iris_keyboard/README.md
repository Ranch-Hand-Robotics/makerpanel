---
title: Iris Keyboard Panel
category: Keyboard
description: >-
  Panel for an Iris split keyboard.
otherItemsNeeded:
  - name: Iris SE Ergonomic Keyboard Kit
    url: https://keeb.io/products/iris-se-kit
    quantity: 1
    notes: Verify the keyboard revision, switch plate, PCB, and panel opening before assembly.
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


# Iris Keyboard Panel

[IrisMakerPanel.scad](IrisMakerPanel.scad) adapts an Iris keyboard cutout to
a MakerPanel. The design provides flat cutting and extruded panel geometry.

## Customization

- Select `part = "makerpanel"` for one 3D mounting/measuring panel,
  `assembly` for the mirrored pair, or `iris_keyboard_laser` for 2D export.
- The assembly's primary panel shares the standalone panel's origin. Its
  mirrored companion is one panel width along +X; the pair is not centered.
- Set `horizontalPitch` and `verticalUnits` for the surrounding panel.
- Adjust `keyboard_cutout_offset_x` and `keyboard_cutout_offset_y` to position
  the keyboard opening.
- Keep the referenced SVG files alongside the design when rendering.

Check the opening against your Iris revision, switch plate, and PCB before
cutting or printing. The mirrored assembly is a layout preview, not a complete
electronics model.
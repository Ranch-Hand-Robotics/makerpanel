---
title: Ventilation Panel
category: Other
description: >-
  Ventilation MakerPanel.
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


# Ventilation Panel

[VentPanel.scad](VentPanel.scad) creates a configurable vented MakerPanel.
The nested `IsoGridScad` directory is a supporting library, not this example's
main design.

## Customization

- Set `type` to `Holes`, `Honeycomb`, or `Isogrid`.
- Choose `fan` for optional fan mounting geometry.
- Adjust `horizontalPitch`, `verticalUnits`, `gridScale`, and `inset` for
  the panel size and pattern.
- Enable `fingerHole` when an access opening is useful.

Keep the IsoGridScad dependency available when rendering. Check the chosen
fan's mounting pattern and blade clearance, and assess airflow and panel
stiffness for the intended application; neither is certified by the geometry.
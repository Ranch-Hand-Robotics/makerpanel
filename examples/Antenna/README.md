---
title: SDR Antenna Panel
category: Connectivity
description: >-
  SMA Antenna pass-through panel for SDR, WiFi, Bluetooth, Lora.
otherItemsNeeded:
  - name: Bulkhead Mount WiFi Antenna
    url: https://link.amazon/B00L9DrOL
    notes: Order one per WiFi antenna connection. Verify connector type, mounting dimensions, and frequency compatibility for your radio.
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


# SDR Antenna Panel

[antenna.scad](antenna.scad) creates a panel for routing antenna connections
through a MakerPanel surface.

## Customization

- Choose `sdr_module` or adjust `antenna_count` for your radio setup.
- Set `antenna_hole_diameter` to suit the actual connectors.
- Adjust the panel dimensions and `isogrid_triangle_size` as needed.

The isogrid geometry uses the library in `../vent_panel/IsoGridScad`.
Keep repository dependencies available to the renderer. Verify connector
clearance, mounting dimensions, and cable bend space before fabrication.
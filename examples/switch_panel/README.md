---
title: Switch Panel
category: Digital I/O
description: >-
  MakerPanel for Guarded Switchs.
otherItemsNeeded:
  - name: Guarded switches
    url: https://link.amazon/B05013SJn
    notes: Order one per switch opening. Verify mounting diameter, body clearance, and electrical ratings for your application.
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


# Switch Panel

[switch_panel.scad](switch_panel.scad) generates a panel around a row of
switch openings, accounting for the control layout and rail clearances.

## Customization

- Set `switch_count` for the number of switches.
- Set `switch_hole_diameter` and `switch_spacing` from the actual hardware.
- Adjust `verticalUnits` and inspect the resulting panel width.

Confirm clearance for switch bodies, nuts, terminals, and wiring behind the
panel. This mechanical design does not specify wiring or electrical ratings.
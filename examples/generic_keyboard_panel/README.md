---
title: Generic Keyboard Panel
category: Input
horizontalPitch: 66
verticalUnits: 3.5
description: >-
  Flat keyboard clamshell with rounded-case presets, a narrow shoulder grip,
  an open-backed retaining frame, and a flush-bottom mounting option.
otherItemsNeeded:
  - name: M3 T Nuts
    url: https://a.co/d/0g53iKBS
    notes: For panel-to-rail mounting. Order one per rail mounting hole; verify nut fit in your rail.
  - name: M3-0.5x8mm Flat Head Screws
    url: https://a.co/d/0doZaJv7
    notes: For panel-to-rail mounting only, not the clamshell through-bolts. Order one per rail mounting hole; verify length and head fit.
---

# Generic keyboard panel

[generic_keyboard_panel.scad](generic_keyboard_panel.scad) adapts the
[fixed monitor clamshell](../fixed_monitor_panel/README.md) for **flat,
untilted keyboards**. The MakerPanel and top clamp are one piece; a removable
bottom frame closes the rear loading opening. No screws enter the keyboard.

## Presets and sizing

| `keyboard_model` | Case width x height x thickness | XY corner radius | Vertical edge roll |
| --- | --- | --- | --- |
| `designer_compact` (default): Microsoft Designer Compact Keyboard | 284 x 110 x 4 mm | 5 mm | 2 mm, provisional |
| `hb030b`: Artech HB030B | 247 x 50 x 6 mm | 10 mm | 0 mm, unspecified |
| `custom` | `custom_width` x `custom_height` x `custom_thickness` | `custom_corner_radius` | `custom_edge_radius` |

**The Designer's top-to-bottom roll radius was not supplied.** The default
assumes a fully rolled 4 mm edge (2 mm radius). Measure the actual shoulder
and set `edge_radius_override`; `-1` restores the preset. The HB030B has
rounded XY corners but no assumed vertical roll. Custom outlines are rounded
rectangles, optionally with rolled upper and lower edges, not arbitrary
sculpted or tapered cases.

These dimensions describe the **case captured by the clamp**, excluding
protruding keys, feet, switches and battery covers. Confirm that the supplied
4/6 mm thicknesses describe that case envelope. Keycaps are not modeled.
+X runs along keyboard width, +Y toward its rear/top row, and +Z toward the
keys. The case's front face sits at the MakerPanel top.

HP/U inputs are minimum requests; the base automatically enlarges to leave
room for the case, outside mounting flanges, and separate rail strips:

| Preset | Default base | Base thickness, flush mode |
| --- | --- | --- |
| Designer Compact | 66 HP / 3.5U: 335.28 x 155.575 mm | 7.1 mm |
| HB030B | 58 HP / 2U: 294.64 x 88.9 mm | 9.1 mm |

This uses the existing MakerPanel APIs: 1 HP = 5.08 mm and nominal
`u_to_mm()` = U x 44.45 mm. That preserves library compatibility; the
[specification](../../docs/specification.md) separately defines a standard
3U face as 128.5 mm rather than the library's nominal 133.35 mm.

## Narrow grip and fitting

- `retention_lip` defaults to **1 mm inward from the case's outer outline**,
  including its rounded corners. This leaves **1 mm before keys** with the
  supplied 2 mm case-to-key border. The outside mounting flanges do not
  overlap the keys.
- The modeled Designer socket wraps its **curved upper shoulder below the
  front face**. A flat lip touching only the front plane would miss that
  rolled edge. Rear loading stops at mid-case so the upper shoulder remains
  captured; the keyboard does not snap through the front aperture.
- The overlap can be reduced to **0.5 mm**, but smaller overlap is more
  sensitive to print error and flex. The model rejects overlap extending
  into `key_edge_border - key_clearance` (default maximum 1.5 mm).
- `side_clearance` is **0.15 mm per side**; `clamp_clearance` is **0.1 mm
  total front-to-back allowance**. The rear bearing plane lies 0.05 mm
  behind the case back. These are nominal fit allowances, not a guarantee
  of printed accuracy or compressive preload.
- The bottom has a continuous enclosed perimeter with an **open center**
  and a **4 mm rear bearing band**. Its rear plate and walls remain 3 mm.
  Measure underside details before assuming the band clears battery covers,
  feet or thin unsupported areas.

Corner radius must be smaller than half the short side. A vertical roll
cannot exceed half the thickness or the XY corner radius. Use `custom` for
different case dimensions; use the edge override for a measured preset roll.
No monitor tilt, cable bays or PCB-flange controls are carried into this
keyboard design.

## Top Mount Only

`top_mount_only` defaults to **true**. With `assembly_gap = 0`, the bottom
frame and recessed M3 nuts remain at or above **Z = 0**, allowing the assembly
to rest flat without printed underhangs. The base thickens only enough for
the case, 3 mm rear plate, and inset flange/fastener clearance, rounded upward
to 0.1 mm.

Both preset **bases** stay below 10 mm. The front clamp rises another
`front_lip_depth` (default 2 mm), so total printed height is **9.1 mm for
Designer and 11.1 mm for HB030B**, excluding keys. `top_mount_max_depth`
limits the base to 9.9 mm; thicker custom cases fail explicitly until that
limit is increased.

Disable this option for a standard 3 mm base with an underhanging bottom
frame and exposed underside nuts. The keyboard stays flat in both modes.
Flush bases preserve the usual 1.8 mm outside bevel inset rather than
chamfering away the rail-hole bearing land.

## Export and assembly

1. Select a preset or enter measured custom case dimensions. Check the roll
   profile, nearest key edges and underside bearing surfaces.
2. Export `part = "makerpanel"` and `part = "bottom"` separately. Place each
   part's lowest plane on the print bed; inspect supports for the shoulder
   socket and nut recesses.
3. Load the keyboard through the back of the top clamp, then fit the bottom
   frame. It must seat without force against keys or fragile case details.
4. Join the parts with **four M3 bolts** in the outside side flanges.
   Flush mode provides nominal 5.8 mm across-flat, 2.6 mm deep nut pockets
   with a 1.2 mm roof. Choose bolt lengths and heads for the actual assembly:
   bolt tips and nuts must not project below Z = 0 in flush mode.
5. Mount using the MakerPanel API's separate rail holes and compatible rail
   hardware. `assembly` shows the assembled printed parts; `show_keyboard`
   adds only a case envelope, and `assembly_gap` explodes the bottom frame.

**Prototype, not load-rated.** Print a fit sample before a full-width part.
Tighten evenly and only enough to seat the frame; excessive force may damage
the keyboard. Rendering verifies nominal fit, key clearance and retention,
not plastic stiffness, printer tolerances or the real keyboard profile.

## Validation

Run `node --test tests/generic-keyboard.test.mjs examples/part-selectors.test.cjs`
from the repository root. The focused tests check preset/custom sizing,
flush placement, key-border overlap and invalid fit configurations. Separate
mesh checks rendered both presets, verified zero modeled case/plate/key
interference, and confirmed that a 0.5 mm upward case displacement hits the
grip, including the Designer's rolled shoulder at 0.5 mm lip overlap.

---
title: MakerStack Control Box
category: Other
description: >-
  Open-top control box built from wall-bearing MakerRail tiers, evenly
  divided into bed-sized dovetail pieces.
contributor: Ranch Hand Robotics, LLC
horizontalPitch: 35
verticalUnits: 3
manufacturingNote: >-
  For Low-voltage, unrated use only.
---
<!--
Copyright (c) 2026 Ranch Hand Robotics, LLC.
SPDX-License-Identifier: MIT
-->


# MakerStack Control Box

[MakerStackControlBox.scad](MakerStackControlBox.scad) builds an open-top box
from **wall-bearing MakerRail tiers**, not a separate shell surrounding
an internal stack. Each tier includes its perimeter walls and compatible
slotted rim. The bottom tier also includes the solid floor.
Ordinary MakerPanels mount to the rims.

[Preview and customize the box](https://makerpanel.tech/customizer.html?panel=makerstack_control_box)
in your browser.

The model uses the shared `makerstack_support()` geometry, nut channels,
columns and top-down joints. Add the repository root to the OpenSCAD library
search path. See the [MakerStack extension](../../docs/makerstack.md) and
[panel specification](../../docs/specification.md).

## Dimensions

The primary controls use **MakerPanel units**, not outside millimeters:

- **`horizontalPitch = 35`**: supported panel's outer width in HP
  (1 HP = 5.08 mm).
- **`verticalUnits = 3`**: length in U, measured across the supported panel's
  outer span (1 U = 44.45 mm).
- **`layers = 3`**: depth as a layer count **including the base**, matching
  MakerStack. Every additional layer adds a 1U (44.45 mm) seating interval.

The resulting default outside dimensions are **189.4 x 144.95 x 106.9 mm**
before decorative relief or mounting tabs. Bottom is Z=0, rear is +Y;
the depth/layer direction is Z.

- Outside vertical corners have a subtle **2 mm radius**, shared by the floor,
  walls and rim collar. `corner_radius = 0` restores square corners. Rail
  centerlines, mounting interfaces and the outside width/length stay unchanged.
- Outside width is `horizontalPitch * 5.08 + 11.6` mm. Outside length is
  `verticalUnits * 44.45 + 11.6` mm. The extra space houses the rail supports,
  walls and assembly clearance; it is not additional usable HP/U.
- Default rims support 35HP x 3U panels: 166.8 mm X and 122.35 mm Y center spacing.
- The floor is 3 mm thick. The base seating plane is Z=18 mm with the
  optional cyberdeck rear mount disabled.
- Upper tier count is `layers - 1`. Total outside depth is
  `base_z + (layers - 1) * 44.45` mm.
- Defaults give two upper tiers, each 44.45 mm tall, with seating planes
  Z=18, 62.45 and 106.9 mm. There is no separate top-rim or shell part.
- Walls meet at each seating plane; columns and locating keys engage the
  rail below. The top tier has the same rim as every other upper tier.

Use whole units: at least **24HP, 2U and two layers**. Minimum outside
dimensions are 133.52 x 100.5 x 62.45 mm with the rear-panel option disabled.
The wider outside collar does not move rail
centerlines. Fixed rail/interface dimensions are hidden, not user settings.

HP and U both size the supported panel, with rail-center spacing one 11 mm
rail width smaller on each axis. A 35HP rim therefore matches the side-rail
spacing of a 35HP cyberdeck bay. The enclosure walls extend 5.8 mm beyond
the panel on each side, before relief or tabs; reserve that outside clearance.
Earlier rail-center-sized tiers at the same HP setting are 11 mm wider.
Regenerate all mating tiers together.

Tier spacing is **not equipment clearance**. Subtract supports, panels,
components, cables and assembly margins. Panels or equipment can prevent
access to lower tier fasteners; assemble and service from the top down.

## Controls

| Control | Default | Purpose |
| --- | --- | --- |
| `horizontalPitch` | 35 HP | Supported panel's outer width |
| `verticalUnits` | 3 U | Length across the supported panel's outer span |
| `layers` | 3 | Depth in layers, including the base; each added layer is 44.45 mm |
| `part` | `assembly` | Preview or manufacturing output listed below |
| `greebles` | true | Show or hide decorative relief on all four walls, including the base |
| `greeble_style` | Cyberpunk | Cyberpunk, Spaceship, Aircraft, Steampunk or None |
| `mounting` | `none` | `none`, `tabs` or `keyslots`, on the bottom/base only |
| `sbc` | `none` | Internal floor screw patterns: `none`, `nano`, `pi`, `latte`, `all` |
| `power_panel` | false | Replace the base rear rail with the cyberdeck universal rear-panel interface |
| `filament_color` | Dark Green | Preview color, not material selection |

Splitting is automatic for an assumed **220 x 220 mm usable XY bed**.
Bed size, split counts and tile coordinates are implementation details, not
Customizer controls. Female dovetails have **zero clearance** by default;
print the fit coupon and qualify the fit before making the full kit.
Source/CLI overrides remain available for other printers or material-specific
fit adjustments, but are not required for normal preview or ZIP downloads.

**Cyberpunk** keeps the original clipped armor, diagonal louvers and circuit
traces. **Spaceship** adds angular hull panels with recessed cooling slots.
**Aircraft** uses swept stiffeners and rivet rows. **Steampunk** uses cog covers
with recessed hubs.

On larger faces (at least 96 x 44 mm of usable decoration area), Spaceship
uses a hexagonal grid and Steampunk uses meshing gears and banded pipes.
Smaller faces
retain the compact designs.

Patterns scale to the base and tier faces. Relief stays within **1.2 mm** of
the walls; slots and recesses are decorative, not ventilation holes.
The patterns use the [shared greeble helper](../../makerpanel/greebles.scad),
also used by the [Mission Panel](../mission_panel/README.md).
With `power_panel` enabled, rear base decoration is kept
outside the panel's full width plus a 2 mm border on each side, leaving its
recesses and screw access clear. Seating planes and rail interfaces remain
clear. Beveled relief flanks support upright base and inverted tier printing without
changing the bed-sizing allowance. Greebles are enabled by default.

## Bottom mounting

Both mounting options are part of the **base only**, with screw axes along
Z. No mounting tabs or keyholes are added to the tier walls.

**Tabs:** four flat floor-level lugs at X=+/-width/4 and the front/back
edges. Each extends 8 mm beyond the footprint, is 3 mm thick, and has a
4.5 mm vertical through hole centered 4 mm beyond the edge. Their undersides
are flush with the floor at Z=0, so they print upright with the base.
Use appropriate washers and independently qualified fasteners/support.

**Keyslots:** four keyholes through the bottom floor at
X=+/-width/4, Y=+/-length/6. Each has an 8 mm head entry and a 4.5 mm stem
extending 8 mm in +Y. Present the underside to the mounting surface, pass
the screw heads through the entries, then slide the box in -Y so the fixed
screws enter the stems. Heads bear against the inside of the 3 mm floor.
Reserve inside clearance for heads and tools. These are through-holes, not
blind pockets; check actual head diameter, shank, protrusion and retention.
Add independently qualified anti-slide retention for the mounting orientation.

Neither option is a rated wall mount or a sealing feature.

## Cyberdeck rear-panel option

Set **`power_panel = true`** to match the universal rear-frame interface
in the cyberdeck's `rear_panel_geometry.scad`, using its reusable
`rear_panel.scad` standalone default dimensions. The parameter name is
retained for saved configurations; it no longer means a 20HP x 1U MakerPanel.
**No outer plate, inner insert or connectors are rendered.**

Enable `power_panel` in the
[browser customizer](https://makerpanel.tech/customizer.html?panel=makerstack_control_box)
to inspect the rear opening, plate recesses and screw lands.

The base tier's rear MakerRail **between the corner pillars is removed**.
Only the rear corner joint pads remain for the existing top-down tier
connections. Front/side base rails and every upper tier's rear rail remain
unchanged. Do not rely on the removed rail to support another flat panel.

The rear wall is thickened **inward to 17 mm** around the mounting area,
without changing the outside box footprint. The mounting geometry has:

- A nominal **160 mm-wide, 30 mm-high frame**; plate edges are trimmed
  2 mm at the bottom and 1.5 mm at the top, giving a 26.5 mm-high plate.
- Matching **outer and inner 2 mm-deep recesses**, each 160.4 x 26.9 mm
  including 0.2 mm per-side fit clearance. The asymmetry of the trims is
  preserved on both faces, without flipping their vertical datums.
- A **132.75 x 26 mm universal through-opening**. Its width reserves each
  8 mm end inset, a 5.25 mm screw-head envelope and a 3 mm screw spar margin,
  exactly as the reference frame does.
- **Two end screw positions at X=+/-72 mm**, both on the opening's horizontal
  centerline. Opposing **2.5 mm blind pilots** start at each recessed seating
  face and extend 6 mm, preserving a **1 mm central web** between them.
- **13 mm between the two seating faces**, matching the reusable inner
  insert's default boss depth. Inner and outer plate thickness is 2 mm.

The interface hardware center is Z=21.4 mm on the rear (+Y) face.
The panel profile bounds are Z=8.4 to 34.9 mm; the universal opening runs
from Z=8.4 to 34.4 mm. Outer and inner recessed seating faces are respectively
2 mm and 15 mm inward from the outside wall. All geometry is derived from
these datums, not the MakerPanel corner-hole layout.

Fabricate matching outer/inner plates from the cyberdeck rear-panel model;
no dependency on that external checkout is needed to render this box.
These dimensions target its standalone defaults, not every configurable
deck bay. Verify actual plate width, frame height, boss depth, screw length,
plastic pilot fit and connector clearance before fabrication.

The clear span **between the inside faces of the rear pillars must exceed
166.8 mm**, accommodating the panel plus its reinforced border. Too-small
boxes fail explicitly rather than scaling the panel or hiding collisions.
This requires at least **38HP**, corresponding to **204.64 mm outside
width**. Increase the default 35HP width before enabling this option.
Older millimeter-based Customizer configurations should be recreated using
`horizontalPitch`, `verticalUnits` and `layers`; width means the supported
panel's outer HP span rather than the outside wall dimension.

Enabling this option derives a **39.8 mm-tall base**, so the minimum two-layer
box is **84.25 mm** deep. Layer count and 44.45 mm upper-tier pitch stay
unchanged. At the default three layers, total depth increases from 106.9 mm
to **128.7 mm**. Website ZIP exports include the same `layers - 1` upper-tier
copies. Disabling the option restores the 18 mm base.

Base MxN pieces include the rebate, reinforcing wall, bores and rail removal.
Keep settings identical across the kit. The large horizontal opening needs
removable supports or a separately qualified bridging process when the base
is printed upright. Leave access to remove supports before fitting the panel.
Reserve inside space for connector bodies, terminals, insulation, cables and
strain relief; none of those envelopes are modeled. The box remains an
**unrated low-voltage prototype**, not a mains-rated enclosure.

## SBC mounting on the floor

Choose `sbc = "nano"` (Jetson Nano), `"pi"` (Raspberry Pi),
`"latte"` (LattePanda Alpha/Beta), or `"all"` for the combined template.
The default `"none"` keeps the floor solid. These **vertical through holes**
are in the base floor only, not the walls or upper tiers. Use separate
spacers and suitable screws; no printed pedestals or heat-set inserts are added.

The [shared SBC helper](../../makerpanel/sbc_mounts.scad) is also used by the
[Mount Panel](../mount_panel/README.md). It reuses MakerStack's board table
and matches the cyberdeck mounting layout: 90 x 70 mm for Nano, 58 x 49 mm
for Pi, and 108 x 74 mm for LattePanda Alpha/Beta. Pi is shifted +25 mm
along X to align with LattePanda's right mounting edge, without the
cyberdeck's bay translation or rotation. Hole diameters are 2.8 mm for
Nano/Pi and 3.3 mm for LattePanda at the default 0.3 mm diametral clearance.
Verify against the exact board revision before printing.

Selected boards must fit in the central bay inside the rails, with a 2 mm
margin. Patterns that do not fit fail explicitly. Floor keyslots reserve
their full entry/slide region plus a 2 mm web: conflicting SBC combinations
also fail explicitly. For the default box, use external `mounting="none"`
or `"tabs"` with `sbc="all"`; resize if keyslots are required.

The same holes appear in complete base layouts and individual `base_MxN`
pieces. Keep all settings identical across the kit. Reserve space above
and below the floor for screw heads, spacer hardware, board components,
cables and assembly tools; nominal tier pitch alone does not ensure fit.

## Parts and MxN export

| `part` | Output |
| --- | --- |
| `assembly` | Actual base and wall-bearing tiers in assembled coordinates |
| `exploded` | Same tiers separated vertically by 20 mm for inspection |
| `makerpanel` | Print layout of every base piece; the repository base-selector convention |
| `tier` | Print layout of every piece for one upper tier, inverted |
| `base_MxN` | Host-expanded base-piece array |
| `tier_MxN` | Host-expanded upper-tier-piece array |
| `joint` | Two dovetail fit coupons |

`makerpanel` means the enclosure base, not a standard removable flat panel.
The print layouts span multiple beds; split into objects in the slicer.

The **Part Selection** dropdown follows the `cyberdeck.scad` convention:
templates such as `tier_MxN` also accept concrete **zero-based** tokens
such as `tier_2x1` or `base_0x0`. Templates preview tile 0,0; concrete tokens
select other pieces without exposing split controls. Out-of-range and empty interior cells intentionally emit
no geometry for host discovery; malformed/unknown selectors fail explicitly.

In the website, select **`base_MxN` and `tier_MxN`** in the download list.
One ZIP contains separately named files for all nonempty cells and all
required upper-tier copies, for example `base-x1-y1.stl` and
`tier-2-x3-y2.stl`. Filenames use one-based coordinates for readability;
`parameters.json` records the concrete zero-based selectors.
Contextual views and full-bed layouts are unchecked by default.
The fit coupon is included by default.

Every axis is divided into equal spans. Automatic counts include conservative
space for tongues, decorative relief, and base tabs. Source/CLI overrides
must still fit the assumed or overridden bed or the model rejects them.
Rail centerlines, slots and
walls are clipped using the same mating dovetail masks; slots are not cloned.

Example: **96HP x 7U x four layers**, greebles enabled and tabs selected,
produces an outside size of 499.28 x 322.75 x 151.35 mm and an automatic
**3 x 2** grid on the assumed 220 mm bed: six base groups and six groups per
upper tier. There are three identical 44.45 mm upper tiers, so the complete
kit has 24 groups plus
the fit coupon. Ring interiors are skipped. A group can contain disconnected
strips; retain them and join them at their corresponding assembly positions.
Check printer Z capacity separately; the upper-tier print includes the
1 mm locating key beyond its nominal pitch.

## Printing and assembly

1. Print and qualify the dovetail coupon and the shared MakerStack joint.
2. Print all base pieces upright and upper-tier pieces inverted, as exported.
   The rim seating plane is on the bed for upper-tier exports. The nut channel
   closes at a 45-degree peak in this orientation, with no flat channel ceiling
   to bridge. This does not remove the need to qualify other bridges.
3. Join each tier's equal grid pieces. East/north edges have tongues;
   west/south receive sockets. **Slide parallel to Z** in assembled
   coordinates, not laterally through the narrow dovetail neck.
4. Qualify axial seam retention with material-compatible bonding or another
   independently qualified method. Dovetails do not lock axial sliding.
5. Install the base mounting hardware before adding upper tiers or equipment.
6. Load and turn the four column nuts in the lower rail. Lower the next
   wall-bearing tier onto it and tighten the four top-down column screws.
   Repeat for each upper tier, then fit ordinary MakerPanels.

Tier and base seams must stay aligned. No wall shell is lowered over the
stack. Reaching a lower tier requires removing the tiers above it.
Keep corner slots and the slender-driver paths clear.

Budget four M3 screws and matching nuts **per upper tier** plus separate
panel/mounting hardware. The shared reference joint models M3x12 screws,
5 x 8 x 2 mm nuts, 5.5 mm heads, 6.2 mm shafts and a 4 mm slender driver.
These are prototype hardware envelopes, not guaranteed commercial fits.
Verify screw engagement, nut rotation and driver reach before full prints.

The column locating nubs are **5.7 x 5.7 x 1 mm square keys**, with 0.6 mm
clearance per side within the 6.9 mm MakerRail opening. The screw bores,
seating heights and reserved rail openings are unchanged.
Column bodies are **11 x 11 mm**, matching the MakerRail width rather
than extending into the cavity. The wider rail supports and enclosure walls
remain unchanged.

Qualify rail-slot bridges, inverted screw-seat bridges, seam fit, floor
warping, wall stiffness and elephant-foot clearance. Decorative relief flanks are sloped;
tabs print flat with the floor. Brims reduce the available bed envelope.
No cable openings or electronics are modeled; optional SBC holes provide
attachment points, not a component-clearance model.

## Validation and limitations

Run `node --test tests/makerstack-control-box.test.mjs tests/customizer.test.mjs`
from the repository root. Tests compile actual meshes, check tier walls and
rim interfaces, zero-clearance dovetails and optional fitting gaps, bed bounds, bottom mounting geometry,
unit-driven footprints and layer counts, concrete MxN tokens and complete ZIP contents.

This is a low-voltage, unrated prototype, not a mains enclosure, weatherproof
case or certified mount. Physically qualify fit, seam retention, fasteners,
driver access, creep, temperature, stiffness and electrical insulation.
MIT, as for the repository.

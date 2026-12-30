<!--
Copyright (c) 2026 Ranch Hand Robotics, LLC.
SPDX-License-Identifier: MIT
-->

# Example part selectors

Every panel sample uses the exact selector `part = "makerpanel"` for its
3D mounting/measuring base, without attached preview components or separate
fabrication parts. Existing assembly defaults remain `assembly`; standalone
base defaults are `makerpanel`. Geometry module names have not been renamed:
the shared library already defines `makerpanel()`.

| Sample | Default | Other Customizer outputs (unchanged) |
| --- | --- | --- |
| [Antenna](Antenna/antenna.scad) | `assembly` | `assembly`, `panel_2d` |
| [Grid plate](grid_plate/GridPlate.scad) | `makerpanel` | `panel_2d` |
| [MakerStack control box](makerstack_control_box/MakerStackControlBox.scad) | `assembly` | `exploded`, `tier`, `base_MxN`, `tier_MxN`, `joint` |
| [Mission Panel](mission_panel/MissionPanel.scad) | `assembly` | None |
| [Iris](iris_keyboard/IrisMakerPanel.scad) | `assembly` | `assembly`, `iris_keyboard_laser` |
| [Joystick](joystick/design/joystick.scad) | `assembly` | `assembly`, `panel_2d` |
| [LilyGo screen](lilygo_screen_4_7_s3/lilygo_screen.scad) | `assembly` | `assembly`, `lilygo_screen`, `lilygo_pcb` |
| [LilyGo encoder](lilygo_t-encoder-pro/design/lilygo_t-encoder-pro.scad) | `makerpanel` | None |
| [Articulated monitor](articulated_monitor_panel/monitor.scad) | `assembly` | `assembly`, `vesa_panel`, `brace`, `brace_2d` |
| [Fixed monitor](fixed_monitor_panel/fixed_monitor_panel.scad) | `assembly` | `assembly`, `bottom` |
| [Generic keyboard](generic_keyboard_panel/generic_keyboard_panel.scad) | `assembly` | `assembly`, `bottom` |
| [Mouse pad](mouse_panel/MousePadPanel.scad) | `makerpanel` | `mousepad_panel_laser`, `assembly` |
| [Mount panel](mount_panel/mount_panel.scad) | `makerpanel` | `panel_2d` |
| [Power](power_panel/PowerPanel.scad) | `makerpanel` | `panel_2d` |
| [Prime79](prime79_panel/prime97_panel.scad) | `assembly` | `assembly`, `prime79_keyboard_laser` |
| [Rack faceplate](rail_panel/RailPanel.scad) | `makerpanel` | `rail_panel_2d` |
| [Stream Deck](streamdeck_panel/streamdeck_panel.scad) | `assembly` | `assembly`, `bottom` |
| [Stud / pin compatible](stud_compatible_panel/StudCompatiblePanel.scad) | `makerpanel` | `panel_2d` |
| [Switch](switch_panel/switch_panel.scad) | `assembly` | `assembly`, `panel_2d` |
| [Trackball](trackball_panel/trackball_panel.scad) | `makerpanel` | `panel_2d`, `assembly`, `footprint` |
| [Vent](vent_panel/VentPanel.scad) | `makerpanel` | `panel_2d` |

The monitor also retains its scripted pose, hardware, and pad outputs listed
in its [README](articulated_monitor_panel/README.md#exports-and-validation). All existing
2D selector names remain unchanged. Former 3D base selector names are not
aliases; use `makerpanel` when scripting these samples.

## Filament colors

Each example exposes its own `filament_color` dropdown, defaulting to
`Dark Green`, for both desktop OpenSCAD and the website customizer. Color names
and hex values live in `FILAMENT_COLORS` in
[`makerpanel/common.scad`](../makerpanel/common.scad).
Examples apply `color(filament_color_to_hex(filament_color))` to printed outputs.
Assemblies containing reference hardware color their printed parts individually;
do not wrap the entire assembly in a filament color, because OpenSCAD overrides
nested hardware and screen colors with the outer color.

When adding a palette color, update the shared mapping and the examples'
dropdown comments. Keep those lists in sync; the source regression checks
verify them. Rebuild the customizer assets to update the website's palette.
The website's 3D preview uses that same mapping and preserves the chosen color
across light/dark theme changes. STL and SVG downloads do not carry filament
material colors; `parameters.json` records the choice.

## Coordinates and scope

Assembly and `makerpanel` use the same primary base coordinates. Iris keeps
one panel at the standalone origin and places its mirrored companion one
panel width along +X. This translates the former centered-pair preview by
half a panel width without changing either half or their relative placement.
Trackball keeps its panel untransformed in both outputs; only the background
footprint sits below the panel. The measurement gauge keeps its existing
corner origin and is a reference tool, not a rail-mountable panel.

`keyboard/cmx.scad` and `keyboard/kinst_mf34.scad` are keycap/keyboard helpers,
not mounting panels. They and vendored `vent_panel/IsoGridScad` and
`stud_compatible_panel/MCAD` are excluded.
No HP/U dimensions, mounting holes, clearances, or fabrication geometry are
redefined by this selector convention.

The control box's `makerpanel` is its solid floor with integral base-tier
rails, not a flat removable panel. Wall-bearing `tier` parts form the enclosure;
bottom mounting tabs/keyslots are confined to the base. See its
[assembly and printing guide](makerstack_control_box/README.md).

The [Mission Panel](mission_panel/README.md) is a single shallow 14 mm rail tier
with no floor or 1U column extension. Its thicker outer skirt extends 1 mm beyond the rail outline;
flush mounting shoulders and locating nubs engage matching rails.
Both `assembly` and `makerpanel` keep the model upright; choose print orientation in the slicer.

## Printed outside-edge chamfers

Printable panel plates have a **45° inward chamfer** around their outside
perimeter, beginning **1.2 mm above each plate's underside**. The lower
1.2 mm retains the original footprint. A 3 mm plate therefore has a 1.8 mm
inset at its top edge; plates at or below 1.2 mm remain square-edged.

The bevel applies to the panel body, including the monitor's separate VESA
face and the rack rail's outside perimeter. Component openings, mounting holes,
and internal grid edges are not individually chamfered. Existing 2D/laser
outputs remain unchanged. Gauges, component references, tabs, support walls,
and the Stream Deck rear retainer do not receive panel-edge bevels.

The shared `makerpanel()` API enables this with `chamfer_start=1.2`; its
default remains square-edged for other library callers. Examples with their
own 2D cutouts use `panel_extrude()` to intersect the straight cutout profile
with a beveled outside envelope.

Check fastener bearing material before printing: the chamfer reduces upper
edge land. Standard 3 mm plates retain approximately 1.95 mm between a
3.5 mm rail hole and the top perimeter (slightly below the specification's
2 mm guideline). At 6 mm thickness the requested 4.8 mm inset can open those
bores into the outside edge. The bevel is not silently capped to avoid this.

The fixed monitor and generic keyboard are explicit exceptions in
`top_mount_only` mode: their thicker recessed bases retain the original
1.8 mm outside inset to preserve rail-hole bearing land.

## Source regression checks

From the repository root, run `node.exe --test examples/part-selectors.test.cjs`.
These checks cover the complete sample inventory, defaults, Customizer options,
base dispatch, retained outputs, and source-level assembly/base alignment.
They do not compile SCAD or certify meshes, fit, or strength. Use the URDF
renderer for screenshot and geometry validation when available.

`node.exe --test tests/panel-chamfers.test.mjs` checks chamfer adoption and
source-derived cross-section dimensions, including thin plates and the
rail perimeter.
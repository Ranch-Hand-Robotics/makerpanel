---
title: Fixed Monitor Panel
category: Visual Feedback
horizontalPitch: 53
verticalUnits: 4
description: >-
  Two-piece fixed-tilt monitor enclosure with configurable frame and PCB
  clearance, side HDMI/USB openings, and concealed cable pockets.
---

# Fixed monitor panel

[fixed_monitor_panel.scad](fixed_monitor_panel.scad) holds a flat monitor
between a front retaining lip and a separate rear bearing rim. The top
enclosure integrates the MakerPanel mounting base. Four panel-normal M3
through-bolts attach the bottom retainer beneath that base; these are not
monitor screws. The fabrication tilt defaults to 15 degrees and is not
an articulation mechanism.

**Prototype, not load-rated.** Measure the display, bezel, PCB, connector
bodies, cable bends, and fasteners before fabrication. Do not clamp glass,
active display area, exposed components, or unsupported PCB edges.

## Monitor presets

| `monitor_model` | Frame width x height x thickness | Combined HDMI/USB opening |
| --- | --- | --- |
| `large` (default) | 230 x 143 x 8 mm | Left; starts 85.5 mm from top; 33 mm long; drops 7 mm behind frame back |
| `pcb` | 135 x 77 x 8 mm nominal cavity | Right; starts 13 mm from top; 44 mm long; drops 7 mm behind frame back, plus bounded PCB expansion |
| `custom` | `custom_width` x `custom_height` x `frame_thickness` | Disabled until a cable side is selected |

`frame_thickness` is adjustable for **all** models; its Customizer range is
3-10 mm. `custom_width` and `custom_height` default to 130 and 77 mm.
These are rectangular frame envelopes, not active screen dimensions.
Irregular boards can use conservative per-edge flange relief; there is
no automatic shape recognition or inferred supplier geometry.

The minimum requested base is 35 HP/2.5U. The model enlarges it as needed
for the enclosure, retainer bolts, and independent rail mounting strips:

- `large` with `top_mount_only = false`: **64 HP/4U**, or
  **325.12 x 177.8 mm**.
- `large` with `top_mount_only = true` (default): **53 HP/4U**, or
  **269.24 x 177.8 mm**, including the full 20 mm cable pocket.
- `pcb` with `top_mount_only = false`: **45 HP/2.5U**, or
  **228.6 x 111.125 mm**.
- `pcb` with `top_mount_only = true`: **35 HP/2.5U**, or
  **177.8 x 111.125 mm**, with the default single 20 mm cable pocket.

The gallery describes the large preset assembly, not the minimum input.
Increasing `horizontalPitch` or `verticalUnits` enlarges the base; smaller
requests cannot shrink it into the enclosure. Flange and cable dimensions
also affect the minimum. `tilt_angle` supports 0-25 degrees.

## Top Mount Only

`top_mount_only` defaults to `true` to mount the assembled panel on a flat
surface without printed parts projecting beneath the MakerPanel bottom
at Z = 0. Set it to `false` for the normal underhanging retainer.
Use `assembly_gap = 0` for this assembled fit check; a positive gap
intentionally lowers the retainer for an exploded preview.

- For `large` and `pcb`, the complete enclosure (including its asymmetric cable
  pocket) is centered on the base instead of centering the PCB alone.
  Four 9 mm square retainer bolt tabs extend at the top and bottom,
  clear of the rail-mounting corners, instead of using wide side flanges.
  `rear_tab_overlap = 1` mm joins each tab to the flange; bolts and
  recessed nuts share those tab centers. The large preset fits 53 HP;
  the PCB preset honors the 35 HP request without reducing either model's
  monitor void, display opening, or 20 mm cable space.
  Larger cable pockets, additional sides, or PCB flange relief can
  increase the minimum HP. Custom models and non-top-mount configurations
  retain their original side flanges and placement.
  This changes the large top-mount enclosure position and retainer bolt
  pattern: print both parts together; do not mix the new compact retainer
  with an older wide-flange shell.
- At the default 15-degree tilt, `large` uses a **21 mm base** to leave
  an uninterrupted lower bracket beneath the rear electronics. The `pcb`
  preset retains its **9.9 mm base**. Both bottom flanges are flush at Z = 0.
  Thickness is rounded upward to 0.1 mm and limited by
  `top_mount_max_depth` (default 30 mm for `large`, 9.9 mm otherwise).
- Clearance uses each opening's actual position, length, and rear drop,
  rather than treating every connector as if it were at the lowest edge.
  The rear plate stops at the frame's ends in this mode, retaining its
  full **3 mm minimum thickness and 3 mm bearing overlap** (the PCB fit
  extension adds 4 mm thickness toward the screen). Walls and nut-pocket
  support thickness are not reduced.
- `panel_depth` remains the requested minimum. If the frame, flange,
  connector layout, or tilt cannot fit within `top_mount_max_depth`,
  rendering fails explicitly rather than making parts underhang or
  silently exceeding the thickness limit. The PCB preset at zero tilt
  cannot meet its default limit with the same 3 mm retaining plate;
  increase the tilt or allow a higher depth limit for that configuration.
- The bottom cup's flange fits an underside recess with
  `rear_insert_clearance` around it. Its bottom face is flush at **Z = 0**;
  the normal central and side-pocket underside openings remain open.
  The recess follows the compact bolt tabs for large and PCB top mounts.
- The low top-lip edge still touches the MakerPanel's top surface.
  The option does not change `tilt_angle`.
- The base bevel retains the original **1.8 mm top inset** rather than
  cutting a full-height chamfer through the thicker base's mounting holes.
- Four underside hexagonal pockets recess the retainer nuts. The defaults
  are `mount_nut_width = 5.8` mm across flats and `mount_nut_depth = 2.6` mm
  for nominal M3 nuts. Measure your hardware. The inset flange thickens
  to leave at least `mount_nut_skin = 1.2` mm above those recesses.

Install the cup, nuts, and retainer bolts **before** placing the assembly
against the flat surface. Select bolt lengths that do not project below
Z = 0. A supporting surface must still provide appropriate cable routing
or passthrough space; this option removes underhanging printed geometry,
not the cables or the need for access. The large preset also raises its
rear electronics above the bottom bracket as described below.
Fit checks do not establish unchanged strength: confirm slicer dimensions,
printed fit, material suitability, and load-bearing behavior before use.

## Cable openings and concealed space

Coordinates are **+Y monitor top, -Y bottom, +Z screen-facing**, before
the fabrication tilt. Every `*_top` value is the distance from the
monitor's **top edge to the start of the opening**, not its center.
Lengths run down the side. Rear drops are measured normal to the monitor
back, not vertically in the assembled world coordinates.

- `cable_1_side = "preset"` selects the preset's side. Choose `left`,
  `right`, or `none` to override it.
- `cable_1_top = -1` and `cable_1_length = -1` use the preset measurements;
  nonnegative top offsets and positive lengths override them.
  The large preset's 33 mm slit is extended 1.5 mm at each end of the
  original 30 mm opening, keeping its center unchanged.
- `cable_2_side` defaults to `none`. Enable it for a separate USB or HDMI
  opening on either side using `cable_2_top`, `cable_2_length`, and
  `cable_2_rear_drop`. Both openings may share a side.
- Both rear-drop controls default to **7 mm beyond the frame back**.
  `cable_front_overlap = 1` also clears 1 mm toward the screen from
  that back. `cable_clearance = 0.5` pads the opening at both length
  ends and both depth faces without changing the nominal measurements.
- `cable_inward_reach = 6` connects the opening through the rear support
  rim to the central underside cavity. Openings must preserve the
  top/bottom corner support zones; invalid dimensions produce assertions.
- For `pcb` only, `pcb_cable_expansion = 3` adds up to **3 mm on every
  edge** of the side rectangle, beyond the normal clearance (6 mm extra
  length and depth when unobstructed). It stops at the top/bottom bearing
  bands, the underside of the front lip, and, in top-mount mode, Z = 0.
  The existing outside walls remain intact. This is relief within the
  existing void, not a guarantee of 3 mm extra connector clearance beyond
  its boundaries, and does not increase the base thickness or depth limit.

Each enabled side gets a **20 mm usable cable pocket**
(`cable_side_space`) beyond the inner sleeve wall. Its roof extends past
the monitor edge to hide the plugs; its outside wall stays closed.
The opening connects the frame edge to that pocket **inside** the enclosure,
not through its outer wall. A hollow chamber below the rear bearing rim
connects the pockets to the large underside passthrough.

The **low edge of the top retaining lip touches the MakerPanel top**.
Frame thickness and cable depth do not raise that edge. Instead, the
bottom retainer takes up the depth beneath the lip; the monitor back and
cable envelopes may extend below the MakerPanel through its loading
opening. A continuous cup connects the inclined rear bearing frame to the
flat underside flange, following the Stream Deck retainer construction.
Its perimeter is enclosed rather than supported on four isolated webs.
The center and cable pockets remain open underneath; the cup is not a
solid wedge or a sealed box.

Pocket width is a provisional cable-fit control: the supplied 7 mm rear
drops do not specify plug projection or bend radius. Increase the space
after measuring actual cables, and leave sufficient clearance **below**
the MakerPanel for the bottom retainer, connectors, and cable bends.

## Frame and PCB fit

The front opening is independent of the enclosing frame/PCB void:

- `display_opening_width` and `display_opening_height` specify the actual
  centered front aperture in mm, measured in the monitor plane.
- Each defaults to **0**, independently using the model's default:
  **122 x 76 mm** for `pcb`; the corresponding frame dimension minus
  twice `retention_lip = 2.5` mm for `large` and `custom`.
- The PCB opening encloses the **135 x 77 mm** board in its unchanged
  **136.2 x 78.2 mm** loading void. It leaves **6.5 mm** nominal overlap
  at each side and only **0.5 mm** at the top and bottom. Verify printed
  retention and safe bearing surfaces; this is not a strength guarantee.
- Set either dimension explicitly to override its model default.
- Explicit dimensions are used directly, without added clearance or
  another lip subtraction. They must be positive and smaller than the
  frame on both axes, leaving overlap on every edge; invalid values fail
  with an assertion. `retention_lip` controls automatic sizing for
  `large` and `custom`, not the PCB preset or explicit aperture dimensions.

These controls apply to all monitor models. They do not change the rear
rim, PCB flange relief, cable positions, enclosure size, or mounting holes.
The opening stays centered on the frame; asymmetric display offsets are
not modeled. Verify that its surrounding lip bears on safe surfaces,
not glass or exposed PCB components.

The rear bearing rim overlaps by `rear_support_width = 3` mm except at
the cable openings. Reduce these only after verifying a safe bearing
surface that does not obscure the screen or contact components.

The PCB preset's loading bore is **136.2 x 78.2 mm**, including fit
clearance; the default front viewing opening is **122 x 76 mm** and the rear
bearing opening is **129 x 71 mm**. The bearing overlap is measured from
the nominal frame edge; insertion clearance adds 0.3 mm to the inserted
rim's material width. The separate flat bolt flange uses **9 mm**
side extensions (`rear_flange_width`) for M3 bores and recessed nuts,
or 9 mm square top/bottom tabs in large/PCB top-mount mode. The 3 mm bearing
overlap does not narrow those mounting ears.

`module_clearance = 0.6` mm per side allows rear insertion.
`rear_seat_clearance = 0.2` mm adds axial play between the frame and rear
rim. Use a suitable thin compliant pad on safe bearing surfaces to take
up that play; tightening the flange bolts does not intentionally crush
the monitor. There is no inherited Stream Deck seat recess or tab pattern.

For `pcb`, `pcb_rear_extension = 4` extends the bearing rim **4 mm toward
the screen**, perpendicular to the monitor plane. The original 3 mm plate
becomes 7 mm deep; its back envelope, mounting flange, bolt positions,
loading bore, and base thickness do not move. The bearing face changes
from -8.2 to -4.2 mm at the nominal 8 mm cavity depth, retaining the
0.2 mm seat clearance. The optional monitor preview reflects this shorter
seated stack. Set the extension to 0 for the original fit, or tune it to
the measured PCB stack; it must be nonnegative and smaller than
`frame_thickness`. Large/custom presets do not use either PCB fit adjustment.

The `pcb` preset does **not** invent a flange size. Set:

- `pcb_flange_left`, `pcb_flange_right`, `pcb_flange_top`, and
  `pcb_flange_bottom`: projections beyond the measured frame, default 0.
- `pcb_flange_thickness`: axial thickness, default 1.6 mm.
- `pcb_flange_front_from_back`: distance toward the screen from the
  frame back to the flange's front face, default 0.

The flange extends rearward from that front face by its thickness.
The top loading path clears its larger envelope; the bottom clears its
external perimeter without removing the frame's central bearing rim.
Check component protrusions and actual bearing surfaces separately.
All-zero projections disable flange relief.

### Large monitor rear PCB and connector housing

The `large` preset captures the monitor frame, not the PCB. Its existing
standoffs, PCB, and connector housing need a rear clearance envelope:

- `large_pcb_width = 115` mm covers the left half of the 230 mm monitor,
  **viewed from the screen**.
- `large_pcb_top = 75` mm and `large_pcb_height = 60` mm place it from
  75 to 135 mm below the top, ending **8 mm above the bottom**.
- The upper tier, from **75 to 105 mm below the top**, uses
  `large_pcb_rear_depth = 13` mm behind the monitor.
- At `large_pcb_step_top = 105` mm below the top, the lower tier begins.
  It runs to 135 mm with `large_pcb_lower_rear_depth = 9` mm behind
  the monitor. Both depths are additional to the 8 mm frame: the upper
  tier reaches 21 mm behind its front plane and the lower tier 17 mm.
  Clearance overlaps the tiers at the step so there is no insertion gap.
- The clearance extends outward into the left connector pocket, with
  `module_clearance = 0.6` mm on every face. The existing HDMI/USB slit
  remains unchanged; this separate relief clears the larger rear housing.

Both printed parts subtract the same tilted envelope, including any
intersecting MakerPanel base and left rear bearing material. The top,
bottom, and right frame supports remain; no PCB screw holes or printed
standoffs are added. The other monitor presets are unchanged.

In Top Mount Only mode, the base automatically thickens to **21 mm**
at the default 15-degree tilt. The lowest face of the PCB clearance stays
at least `rear_plate_depth = 3` mm **above the top of the bottom flange**.
The cable openings use the same bridge allowance. This leaves an
uninterrupted lower bracket beneath the pocket instead of cutting through
its bottom; the underside remains flush at Z = 0 and the electronics no
longer need an opening in the supporting surface. Cable routing still does.
The frame, front lip, and upper enclosure rise with the thicker base;
PCB dimensions and the monitor's tilt do not change. Both tiers are
checked independently, including clearance at the step. The stepped
profile saves **3.9 mm** compared with a 13 mm-deep pocket over the full
height. Increasing rear depth or moving the pocket downward can increase
the required base thickness. The step must stay inside the PCB height;
the lower tier must be positive and no deeper than the upper tier.
Reprint both parts together; the previous thin shell and retainer do not fit.
`show_monitor` includes a green envelope for this combined rear stack;
it is a clearance preview, not a component-accurate PCB or standoff model.
Verify the remaining bearing surfaces against the real monitor before
printing; this is not a load or retention certification.

## Export and assembly

The existing part names are retained:

| `part` | Output |
| --- | --- |
| `assembly` | Top enclosure and bottom retainer |
| `makerpanel` | Top enclosure with rail-mounting base |
| `bottom` | Enclosed rear retaining cup with open underside, cable pockets, and bolted flange |

`show_monitor` enables a rectangular fit preview. `assembly_gap` lowers
the retainer for an exploded preview; it never changes individual exports.
Print both parts with identical fit settings. No laser-cut version or
guaranteed support-free print orientation is provided.

1. Inspect and test-fit the printed retaining surfaces and cable openings.
2. Insert the monitor from below into the top enclosure's front lip.
3. Connect the cables and route them into the side pockets and downward
   through the underside passthrough.
4. Fit the bottom retainer, then secure its four 3.2 mm through-bores with
   suitable M3 bolts, washers, and nuts. Verify bolt length and access.
5. Fasten the MakerPanel to matching rails; check cable clearance behind
   the panel and inspect for any pressure on glass or PCB components.

The MakerPanel library supplies four **3.5 mm** rail-mounting bores.
The [specification](../../docs/specification.md) remains authoritative;
the current library uses nominal `u_to_mm(u) = u * 44.45`. Tilted shells,
overhangs, and custom sizes need an envelope review rather than a claim
of automatic whole-assembly specification compliance.

## Validation

From the repository root:

```sh
node --test tests/fixed-monitor.test.mjs tests/streamdeck-centering.test.mjs tests/panel-chamfers.test.mjs examples/part-selectors.test.cjs
```

These regression checks cover presets, opening coordinates, cable
clearance, flange positioning, and retained selectors; they are not
strength certification. Re-render both parts after changing fit parameters
and verify their interfaces before printing.

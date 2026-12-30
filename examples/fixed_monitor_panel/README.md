---
title: Fixed Monitor Panel
category: Monitor
horizontalPitch: 55
verticalUnits: 4
description: >-
  Fixed-tilt monitor enclosure with removable capture clips, configurable
  PCB clearance, side HDMI/USB openings, and concealed cable pockets.
otherItemsNeeded:
  - name: M3 x 10mm Flat Head Self Tapping Screws
    url: https://link.amazon/B04SGrO8p
    quantity: 4
    notes: >-
      For the large top-mount capture clips. Verify head fit and screw engagement
      against the blind pilot depth before use; shorten or select another length
      if needed to avoid bottoming out.
    when:
      monitor_model: large
      top_mount_only: true
  - name: M3 T Nuts
    url: https://link.amazon/B03Go05sK
    notes: For panel-to-rail mounting. Order one per rail mounting hole; verify nut fit in your rail.
  - name: M3-0.5x8mm Flat Head Screws
    url: https://link.amazon/B06CMNqVg
    notes: For the 3.6 mm rail bores and 6.5 mm head recesses, not the capture clips. Order one per rail mounting hole; verify length and head fit.
---
<!--
Copyright (c) 2026 Ranch Hand Robotics, LLC.
SPDX-License-Identifier: MIT
-->


# Fixed monitor panel

[fixed_monitor_panel.scad](fixed_monitor_panel.scad) holds a flat monitor
between a front retaining lip and removable rear supports. The large
top-mount preset uses four separate side capture clips instead of a
continuous rear cup; other configurations retain their rear bearing rim. The top
enclosure integrates the MakerPanel mounting base. Four panel-normal M3
fasteners attach the rear supports beneath that base; these are not
monitor screws. All four large top-mount clips screw upward into blind
pilot holes, on both the cable-pocket and outer sides. Other configurations
retain their through-bolts and nuts. The fabrication tilt defaults to 15 degrees and is not
an articulation mechanism.

**Prototype, not load-rated.** Measure the display, bezel, PCB, connector
bodies, cable bends, and fasteners before fabrication. Do not clamp glass,
active display area, exposed components, or unsupported PCB edges.

## Monitor presets

| `monitor_model` | Frame width x height x thickness | Combined HDMI/USB opening |
| --- | --- | --- |
| `large` (default) | 235 x 145 x 8 mm | Left; starts 85.5 mm from top; 33 mm long; drops 7 mm behind frame back |
| `pcb` | 135 x 77 x 3 mm nominal cavity | Right; starts 13 mm from top; 44 mm long; drops 7 mm behind frame back, plus bounded PCB expansion |
| `custom` | `custom_width` x `custom_height` x `custom_thickness` | Disabled |

`monitor_model` is the only geometry selector. Each preset is a table of
measured values (`monitor_spec()` in the SCAD file, read with `spec("key")`):
frame size and thickness, display opening, cable openings, PCB cable
expansion, the large model's rear PCB envelope, and the top-mount depth
limit. Customizer exposes only the part, color, model, size, tilt, top-mount,
and preview controls, plus `custom_width`, `custom_height`, and
`custom_thickness` for the `custom` model. Edit the preset table to change a
measurement. The `pcb` frame thickness is the 3 mm board itself, so its rear
bearing meets the PCB backing; the other models use an 8 mm frame.
These are rectangular frame envelopes, not active screen dimensions.
Irregular boards can use conservative per-edge flange relief; there is
no automatic shape recognition or inferred supplier geometry.

The minimum requested base is 35 HP/2.5U. The model enlarges it as needed
for the enclosure, retainer bolts, and independent rail mounting strips:

- `large` with `top_mount_only = false`: **65 HP/4.5U**, or
  **330.2 x 200.025 mm**.
- `large` with `top_mount_only = true` (default): **55 HP/4U**, or
  **279.4 x 177.8 mm**, retaining the 20 mm cable pocket between the clips.
- `pcb` with `top_mount_only = false`: **45 HP/2.5U**, or
  **228.6 x 111.125 mm**.
- `pcb` with `top_mount_only = true`: **35 HP/2.5U**, or
  **177.8 x 111.125 mm**, with the default single 20 mm cable pocket.

The gallery describes the large preset assembly, not the minimum input.
Increasing `horizontalPitch` or `verticalUnits` enlarges the base; smaller
requests cannot shrink it into the enclosure. Flange and cable dimensions
also affect the minimum. `tilt_angle` supports 0-25 degrees, but large
top-mount configurations must fit within **4U**. Requests or fit adjustments
that exceed that height fail explicitly instead of silently growing the base.
For example, the default large frame fits at 15 degrees but not at 25 degrees.

## Top Mount Only

`top_mount_only` defaults to `true` to mount the assembled panel on a flat
surface without printed parts projecting beneath the MakerPanel bottom
at Z = 0. Set it to `false` for the normal underhanging retainer.
Use `assembly_gap = 0` for this assembled fit check; a positive gap
intentionally lowers the retainer for an exploded preview.

- For `large`, the base is centered on the combined shell and capture-pad
  envelope. Four separate rear clips bear on the monitor's side edges,
  near its top and bottom corners. The left pads and fasteners fit within
  the cable pocket; the right pads extend slightly beyond the monitor
  sleeve. Local rounded mounting bosses join the pads to the shell.
  The continuous front bezel and cable cover remain unchanged, while
  eliminating the rear cup and external cable-side ears reduces the
  base from 57 HP to **55 HP**.
  The PCB preset still centers its enclosure and retains its top/bottom
  bolt tabs, honoring the 35 HP request.
  Neither preset reduces the monitor void or display opening. The large
  pocket remains 20 mm wide between its localized corner mounts; that
  space is not unobstructed at the clip locations.
  Larger cable pockets, additional sides, or PCB flange relief can
  increase the minimum HP. Custom models and non-top-mount configurations
  retain their original side flanges and placement.
  Print the shell and all its matching supports together; older retainers
  and shells have incompatible bolt patterns and recesses.
- Both top-mount presets now use a **3 mm MakerPanel base**, with four
  localized bosses instead of a thick perimeter. Their pad pockets have
  2 mm rounded corners, a 3 mm surrounding lower wall, and 2 mm rounded
  boss top edges. The sleeve extends down to join the thin base.
  Monitor elevation, cable space, and bearing geometry are unchanged.
  At the default 15-degree tilt, `large` retains a **13.7 mm mounting height**,
  allowing rear electronics and cable relief to cut through the lower bracket.
  The clearance envelopes stay at or above Z = 0, without an extra bridge
  beneath them. The `pcb`
  preset retains its **9.9 mm mounting height**. These are the boss heights,
  not the thickness of the outer rim. Both bottom flanges are flush at Z = 0.
  Mounting height is rounded upward to 0.1 mm and limited by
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
- Each large capture clip's 9 mm rounded pad and arm fits its own underside
  recess with `rear_insert_clearance`. Its pad is flush at **Z = 0**.
  The clips retain **3 mm bearing thickness and overlap**, with
  `capture_tab_length = 8` mm of contact along each side near the corners.
  The default lower clips fit in the 10 mm gap beneath the rear PCB.
  Cable openings must remain between those corner contact bands; invalid
  pocket widths or contact lengths fail explicitly rather than deleting
  a clip. Openings must also clear the complete mounting bosses, not
  just the bearing patches. `rear_tab_overlap = 1` mm joins each arm to
  its flat bolt pad,
  leaving the nut recess and bolt seat clear.
- For other configurations, the bottom cup's flange fits an underside recess with
  `rear_insert_clearance` around it. Its bottom face is flush at **Z = 0**;
  the normal central and side-pocket underside openings remain open.
  The recess follows the compact bolt tabs for PCB top mounts.
- The low top-lip edge stays at the calculated mounting height above Z = 0;
  thinning the base does not lower the monitor or change `tilt_angle`.
- The thin base retains its **1.8 mm top inset**. Rail countersinks now start
  1.45 mm below its actual 3 mm top face, not below the taller boss tops.
  Head-access bores above that face clear any nearby boss overhang without
  cutting into the retainer pad pockets.
- All four large top-mount clips use bottom-driven M3 screws directly into plastic.
  Their shell bosses have **2.5 mm diameter, 6 mm deep blind pilot holes**
  (`clip_screw_diameter`, `clip_screw_depth`), starting at the top of
  the clip recess. Neither side has clip screw openings through the front.
  The model requires at least `mount_nut_skin` of solid material above
  each blind end within its local boss. No nuts or inserts are used
  for these mounts. Test the pilot fit in your printed material.
- Other configurations use underside hexagonal pockets for retainer nuts. The defaults
  are `mount_nut_width = 5.8` mm across flats and `mount_nut_depth = 2.6` mm
  for nominal M3 nuts. Measure your hardware. The inset flange thickens
  to leave at least `mount_nut_skin = 1.2` mm above those recesses.
  All four large top-mount clips instead have **round screw-head counterbores**, using the
  same circumscribed diameter (about **6.7 mm**) and **2.6 mm depth**.
  Choose low-profile M3 heads that fit entirely within these pockets.
  Other presets retain all four hexagonal nut pockets.

Install the clips or cup, nuts, and retainer bolts **before** placing the assembly
against the flat surface. Select bolt lengths that do not project below
Z = 0. A supporting surface must still provide appropriate cable routing
or passthrough space; this option removes underhanging printed geometry,
not the cables or the need for access. The large preset's rear electronics
can interrupt the bottom bracket as described below.
Fit checks do not establish unchanged strength: confirm slicer dimensions,
printed fit, material suitability, and load-bearing behavior before use.

## Cable openings and concealed space

Coordinates are **+Y monitor top, -Y bottom, +Z screen-facing**, before
the fabrication tilt. Every `*_top` value is the distance from the
monitor's **top edge to the start of the opening**, not its center.
Lengths run down the side. Rear drops are measured normal to the monitor
back, not vertically in the assembled world coordinates.

- `cable_1_*` (side, top, length) comes from the model's table row.
  The large preset's 33 mm slit is extended 1.5 mm at each end of the
  original 30 mm opening, keeping its center unchanged.
- `cable_2_*` is `none` in every preset; a second opening is enabled by
  setting its side in the table. Both openings may share a side.
- Both rear drops are **7 mm beyond the frame back**.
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

The **low edge of the top retaining lip stays at the calculated mounting height**.
Frame thickness and cable depth do not raise that edge. Instead, the
bottom retainer takes up the depth beneath the lip; the monitor back and
cable envelopes may extend below the MakerPanel through its loading
opening. In the large top-mount preset, four discrete clips connect the inclined
rear bearing patches to flush bolt pads; the center and most of the
perimeter remain open underneath. Other configurations use a continuous
cup connecting the inclined rear bearing frame to the flat underside
flange, following the Stream Deck retainer construction. That cup is
not a solid wedge or a sealed box.

Pocket width is a provisional cable-fit control: the supplied 7 mm rear
drops do not specify plug projection or bend radius. Increase the space
after measuring actual cables, and leave sufficient clearance **below**
the MakerPanel for the bottom retainer, connectors, and cable bends.

## Frame and PCB fit

The front opening is independent of the enclosing frame/PCB void:

- `opening_width` and `opening_height` in the model table specify the actual
  centered front aperture in mm, measured in the monitor plane.
- A value of **0** uses the default:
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

The rear bearing rim, or each large top-mount clip's bearing patch,
overlaps the frame by `rear_support_width = 3` mm. Reduce this only after
verifying a safe bearing
surface that does not obscure the screen or contact components.

The PCB preset's loading bore is **136.2 x 78.2 mm**, including fit
clearance; the default front viewing opening is **122 x 76 mm** and the rear
bearing opening is **129 x 71 mm**. The bearing overlap is measured from
the nominal frame edge; insertion clearance adds 0.3 mm to the inserted
rim's material width. The separate flat bolt flange uses **9 mm**
side extensions (`rear_flange_width`) for M3 bores and recessed nuts,
or 9 mm square tabs in large/PCB top-mount mode. The 3 mm bearing
overlap does not narrow those mounting ears.

`module_clearance = 0.6` mm per side allows rear insertion.
`rear_seat_clearance = 0.2` mm adds axial play between the frame and rear
rim. Use a suitable thin compliant pad on safe bearing surfaces to take
up that play; tightening the flange bolts does not intentionally crush
the monitor. There is no inherited Stream Deck seat recess or tab pattern.

For `pcb`, the 3 mm `thickness` (the board thickness) makes the shell's
frame cavity 5 mm shorter than the 8 mm used by other models, so the rear
bearing meets the PCB backing without raising the inner frame or using a
rear-extension fudge factor. Cable openings and flange relief follow the
cavity, the bearing face sits at -3.2 mm (retaining the 0.2 mm seat
clearance), and the required panel depth drops accordingly. Change the
table value if the measured board is thicker.
Large/custom presets do not use PCB cable expansion.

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

- `large_pcb_width = 115` mm covers the left portion of the 235 mm monitor,
  **viewed from the screen**.
- `large_pcb_top = 75` mm and `large_pcb_height = 60` mm place it from
  75 to 135 mm below the top, ending **10 mm above the bottom**.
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

The shell and rear supports subtract the same tilted envelope, including
any intersecting MakerPanel base. Large top-mount clips contact only the
clear corner side bands, outside this PCB envelope. No PCB screw holes
or printed standoffs are added. The other monitor presets are unchanged.

In Top Mount Only mode, the sleeve and local bosses use the minimum height that keeps
the rear bearing, PCB clearance, cable openings, and recessed fasteners
at or above Z = 0, rounded upward to 0.1 mm: **13.7 mm** with the default
15-degree tilt. There is no additional bridge beneath the PCB or cables.
Those clearances can notch the shell's base; the large top-mount preset
has no continuous bottom flange. The underside remains flush and
the electronics do not project through the supporting surface; cables
still need routing space. The 3 mm rear bearing thickness and overlap
are unchanged away from the intentional openings.

Both PCB tiers are checked independently, including clearance at the step.
Increasing rear depth or moving the pocket downward can increase the
required mounting height. The step must stay inside the PCB height;
the lower tier must be positive and no deeper than the upper tier.
The large retainer's independent side clips provide room within the 4U
height limit, with an 11 mm rail strip clear of their recesses along each end.
**Reprint the shell and all four matching clips**: their bolt pattern,
mounting bosses, and recesses are incompatible with previous retainers.
`show_monitor` includes a green envelope for this combined rear stack;
it is a clearance preview, not a component-accurate PCB or standoff model.
Verify the remaining bearing surfaces against the real monitor before
printing; this is not a load or retention certification.

## Export and assembly

The existing part names are retained:

| `part` | Output |
| --- | --- |
| `assembly` | Top enclosure and matching rear supports |
| `makerpanel` | Top enclosure with rail-mounting base |
| `bottom` | Four separate capture clips for large top mounts; rear retaining cup for other configurations |

`show_monitor` enables a rectangular fit preview. `assembly_gap` lowers
the retainer for an exploded preview; it never changes individual exports.
For large top mounts, `bottom` exports four disconnected clips in a compact
2-by-2 print layout with at least 3 mm between their XY bounds. Left/right
and top/bottom ordering matches the assembly when viewed from above (+Z).
The `assembly` view keeps the clips at their actual mounting locations.
Only XY placement changes for export; clip shapes and Z orientation stay
unchanged. Split them into objects in the slicer, keep track
of each corner, and orient them for fabrication. They are not four
interchangeable copies. Print the shell and supports with identical fit
settings. No laser-cut version or
guaranteed support-free print orientation is provided.

Re-export the `makerpanel` and its matching `bottom` for the low-profile
base and rounded pads. The large preset still exports four capture clips;
the PCB preset still exports its continuous bearing rim with rounded bolt
tabs and recessed nuts. Normal underhanging configurations retain their
original flange geometry and 3 mm base.

1. Inspect and test-fit the printed retaining surfaces and cable openings.
2. Insert the monitor from below into the top enclosure's front lip.
3. Connect the cables and route them into the side pockets and downward
   through the underside passthrough.
4. Fit the four capture clips (or the other presets' bottom cup).
   For all four large top-mount clips, drive suitable M3 screws upward through
   the 3.2 mm clip clearance holes into the shell's blind pilots.
   **M3 x 6 mm** is a starting point for the default stack; measure your
   screw heads and verify engagement without bottoming out. Do not force
   screws through the closed ends or overtighten the plastic.
   Other configurations retain all four through-bolts and recessed nuts.
   Measure each stack and verify screw-head and tool access. Reprint the
   shell and matching clips; previous outer clips have nut pockets
   rather than screw-head recesses.
5. Fasten the MakerPanel to matching rails; check cable clearance behind
   the panel and inspect for any pressure on glass or PCB components.

This example uses four **3.6 mm clearance bores** for M3 rail-mounting
screws (`panel_mount_diameter`), at the library's unchanged corner centers.
Each has a **90-degree front countersink**, **6.5 mm mouth diameter**
(`panel_mount_head_diameter`) and **1.45 mm depth** by default, so a
matching flat-head screw can sit flush. These are separate from the
bottom-driven clip screws. Measure the actual screw heads before printing.
Invalid countersinks that would break through the base or beveled outer
edges fail explicitly. The shared library's 3.5 mm default is unchanged.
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

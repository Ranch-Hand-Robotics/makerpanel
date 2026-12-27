# Rail fab block (prototype)

[RailFabBlock.scad](RailFabBlock.scad) generates a printed forming jig for
the **10-inch and 19-inch [RailPanel](../../examples/rail_panel/README.md)**,
from 1U to 4U in half-U steps. Keep the repository root on OpenSCAD's library
search path. This is workshop prototype tooling, not a load-rated press die.

## Three tools

- **Base:** a rack-outline frame with the same EIA mounting slots as the blank.
  At its top surface, the inner shoulder is tangent to RailPanel's perforated
  bend line. Below the tangent the opening is undersized by `bendRadius`
  on each long side, with a quarter-round transition. The short ends are not
  bend shoulders.
- **Upper:** a matching clamp frame with blunt-pointed 5 mm locating dowels.
  The dowels pass through selected existing MakerRail slots and into blind
  receivers in the base; they do not pass through solid ribs or bend holes.
  The inner guide opening is undersized. A relief pocket on its underside
  leaves the flanges free while the material outside the bend lines is clamped.
- **Center:** a tapered-entry punch that passes through the upper guide.
  Above the taper, parallel faces leave a gap of
  `sheetThickness + formingClearance` to each base wall. The straight land,
  not the taper, finishes the fold toward 90 degrees. A wider cap seats on the
  upper frame to stop travel after the straight land passes below the flange.
  There is no springback overbend.

The forming axis is Z; the rail length is X. The blank rests at
`Z = baseThickness`, with its front face upward: the flanges are pressed
downward/rearward. `assembly` shows the tools with a sheet-thickness gap
between the clamp faces, but does **not** simulate the blank or its deformation.
`pressPosition` moves the punch from above the guide (0) to its stop (1).
`exploded` separates the tools for inspection.

## Match the blank before printing

| Parameter | Default | Meaning |
| --- | --- | --- |
| `rackWidthInches` | 10 | 10- or 19-inch standard rack outline |
| `verticalUnits` | 1 | Same outside U height as RailPanel |
| `sheetThickness` | 3 mm | **Measured** sheet thickness; nominal library thickness is not a measurement |
| `flangeDepth` | 4 mm | Match the blank's 3-5 mm flat inner flange |
| `bendRadius` | 0.5 mm | Prototype inside radius; qualify for the actual alloy and thickness |
| `formingClearance` | 0.15 mm | Additional clearance per side beyond sheet thickness |
| `guideClearance` | 0.25 mm | Per-side punch-to-upper-guide clearance |
| `dowelClearance` | 0.2 mm | Radial receiver clearance |
| `dovetailClearance` | 0.15 mm | Per-side sliding-joint clearance |

The punch must overlap the flat flange to start bending:
`flangeDepth > bendRadius + sheetThickness + formingClearance`.
Its tapered tip automatically narrows to fit between the flat flange edges. Invalid
combinations stop with an assertion rather than exporting a nonfunctional die.
For example, a 3 mm flange with 3 mm sheet cannot satisfy the first condition.
Do not reduce the material's required bend radius merely to pass this check;
change the blank or use different tooling. The default 0.5 mm radius is a
geometric starting point, **not** an alloy or forming-force recommendation.

The 16 mm base and 14 mm upper frame are named Hidden dimensions. The
6 mm-deep receivers have 0.5 mm bottom clearance. Dowel centers use the same
shared slot-layout function as the actual rail, avoiding split joints.
Fit allowances are printer-dependent, not a guarantee of fit or strength.

## Printing and dovetails

`base`, `upper`, and `center` export the **complete** tools. The upper is
automatically flipped so its dowels print upward; the center prints cap-down
with its taper upward. All individual outputs start at Z=0.

For individual pieces, select the export patterns **`base_MxN`**,
**`upper_MxN`**, or **`center_MxN`**. M is the zero-based length section along
X; N is the bar within that section (0 for a whole end section or lower
middle bar, 1 for an upper middle bar). These replace the manual
`sectionIndex` / `barIndex` controls and the former `*_piece` selections.

- Auto (`sections = 0`): **10-inch = one section**, **19-inch = three sections**.
- A complete 10-inch frame is 254 mm long and needs at least that much bed
  travel; `printBedLength` defaults to 256 mm. For a 220 mm printer set
  `sections = 2`, `printBedLength = 220`.
- A 19-inch third is 160.87 mm long before its dovetail. The longest frame
  piece is **166.87 mm**, including its 6 mm tongue, so it fits a 180 mm bed
  at 1U. The U height must also fit the selected square bed envelope.
- Every join uses the repository's Z-sliding dovetail. Print-fit and retain
  the joints against Z sliding before loading the assembly.

**Open rings cannot have a connected middle section without blocking the
forming opening.** For three-section frames export:

| Tool | M | N | Result |
| --- | --- | --- | --- |
| Base / upper | 0 | 0 | Left end, connected U-shape |
| Base / upper | 1 | 0, then 1 | Separate lower and upper middle bars |
| Base / upper | 2 | 0 | Right end, connected U-shape |
| Center | 0, 1, 2 | 0 | Three connected punch sections |

Thus a 19-inch set has **four base pieces, four upper pieces, and three
center pieces**, in three length sections. No temporary crossbar obstructs
the punch. With one or two sections there is no separate middle-bar output.

The exporter probes N first, then advances M. A 19-inch base exports
`base_0x0.stl`, `base_1x0.stl`, `base_1x1.stl`, and `base_2x0.stl`;
the upper uses the same indices. The punch exports `center_0x0.stl`,
`center_1x0.stl`, and `center_2x0.stl`. An unsplit tool exports only its
`0x0` piece.

Selecting a literal pattern in OpenSCAD shows a spaced print-layout preview.
For a single desktop export, set `part` to a concrete name such as
`"upper_1x1"`. Each concrete name produces one connected, Z=0 print piece.
Valid out-of-range probes (for example `base_0x1`, `base_1x2` or `base_3x0`
for a three-section base) deliberately produce no geometry, ending that row
or the export. Malformed names still report an error.

Use dense, well-bonded prints and inspect the shoulders, guide, dowels and
joints. Qualify print orientation and material using a short representative
forming test; the CAD does not predict layer adhesion or tool life. Back the
base and load the center with rigid, flat platens that support all sections.
Dovetails locate the sections; they are not a substitute for external
fixturing or a validated structural joint.

## Using the jig

1. Remove all temporary bridges from the laser-cut blank. Deburr the slots,
   bend perforations and flange ends. Let the blank cool completely.
2. Dry-fit the upper dowels through the unloaded rail slots into the base.
   The clamp faces must seat without forcing the dowels or crushing the ribs.
3. Lay the blank on the base, front face up. Fit the upper and clamp the
   frames together outside the forming opening. The matching EIA slots can
   accept suitable through-fasteners and washers; fasteners are not included.
   Keep hardware and fixtures out of the punch and its cap's travel.
4. On a scrap coupon of the same sheet, apply a slow, evenly distributed
   load through a flat platen. Check the bend line, cracking, print movement,
   extraction and finished angle. Stop if the tool yields or the force is
   unsuitable; do not hammer the printed jig or assume it can handle a
   powered press. Keep hands away from pinch points and use eye protection.
5. Only after qualifying the setup, form the rail. Withdraw the center,
   release the clamp and lift off the upper. Deal with springback separately.

The model verifies nominal geometric clearance, not bending force, finished
dimensions, springback, print strength or suitability for a particular metal.
In particular, the reference 3 mm sheet may require tooling much stronger
than a printed jig. Use appropriately rated metal tooling if the coupon
test or material data does not support this approach.

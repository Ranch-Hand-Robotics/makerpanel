---
title: Power Panel
category: Power
description: >-
  MakerPanel with selectable paired powerCON, IEC C14, keyed Anderson
  Powerpole, or antenna cutouts, adapted from rear-interface connector geometry.
otherItemsNeeded:
  - name: IEC C14 power inlet
    url: https://link.amazon/B0bh8KdOa
    quantity: 1
    notes: Verify cutout dimensions, mounting-hole spacing, and electrical ratings before assembly.
    when:
      type: AC Computer Power cable
  - name: PowerPole 45
    url: https://link.amazon/B02TqDRSY
    notes: Verify housing dimensions, retention, and electrical ratings for your application.
    when:
      type: Anderson Powerpole
  - name: Neutronic PowerCON Panel Inlets
    url: https://link.amazon/B06WRKPR5
    notes: Verify housing dimensions, retention, and electrical ratings for your application.
    when: 
      type: Neutrik powerCON
  - name: M3 T Nuts
    url: https://link.amazon/B03Go05sK
    notes: For panel-to-rail mounting. Order one per rail mounting hole; verify nut fit in your rail.
  - name: M3-0.5x8mm Flat Head Screws
    url: https://link.amazon/B06CMNqVg
    notes: For panel-to-rail mounting. Order one per rail mounting hole; verify length and head fit for your panel and rail.
---

# Power Panel

[PowerPanel.scad](PowerPanel.scad) adapts rear-interface connector designs
into a flat MakerPanel; see the source credit below.
It follows the [vent panel](../vent_panel/README.md) example structure and
uses the shared MakerPanel outline and mounting holes by default.
The `cyberdeck` style reproduces the configured rear-panel outer skin and
inner insert from `deck_nokari/designs/cyberdeck.scad` without requiring that
checkout. It does not include the deck frame or a rear MakerRail interface.

## Customization

- Set `type` to `Neutrik powerCON`, `AC Computer Power cable` (IEC C14),
  `Anderson Powerpole`, or `Antenna`.
- The Antenna option provides a centered horizontal row in either style.
  Set `antennaCount` (0-16, default 4), `antennaHoleDiameter` (default 8 mm),
  and `antennaSpacing` (default 20 mm center-to-center). A count of 0 leaves
  a blank panel; 1 places a single hole at the center. Hole diameters are
  finished dimensions, independent of `connectorClearance`.
  The cyberdeck holes align through both skins and the insert boss.
  Oversized rows fail explicitly: increase the panel width or reduce the count,
  spacing, or diameter. MakerPanel rows retain an 11 mm mounting margin on
  each edge; cyberdeck rows must fit its universal passthrough and skin trims.
- Adjust `horizontalPitch`, `verticalUnits`, and `panelThickness`.
  The default is **20 HP × 1U**, or **101.6 × 44.45 × 3 mm**.
- The powerCON option retains two 24 mm nominal body openings, 42 mm
  center spacing, and diagonal flange holes on a 24 × 19 mm pattern.
- The IEC C14 option retains a 27.5 × 20 mm nominal opening with 1.5 mm
  corner radii and mounting holes spaced 40 mm apart.
- `connectorClearance` adds 0.4 mm to the powerCON/IEC opening dimensions
  and the nominal 3.2 mm connector mounting-hole diameter.
- The Powerpole option retains a 16 × 8 mm bonded-pair opening and a
  dovetail key on its +X side. Its separate `powerpoleFitClearance` adds
  0.15 mm per side. It has no connector screw holes or retention bracket.
- Each connector's dimensions and spacing remain independently adjustable.
  Changing panel size does not scale the connector cutouts.
- Set `style = "cyberdeck"` for the rear-panel geometry. Both styles use
  **two** powerCON openings, controlled by `powerconPairSpacing` (42 mm by
  default). The cyberdeck style retains the source's **four** flange holes
  per connector; the MakerPanel uses diagonal two-hole patterns.
  The pair is an intentional change from the source deck's single connector.
- Cyberdeck dimensions are independent of HP/U and `panelThickness`.
  The snapshot matches the source's default eligible bay 0: **150.4 mm** wide,
  **30 mm** nominal frame height, trimmed to Y = **-13 to +13.5 mm**.
  `rearPanelThickness` defaults to **2 mm**, and `rearPanelBossDepth` to
  **13 mm**, giving a **15 mm** inner insert and **17 mm** assembled stack.
  The two **2.75 mm** mounting holes are at X = **+/-67.2 mm**, Y = 0.
  `rearPanelFitClearance` is **0.2 mm** per frame-facing boss edge.
  These dimensions are a snapshot, not a live link to later deck changes.

## Cyberdeck presets

[PowerPanel.json](PowerPanel.json) contains four OpenSCAD Customizer presets:
`Cyberdeck - powerCON`, `Cyberdeck - IEC C14`, `Cyberdeck - Powerpole`, and
`Cyberdeck - Antenna`. Open [PowerPanel.scad](PowerPanel.scad) and select the
preset in the Customizer. All use `style = "cyberdeck"` and `part = "assembly"`;
the antenna preset has four 8 mm holes spaced 20 mm apart. Parameters not
listed in a preset retain the SCAD defaults.

For command-line export from this directory, select a preset with `-p` and
`-P`, then override the part for fabrication:

```powershell
openscad -p PowerPanel.json -P "Cyberdeck - powerCON" -D 'part="outer"' -o powercon-outer.stl PowerPanel.scad
openscad -p PowerPanel.json -P "Cyberdeck - powerCON" -D 'part="inner"' -o powercon-inner.stl PowerPanel.scad
```

## Outputs and mounting

- `part = "makerpanel"`: the selected style's 3D panel, flat on Z = 0
  (outer skin for cyberdeck).
- `part = "panel_2d"`: the selected style's outer profile for SVG/DXF export.
- `part = "outer"`: cyberdeck outer skin, flat on Z = 0.
- `part = "inner"`: cyberdeck insert, flange-down on Z = 0, with its fitted
  passthrough boss and the source's rounded, sloped-roof top-channel clearance.
- `part = "assembly"`: the selected style's panel; for `cyberdeck`, also places
  the inner insert behind the outer skin, with their connector cutouts aligned.
  Export `outer` and `inner` separately for fabrication.

The MakerPanel is centered in XY, with all openings cut through its thickness.
The former rear-panel vertical axis is now panel Y. The MakerPanel library
provides four 3.5 mm mounting holes inset 5.5 mm from adjacent edges.
As with `vent_panel`, keep the repository's `makerpanel` library available
on the OpenSCAD library path.

The [MakerStack Control Box rear interface](../makerstack_control_box/README.md#cyberdeck-rear-panel-option)
instead uses the cyberdeck's universal two-skin rear-panel geometry.
The `makerpanel` style is **not interchangeable** with those rear plates.
The cyberdeck snapshot uses the source deck's **150.4 mm** plate width, not
the control box's **160 mm** rear interface; adjust `rearPanelWidth` to match
the host before exporting a control-box insert.

## Fabrication notes

Verify dimensions against the exact connector manufacturer's drawing and
test the fit before fabrication. Maintain at least 2 mm of material at
edges, avoid overlap with the panel mounting holes and rails, and allow
space for connector flanges, terminals, insulation, and cable bends.
The library and [specification](../../docs/specification.md) use U x 44.45 mm
for panel height; 3U produces 133.35 mm.

These are mechanical cutout templates, not an electrically certified
assembly. Mains-powered builds require suitably rated connectors,
enclosures, materials, grounding where applicable, and strain relief.
The original Powerpole opening assumes bonded housings and adhesive
retention; assess retention and electrical safety for the intended use.

## Attribution and license

Connector geometry is adapted from Ranch Hand Robotics'
`Ranch-Hand-Robotics/deck_nomad` project (source repository currently unavailable), specifically
the `designs/cyberdeck.scad` rear-interface modules. Changes replace the deck's
rear wall and placement transforms with an HP/U MakerPanel and expose
the extracted dimensions through the Customizer. The optional cyberdeck style
also preserves the rear-panel trims, screw lands, insert boss and top-channel
profile from the local `deck_nokari/designs/cyberdeck.scad` build.

This adapted design retains the source project's
[CC BY-NC-SA 4.0 license](https://creativecommons.org/licenses/by-nc-sa/4.0/).
It is provided as-is, without warranties. The shared MakerPanel library
retains its own license.
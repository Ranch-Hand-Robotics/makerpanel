// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// PowerPanel
// Adapted from rear-interface connector geometry; source credited in README.md.
// See README.md for attribution, changes, and fabrication notes.

include <makerpanel/common.scad>
include <makerpanel/panel.scad>
use <makerpanel/rear_panel.scad>

/* [Part Selection] */
part = "assembly"; // [assembly, makerpanel, panel_2d, outer, inner]
style = "makerpanel"; // [makerpanel, cyberdeck]

/* [Panel] */
// Filament color
filament_color = "Dark Green"; // [Lilac Purple, Dark Green, Ivory White, Marine Blue, Charcoal, Desert Tan, Dark Red, Ash Gray, Latte Brown, Dark Chocolate]
horizontalPitch = 20; // [4:1:80] MakerPanel width in HP
verticalUnits = 1; // [1:1:8] MakerPanel height in U
panelThickness = 3; // [1:0.5:6] Panel thickness in millimeters

/* [Connector] */
// Connector type
type = "Neutrik powerCON"; // [Neutrik powerCON, AC Computer Power cable, Anderson Powerpole, Antenna, Rear Maker Rail]

/* [Antenna] */
antennaCount = 4; // [0:1:16]
antennaHoleDiameter = 8; // [4:0.5:20] Finished passthrough diameter in millimeters
antennaSpacing = 20; // [10:1:40] Hole-center spacing in millimeters
antennaPowercon = false;
antennaPowerconRight = true;
antennaPowerconGap = 10; // [1:1:30]
antennaInsideDiameter = 8; // [4:0.5:30]

/* [Hidden] */
module hidden() {}

/* [Connector Mounting] */
// Added to body and mounting-hole diameters or IEC opening dimensions.
connectorClearance = 0.4; // [0:0.1:1.5]
connectorMountHoleDiameter = 3.2; // [2.5:0.1:4]

/* [Neutrik powerCON] */
powerconBodyDiameter = 24; // [22:0.1:26]
powerconPairSpacing = 42; // [35:0.5:60]
powerconMountSpacingX = 24; // [18:0.5:28]
// Rear-panel Z spacing becomes Y spacing on the flat MakerPanel.
powerconMountSpacingY = 19; // [15:0.5:25]

/* [IEC C14] */
iecC14CutoutWidth = 27.5; // [25:0.1:32]
iecC14CutoutHeight = 20; // [18:0.1:24]
iecC14MountSpacing = 40; // [35:0.5:50]

/* [Anderson Powerpole] */
powerpolePairWidth = 16; // [15:0.05:17]
powerpolePairHeight = 8; // [7.5:0.05:9]
// Per-side clearance; independent of connectorClearance.
powerpoleFitClearance = 0.15; // [0:0.05:0.5]
powerpoleKeyDepth = 1.2; // [0.5:0.1:2]
powerpoleKeyHeight = 3; // [1.5:0.1:5]
powerpoleKeyTaper = 0.5; // [0:0.1:1]

/* [Cyberdeck Rear Panel] */
// Snapshot of cyberdeck.scad's configured bay 0; independent of HP/U sizing.
rearPanelWidth = 160;
rearPanelHeight = 30;
rearPanelThickness = 2;
rearPanelBossDepth = 13;
rearPanelFitClearance = 0.2;
rearPanelBorder = 2;
rearPanelScrewDiameter = 2.75;
rearPanelScrewHeadDiameter = 5.25;
rearPanelScrewMargin = 3;

epsilon = 0.01;

module power_panel_rounded_rect_2d(w, h, r) {
    rr = min(max(0, r), min(w, h) / 2);
    if (rr > epsilon) {
        hull() {
            for (sx = [-1, 1]) {
                for (sy = [-1, 1]) {
                    translate([
                        sx * max(epsilon, w/2 - rr),
                        sy * max(epsilon, h/2 - rr)
                    ])
                        circle(r=rr, $fn=24);
                }
            }
        }
    } else {
        square([w, h], center=true);
    }
}

module power_panel_powercon_cutouts_2d() {
    body_d = powerconBodyDiameter + connectorClearance;
    mount_d = connectorMountHoleDiameter + connectorClearance;

    for (connector_x = [-powerconPairSpacing/2, powerconPairSpacing/2]) {
        translate([connector_x, 0])
            circle(d=body_d, $fn=48);

        // Common Neutrik D-series diagonal two-hole flange pattern.
        for (sign = [-1, 1]) {
            translate([
                connector_x - sign * powerconMountSpacingX/2,
                sign * powerconMountSpacingY/2
            ])
                circle(d=mount_d, $fn=24);
        }
    }
}

module power_panel_iec_c14_cutouts_2d() {
    cut_w = iecC14CutoutWidth + connectorClearance;
    cut_h = iecC14CutoutHeight + connectorClearance;

    power_panel_rounded_rect_2d(cut_w, cut_h, 1.5);
    for (sign = [-1, 1]) {
        translate([sign * iecC14MountSpacing/2, 0])
            circle(
                d=connectorMountHoleDiameter + connectorClearance,
                $fn=24
            );
    }
}

module power_panel_powerpole_cutouts_2d() {
    clearance = max(0, powerpoleFitClearance);
    body_w = powerpolePairWidth + 2*clearance;
    body_h = powerpolePairHeight + 2*clearance;
    key_depth = max(0, powerpoleKeyDepth);
    key_half_h = min(body_h/2, powerpoleKeyHeight/2 + clearance);
    key_taper = min(max(0, powerpoleKeyTaper), key_half_h);

    // Preserve the bonded pair's keyed +X side and adhesive-fit perimeter.
    polygon([
        [-body_w/2, -body_h/2],
        [ body_w/2, -body_h/2],
        [ body_w/2, -key_half_h],
        [ body_w/2 + key_depth, -key_half_h + key_taper],
        [ body_w/2 + key_depth,  key_half_h - key_taper],
        [ body_w/2,  key_half_h],
        [ body_w/2,  body_h/2],
        [-body_w/2,  body_h/2]
    ]);
}

function power_panel_antenna_positions_2d() =
    assert(antennaCount >= 0 && antennaCount == floor(antennaCount),
        "Antenna count must be a nonnegative integer.")
    assert(antennaHoleDiameter > 0, "Antenna hole diameter must be positive.")
    assert(antennaCount <= 1 || antennaSpacing > antennaHoleDiameter,
        "Antenna spacing must exceed the hole diameter.")
    [for (i = [0:1:antennaCount-1])
        [(i - (antennaCount - 1)/2)*antennaSpacing, 0]];

function power_panel_antenna_size() =
    let(positions = power_panel_antenna_positions_2d())
    len(positions) == 0 ? [0, 0] :
        [2*abs(positions[0][0]) + antennaHoleDiameter, antennaHoleDiameter];

module power_panel_antenna_cutouts_2d() {
    for (position = power_panel_antenna_positions_2d())
        translate(position)
            circle(d=antennaHoleDiameter, $fn=48);
}

module power_panel_cutouts_2d() {
    if (type == "Neutrik powerCON") {
        power_panel_powercon_cutouts_2d();
    } else if (type == "AC Computer Power cable") {
        power_panel_iec_c14_cutouts_2d();
    } else if (type == "Anderson Powerpole") {
        power_panel_powerpole_cutouts_2d();
    } else if (type == "Antenna") {
        power_panel_antenna_cutouts_2d();
    }
}

module power_panel_2d() {
    if (style == "cyberdeck") {
        power_panel_rear_2d();
    } else {
        if (type == "Antenna") {
            required = power_panel_antenna_size();
            assert(required[0] <= hp_to_mm(horizontalPitch) - 2*RACK_RAIL_HEIGHT &&
                required[1] <= u_to_mm(verticalUnits) - 2*RACK_RAIL_HEIGHT,
                "Antenna row exceeds the MakerPanel area inside the mounting margins.");
        }
        difference() {
            makerpanel_2d(horizontalPitch, verticalUnits);
            power_panel_cutouts_2d();
        }
    }
}

module power_panel(thickness=panelThickness) {
    if (style == "cyberdeck") {
        power_panel_rear();
    } else {
        panel_extrude([hp_to_mm(horizontalPitch), u_to_mm(verticalUnits)],
            thickness, chamfer_start=1.2)
            power_panel_2d();
    }
}

module power_panel_rear_2d() {
    power_panel_rear(flat=true);
}

module power_panel_rear(inside=false, flat=false) {
    power_panel_rear_geometry(
        inside=inside, flat=flat,
        width=rearPanelWidth, height=rearPanelHeight,
        thickness=rearPanelThickness, boss_depth=rearPanelBossDepth,
        fit=rearPanelFitClearance, border=rearPanelBorder,
        screw_d=rearPanelScrewDiameter,
        screw_head_d=rearPanelScrewHeadDiameter,
        screw_margin=rearPanelScrewMargin, interface=type,
        clearance=connectorClearance, mount_d=connectorMountHoleDiameter,
        powercon_d=powerconBodyDiameter,
        powercon_x=powerconMountSpacingX, powercon_y=powerconMountSpacingY,
        powercon_count=2, powercon_spacing=powerconPairSpacing,
        iec_w=iecC14CutoutWidth, iec_h=iecC14CutoutHeight,
        iec_spacing=iecC14MountSpacing,
        powerpole_w=powerpolePairWidth, powerpole_h=powerpolePairHeight,
        powerpole_fit=powerpoleFitClearance,
        key_depth=powerpoleKeyDepth, key_height=powerpoleKeyHeight,
        key_taper=powerpoleKeyTaper,
        antenna_count=antennaCount, antenna_spacing=antennaSpacing,
        antenna_d=antennaHoleDiameter, antenna_powercon=antennaPowercon,
        antenna_right=antennaPowerconRight, antenna_gap=antennaPowerconGap,
        antenna_inside_d=antennaInsideDiameter,
        rail_slot_width=T_SLOT_WIDTH, rail_slot_height=T_SLOT_HEIGHT,
        rail_support=RACK_SUPPORT_WIDTH, rail_radius=T_SLOT_CORNER_RADIUS
    );
}

module power_panel_assembly() {
    power_panel();
    if (style == "cyberdeck")
        translate([0, 0, 2*rearPanelThickness + rearPanelBossDepth])
            mirror([0, 0, 1])
                power_panel_rear(inside=true);
}

assert(style == "makerpanel" || style == "cyberdeck", "Unknown power panel style.");
assert(type == "Neutrik powerCON" || type == "AC Computer Power cable" ||
    type == "Anderson Powerpole" || type == "Antenna" ||
    type == "Rear Maker Rail", "Unknown power connector type.");
assert(type != "Rear Maker Rail" || style == "cyberdeck",
    "Rear Maker Rail requires the cyberdeck style.");
assert(part == "makerpanel" || part == "panel_2d" || part == "outer" ||
    part == "inner" || part == "assembly", "Unknown power panel part.");

color(filament_color_to_hex(filament_color))
if (part == "panel_2d") {
    power_panel_2d();
} else if (part == "makerpanel") {
    power_panel();
} else if (part == "outer") {
    power_panel_rear();
} else if (part == "inner") {
    power_panel_rear(inside=true);
} else if (part == "assembly") {
    power_panel_assembly();
}
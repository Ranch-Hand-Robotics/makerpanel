// PowerPanel
// Adapted from rear-interface connector geometry; source credited in README.md.
// SPDX-License-Identifier: CC-BY-NC-SA-4.0
// See README.md for attribution, changes, and fabrication notes.

include <makerpanel/common.scad>
include <makerpanel/panel.scad>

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
type = "Neutrik powerCON"; // [Neutrik powerCON, AC Computer Power cable, Anderson Powerpole, Antenna]

/* [Antenna] */
antennaCount = 4; // [0:1:16]
antennaHoleDiameter = 8; // [4:0.5:20] Finished passthrough diameter in millimeters
antennaSpacing = 20; // [10:1:40] Hole-center spacing in millimeters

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
rearPanelWidth = 150.4;
rearPanelHeight = 30;
rearPanelThickness = 2;
rearPanelBossDepth = 13;
rearPanelFitClearance = 0.2;

epsilon = 0.01;
rear_panel_bounds = [-rearPanelHeight/2 + 2, rearPanelHeight/2 - 1.5];
rear_panel_screw_inset = 8;
rear_panel_mount_d = 2.75;
rear_panel_opening = [
    rearPanelWidth - 2*(rear_panel_screw_inset + 5.25/2 + 3),
    rearPanelHeight - 4
];
rear_panel_boss_bounds = [
    [-rear_panel_opening[0]/2 + rearPanelFitClearance,
        max(rear_panel_bounds[0], -rear_panel_opening[1]/2 + rearPanelFitClearance)],
    [rear_panel_opening[0]/2 - rearPanelFitClearance,
        min(rear_panel_bounds[1], rear_panel_opening[1]/2 - rearPanelFitClearance)]
];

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

module power_panel_rear_cutouts_2d() {
    if (type == "Neutrik powerCON") {
        for (connector_x = [-powerconPairSpacing/2, powerconPairSpacing/2])
            translate([connector_x, 0]) {
                circle(d=powerconBodyDiameter + connectorClearance, $fn=48);
                for (sx = [-1, 1], sy = [-1, 1])
                    translate([sx*powerconMountSpacingX/2, sy*powerconMountSpacingY/2])
                        circle(d=connectorMountHoleDiameter + connectorClearance, $fn=24);
            }
    } else {
        power_panel_cutouts_2d();
    }
}

module power_panel_rear_2d() {
    required = type == "Neutrik powerCON"
        ? [powerconPairSpacing +
                max(powerconBodyDiameter, powerconMountSpacingX + connectorMountHoleDiameter)
                + connectorClearance,
            max(powerconBodyDiameter, powerconMountSpacingY + connectorMountHoleDiameter)
                + connectorClearance]
        : type == "AC Computer Power cable"
            ? [max(iecC14CutoutWidth, iecC14MountSpacing + connectorMountHoleDiameter)
                    + connectorClearance,
                max(iecC14CutoutHeight, connectorMountHoleDiameter) + connectorClearance]
            : type == "Antenna"
                ? power_panel_antenna_size()
                : [powerpolePairWidth + 2*powerpoleFitClearance + powerpoleKeyDepth,
                    powerpolePairHeight + 2*powerpoleFitClearance];
    assert(required[0] <= rear_panel_opening[0] &&
        required[1] <= rear_panel_opening[1] &&
        required[1]/2 <= min(-rear_panel_bounds[0], rear_panel_bounds[1]),
        "Selected connector exceeds the cyberdeck rear-panel passthrough.");
    assert(rearPanelThickness > 0 && rearPanelBossDepth > 0 &&
        rearPanelFitClearance >= 0 &&
        rear_panel_boss_bounds[1][0] > rear_panel_boss_bounds[0][0] &&
        rear_panel_boss_bounds[1][1] > rear_panel_boss_bounds[0][1] &&
        rear_panel_screw_inset > rear_panel_mount_d/2,
        "Rear-panel dimensions leave no usable flange or insert boss.");
    difference() {
        translate([0, (rear_panel_bounds[0] + rear_panel_bounds[1])/2])
            square([rearPanelWidth, rear_panel_bounds[1] - rear_panel_bounds[0]],
                center=true);
        for (side = [-1, 1])
            translate([side*(rearPanelWidth/2 - rear_panel_screw_inset), 0])
                circle(d=rear_panel_mount_d, $fn=32);
        power_panel_rear_cutouts_2d();
    }
}

// Exact no-shelf channel section from cyberdeck.scad: 11 x 7 mm,
// 5 mm rounded shoulders, 35-degree roof, limited to 7.15 mm depth.
module power_panel_rear_channel() {
    w = 11/2;
    angle = 35;
    slope = tan(angle);
    factor = 1/cos(angle) - slope;
    depth = min(7 + (w - 5)*slope + 5*(1/cos(angle) - 1), 7.15);
    r = min(5, max(0, (depth - w*slope)/factor));
    roof = rearPanelHeight/2 - depth;
    shoulder = roof + w*slope + r*factor;
    arc = 90 - angle;
    segments = ceil(arc*8/90);
    profile = concat(
        [[-w, rearPanelHeight/2], [w, rearPanelHeight/2]],
        [for (i = [0:1:segments])
            [w - r + r*cos(-min(arc, i*90/8)),
                shoulder + r*sin(-min(arc, i*90/8))]],
        [[0, roof]],
        [for (i = [0:1:segments])
            [-w + r + r*cos(-min(arc, (segments-i)*90/8) - 180),
                shoulder + r*sin(-min(arc, (segments-i)*90/8))]]
    );
    translate([0, 0, rearPanelThickness + rearPanelBossDepth/2])
        rotate([-90, 0, 0])
            rotate([90, 0, 90])
                linear_extrude(height=rearPanelWidth + 2*epsilon, center=true)
                    polygon(profile);
}

module power_panel_rear(inside=false) {
    if (inside) {
        difference() {
            union() {
                linear_extrude(height=rearPanelThickness)
                    power_panel_rear_2d();
                translate([0, 0, rearPanelThickness - epsilon])
                    linear_extrude(height=rearPanelBossDepth + epsilon)
                        intersection() {
                            translate((rear_panel_boss_bounds[0] + rear_panel_boss_bounds[1])/2)
                                square(rear_panel_boss_bounds[1] - rear_panel_boss_bounds[0],
                                    center=true);
                            power_panel_rear_2d();
                        }
            }
            power_panel_rear_channel();
        }
    } else {
        linear_extrude(height=rearPanelThickness)
            power_panel_rear_2d();
    }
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
    type == "Anderson Powerpole" || type == "Antenna", "Unknown power connector type.");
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
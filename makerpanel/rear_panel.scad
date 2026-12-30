// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// Shared rear-panel geometry used by PowerPanel and cyberdeck hosts.

function rear_panel_width_mm(hp=35) = 160 + (hp - 35)*5.08;

function rear_panel_mount_end_inset_mm() = 8;

function rear_panel_bounds(height=30) = [-height/2 + 2, height/2 - 1.5];

function rear_panel_opening(width=160, height=30, border=2,
    screw_head_d=5.25, screw_margin=3) = [
    width - 2*(rear_panel_mount_end_inset_mm() +
        screw_head_d/2 + screw_margin),
    height - 2*border
];

function rear_panel_boss_bounds(width=160, height=30, fit=0.2, border=2,
    screw_head_d=5.25, screw_margin=3) =
    let(
        opening = rear_panel_opening(
            width, height, border, screw_head_d, screw_margin),
        bounds = rear_panel_bounds(height),
        clearance = max(0, fit)
    ) [
        [-opening[0]/2 + clearance,
            max(bounds[0], -opening[1]/2 + clearance)],
        [opening[0]/2 - clearance,
            min(bounds[1], opening[1]/2 - clearance)]
    ];

function rear_panel_antenna_positions_2d(count, spacing, diameter) =
    assert(count >= 0 && count == floor(count),
        "Antenna count must be a nonnegative integer.")
    assert(diameter > 0, "Antenna hole diameter must be positive.")
    assert(count <= 1 || spacing > diameter,
        "Antenna spacing must exceed the hole diameter.")
    [for (i = [0:1:count-1]) [(i - (count - 1)/2)*spacing, 0]];

module rear_panel_antenna_cutouts_2d(count, spacing, diameter) {
    for (position = rear_panel_antenna_positions_2d(count, spacing, diameter))
        translate(position)
            circle(d=diameter, $fn=48);
}

module rear_panel_powercon_cutouts_2d(
    body_d, mount_d, mount_spacing_x, mount_spacing_z
) {
    circle(d=body_d, $fn=48);
    for (sx = [-1, 1], sy = [-1, 1])
        translate([sx*mount_spacing_x/2, sy*mount_spacing_z/2])
            circle(d=mount_d, $fn=24);
}

module rear_panel_iec_c14_cutouts_2d(
    width, height, mount_spacing, mount_d
) {
    hull()
        for (sx = [-1, 1], sy = [-1, 1])
            translate([sx*(width/2 - 1.5), sy*(height/2 - 1.5)])
                circle(r=1.5, $fn=24);
    for (side = [-1, 1])
        translate([side*mount_spacing/2, 0])
            circle(d=mount_d, $fn=24);
}

module rear_panel_powerpole_cutouts_2d(
    width, height, clearance, key_depth, key_height, key_taper
) {
    body_w = width + 2*max(0, clearance);
    body_h = height + 2*max(0, clearance);
    depth = max(0, key_depth);
    half_h = min(body_h/2, key_height/2 + max(0, clearance));
    taper = min(max(0, key_taper), half_h);
    polygon([
        [-body_w/2, -body_h/2], [body_w/2, -body_h/2],
        [body_w/2, -half_h], [body_w/2 + depth, -half_h + taper],
        [body_w/2 + depth, half_h - taper], [body_w/2, half_h],
        [body_w/2, body_h/2], [-body_w/2, body_h/2]
    ]);
}

module rear_panel_rail_cutouts_2d(
    width, slot_width=29.06, slot_height=6.9, support=3, radius=1,
    windows=false
) {
    available = width - 2*support;
    count = max(1, floor((available + support)/(slot_width + support)));
    actual_width = (available - (count - 1)*support)/count;
    assert(actual_width > 2*radius, "Panel is too narrow for rail slots.");
    for (i = [0:1:count-1])
        translate([
            -width/2 + support + i*(actual_width + support), -slot_height/2
        ])
            if (windows) {
                window_width = min(25, actual_width);
                window_count = max(1, round(actual_width/50));
                pitch = window_count == 1 ? 0 :
                    min(50, (actual_width-window_width)/(window_count-1));
                if (window_width >= 20)
                    for (j = [0:1:window_count-1])
                        translate([actual_width/2 +
                            (j-(window_count-1)/2)*pitch, slot_height/2])
                            hull()
                                for (side = [-1, 1])
                                    translate([side*(window_width-
                                        slot_height)/2, 0])
                                        circle(d=slot_height, $fn=48);
            } else
                offset(r=radius)
                    offset(delta=-radius)
                        square([actual_width, slot_height]);
}

module rear_panel_profile_2d(width, bounds_y, screw_positions, screw_d) {
    assert(width > 0 && bounds_y[1] > bounds_y[0],
        "Rear panel dimensions must be positive.");
    difference() {
        translate([0, (bounds_y[0] + bounds_y[1])/2])
            square([width, bounds_y[1] - bounds_y[0]], center=true);
        for (position = screw_positions)
            translate(position)
                circle(d=screw_d, $fn=32);
        children();
    }
}

// Child 0 is the flange profile; child 1 contains channel/cavity cutters.
module rear_panel_print_insert(
    flange_t, boss_depth, boss_bounds, overlap=0.01
) {
    assert(flange_t > 0 && boss_depth > 0,
        "Insert flange thickness and boss depth must be positive.");
    difference() {
        union() {
            linear_extrude(height=flange_t)
                children(0);
            translate([0, 0, flange_t - overlap])
                linear_extrude(height=boss_depth + overlap)
                    intersection() {
                        translate((boss_bounds[0] + boss_bounds[1])/2)
                            square(boss_bounds[1] - boss_bounds[0],
                                center=true);
                        children(0);
                    }
        }
        children(1);
    }
}

function rear_panel_powercon_size(body_d, mount_d, spacing_x, spacing_y) =
    [max(body_d, spacing_x + mount_d),
        max(body_d, spacing_y + mount_d)];

// Layout is [antenna center X, PowerCON center X, combined cutout size].
function rear_panel_antenna_layout(count, spacing, diameter,
    powercon_size, powercon=false, right=true, gap=10) =
    let(
        positions = rear_panel_antenna_positions_2d(
            count, spacing, diameter),
        width = count > 0 ? 2*abs(positions[0][0]) + diameter : 0,
        height = count > 0 ? diameter : 0,
        side = right ? 1 : -1
    )
    !powercon ? [0, 0, [width, height]] :
    count == 0 ? [0, 0, powercon_size] :
    assert(gap > 0, "PowerCON cutout-edge gap must be positive.")
    [-side*(gap + powercon_size[0])/2, side*(width + gap)/2,
        [width + gap + powercon_size[0], max(height, powercon_size[1])]];

function rear_panel_required_size(interface="Rear Maker Rail",
    clearance=0.4, mount_d=3.2, powercon_d=24,
    powercon_x=24, powercon_y=19, iec_w=27.5, iec_h=20, iec_spacing=40,
    powerpole_w=16, powerpole_h=8, powerpole_fit=0.15, key_depth=1.2,
    antenna_count=4, antenna_spacing=20, antenna_d=8,
    antenna_powercon=false, antenna_right=true, antenna_gap=10,
    inside=false, antenna_inside_d=undef) =
    let(
        powercon = rear_panel_powercon_size(powercon_d + clearance,
            mount_d + clearance, powercon_x, powercon_y),
        layout = interface == "Antenna" ? rear_panel_antenna_layout(
            antenna_count, antenna_spacing, antenna_d, powercon,
            antenna_powercon, antenna_right, antenna_gap)
            : [0, 0, [0, 0]],
        diameter = inside && !is_undef(antenna_inside_d)
            ? antenna_inside_d : antenna_d,
        positions = interface == "Antenna"
            ? rear_panel_antenna_positions_2d(
                antenna_count, antenna_spacing, diameter) : [],
        antenna_size = len(positions) > 0
            ? [2*(abs(layout[0]) + abs(positions[0][0])) + diameter,
                diameter] : [0, 0]
    )
    interface == "Rear Maker Rail" ? [35.06, 6.9] :
    interface == "Neutrik powerCON" ? powercon :
    interface == "AC Computer Power cable" ? [
        max(iec_w, iec_spacing + mount_d) + clearance,
        max(iec_h, mount_d) + clearance
    ] :
    interface == "Anderson Powerpole" ? [
        powerpole_w + 2*powerpole_fit + key_depth,
        powerpole_h + 2*powerpole_fit
    ] :
    interface == "Antenna" ? [
        max(layout[2][0], antenna_size[0]),
        max(layout[2][1], antenna_size[1])
    ] : assert(false, "Unknown rear panel interface.") [0, 0];

// No-shelf channel extracted from the deck's rounded, sloped roof.
module rear_panel_channel_cutter(length, width, depth, top_z,
    radius=5, angle=35, roof_clearance=0.15, segments=8) {
    assert(width > 0 && depth > 0 && segments > 0,
        "Channel dimensions and segment count must be positive.");
    assert(angle >= 35 && angle < 90,
        "Channel roof angle must be at least 35 and below 90 degrees.");
    w = width/2;
    limit = depth + roof_clearance;
    assert(radius <= 0 || limit >= w*tan(angle),
        "Channel is too shallow for a pointed roof at the chosen angle.");
    nominal_r = min(max(radius, 0), depth, w);
    extra = (w - nominal_r)*tan(angle) +
        nominal_r*(1/cos(angle) - 1);
    cut_depth = radius > 0 ? min(depth + extra, limit) : depth;
    factor = 1/cos(angle) - tan(angle);
    r = min(nominal_r, max(0, (cut_depth - w*tan(angle))/factor));
    roof = top_z - cut_depth;
    shoulder = roof + w*tan(angle) + r*factor;
    arc = 90 - angle;
    count = ceil(arc*segments/90);
    profile = concat(
        [[-w, top_z], [w, top_z]],
        radius > 0 ? concat(
            r > 0 ? [for (i = [0:1:count])
                [w - r + r*cos(-min(arc, i*90/segments)),
                    shoulder + r*sin(-min(arc, i*90/segments))]]
                : [[w, shoulder]],
            [[0, roof]],
            r > 0 ? [for (i = [0:1:count])
                [-w + r + r*cos(
                    -min(arc, (count-i)*90/segments) - 180),
                    shoulder + r*sin(
                        -min(arc, (count-i)*90/segments))]]
                : [[-w, shoulder]]
        ) : [[w, top_z-depth], [-w, top_z-depth]]
    );
    rotate([90, 0, 90])
        linear_extrude(height=length, center=true)
            polygon(profile);
}

module power_panel_rear_geometry(inside=false, flat=false,
    width=160, height=30, thickness=2, boss_depth=13, fit=0.2,
    border=2, screw_d=2.75, screw_head_d=5.25, screw_margin=3,
    interface="Rear Maker Rail", clearance=0.4, mount_d=3.2,
    powercon_d=24, powercon_x=24, powercon_y=19,
    iec_w=27.5, iec_h=20, iec_spacing=40,
    powerpole_w=16, powerpole_h=8, powerpole_fit=0.15,
    key_depth=1.2, key_height=3, key_taper=0.5,
    antenna_count=4, antenna_spacing=20, antenna_d=8,
    antenna_powercon=false, antenna_right=true, antenna_gap=10,
    antenna_inside_d=undef, channel_width=11, channel_depth=7,
    channel_radius=5, channel_angle=35, roof_clearance=0.15,
    rail_slot_width=29.06, rail_slot_height=6.9,
    rail_support=3, rail_radius=1, overlap=0.01,
    powercon_count=1, powercon_spacing=42) {
    bounds = rear_panel_bounds(height);
    opening = rear_panel_opening(
        width, height, border, screw_head_d, screw_margin);
    boss = rear_panel_boss_bounds(
        width, height, fit, border, screw_head_d, screw_margin);
    connector_required = rear_panel_required_size(
        interface, clearance, mount_d, powercon_d, powercon_x, powercon_y,
        iec_w, iec_h, iec_spacing, powerpole_w, powerpole_h, powerpole_fit,
        key_depth, antenna_count, antenna_spacing, antenna_d,
        antenna_powercon, antenna_right, antenna_gap, inside,
        antenna_inside_d);
    assert(powercon_count >= 1 && powercon_count == floor(powercon_count),
        "PowerCON count must be a positive integer.");
    assert(interface != "Neutrik powerCON" || powercon_count == 1 ||
        powercon_spacing > connector_required[0],
        "PowerCON spacing must leave material between connectors.");
    required = interface == "Neutrik powerCON"
        ? [connector_required[0] + (powercon_count-1)*powercon_spacing,
            connector_required[1]]
        : connector_required;
    assert(thickness > 0 && screw_d > 0 &&
        rear_panel_mount_end_inset_mm() > screw_d/2,
        "Panel thickness and mounting holes must be positive and fit.");
    assert(required[0] <= opening[0] && required[1] <= opening[1] &&
        required[1]/2 <= min(-bounds[0], bounds[1]),
        str("Selected interface does not fit this panel: ",
            required, " mm required, ", opening, " mm available."));

    module profile() {
        rear_panel_profile_2d(width, bounds,
            [for (side = [-1, 1])
                [side*(width/2 - rear_panel_mount_end_inset_mm()), 0]],
            screw_d) {
            if (interface == "Rear Maker Rail") {
                if (!inside)
                    rear_panel_rail_cutouts_2d(opening[0],
                        rail_slot_width, rail_slot_height,
                        rail_support, rail_radius);
            } else if (interface == "Neutrik powerCON")
                for (i = [0:1:powercon_count-1])
                    translate([(i-(powercon_count-1)/2)*powercon_spacing, 0])
                        rear_panel_powercon_cutouts_2d(
                            powercon_d + clearance, mount_d + clearance,
                            powercon_x, powercon_y);
            else if (interface == "AC Computer Power cable")
                rear_panel_iec_c14_cutouts_2d(
                    iec_w + clearance, iec_h + clearance,
                    iec_spacing, mount_d + clearance);
            else if (interface == "Anderson Powerpole")
                rear_panel_powerpole_cutouts_2d(
                    powerpole_w, powerpole_h, powerpole_fit,
                    key_depth, key_height, key_taper);
            else if (interface == "Antenna") {
                layout = rear_panel_antenna_layout(
                    antenna_count, antenna_spacing, antenna_d,
                    rear_panel_powercon_size(powercon_d + clearance,
                        mount_d + clearance, powercon_x, powercon_y),
                    antenna_powercon, antenna_right, antenna_gap);
                translate([layout[0], 0])
                    rear_panel_antenna_cutouts_2d(
                        antenna_count, antenna_spacing,
                        inside && !is_undef(antenna_inside_d)
                            ? antenna_inside_d : antenna_d);
                if (antenna_powercon)
                    translate([layout[1], 0])
                        rear_panel_powercon_cutouts_2d(
                            powercon_d + clearance, mount_d + clearance,
                            powercon_x, powercon_y);
            }
        }
    }

    if (flat)
        profile();
    else if (!inside)
        linear_extrude(height=thickness)
            profile();
    else {
        assert(channel_width > 0 && channel_depth >= 0,
            "Channel width must be positive and depth nonnegative.");
        assert(boss[1][0] > boss[0][0] && boss[1][1] > boss[0][1],
            "Fit clearance leaves no insert boss.");
        pocket = [
            max(overlap, boss[1][0] - boss[0][0] -
                2*min(thickness, rail_support/2)),
            max(overlap, min(channel_width,
                2*min(-boss[0][1], boss[1][1]) - 2*thickness)),
            max(0, min(channel_depth, boss_depth))
        ];
        assert(interface != "Rear Maker Rail" ||
            (pocket[0] > overlap && pocket[1] > rail_slot_height),
            "Insert flange leaves no usable MakerRail pocket.");
        rear_panel_print_insert(thickness, boss_depth, boss, overlap) {
            profile();
            union() {
                if (interface == "Rear Maker Rail")
                    translate([0, 0, -overlap])
                        linear_extrude(thickness+boss_depth+2*overlap)
                            rear_panel_rail_cutouts_2d(opening[0],
                                rail_slot_width, rail_slot_height,
                                rail_support, rail_radius, windows=true);
                if (channel_depth > 0)
                    translate([0, 0, thickness + boss_depth/2])
                        rotate([-90, 0, 0])
                            rear_panel_channel_cutter(
                                width + 2*overlap, channel_width,
                                channel_depth, height/2, channel_radius,
                                channel_angle, roof_clearance);
                if (interface == "Rear Maker Rail" && pocket[2] > 0)
                    rear_panel_channel_cutter(
                        pocket[0], pocket[1], pocket[2] + overlap,
                        thickness + boss_depth + overlap, radius=0);
            }
        }
    }
}

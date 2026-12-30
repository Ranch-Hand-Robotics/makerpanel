// Copyright (c) 2025-2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// MakerPanel Photo to panel: SVG-driven shell and removable rear retainer.
include <makerpanel/common.scad>
include <makerpanel/panel.scad>

filament_color = "Dark Green";
panel_depth = 3;
panel_mount_diameter = 3.6;
panel_mount_head_diameter = 6.5;
tray_wall = 3;
front_lip_depth = lip_thickness;
front_lip_roundover = min(0.8, lip_thickness - 0.8, upper_lip/2);
module_clearance = fit_clearance;
retention_lip = upper_lip;
frame_thickness = object_thickness;
rear_plate_depth = 3;
rear_support_width = 3;
rear_seat_clearance = 0.2;
rear_insert_clearance = 0.3;
rear_flange_width = 9;
rear_flange_depth = 3;
rear_rail_trim = 2;
rear_bolt_diameter = 3.2;
rear_bolt_end_inset = 12;
rear_tab_overlap = 1;
clip_screw_diameter = 2.5;
clip_screw_depth = 6;
mount_nut_width = 5.8;
mount_nut_depth = 2.6;
mount_nut_skin = 1.2;
clip_corner_radius = 2;
clip_boss_top_radius = 2;
epsilon = 0.01;

function object_width() = rotation % 180 == 0 ? outline_width : outline_height;
function object_height() = rotation % 180 == 0 ? outline_height : outline_width;
function bore_width() = object_width() + 2*module_clearance;
function bore_height() = object_height() + 2*module_clearance;
function sleeve_inner_width() = bore_width();
function sleeve_inner_height() = bore_height();
function sleeve_width() = sleeve_inner_width() + 2*tray_wall;
function outer_height() = sleeve_inner_height() + 2*tray_wall;
function outer_left() = -sleeve_width()/2;
function outer_right() = sleeve_width()/2;
function inner_left() = outer_left() + tray_wall;
function inner_right() = outer_right() - tray_wall;
function outer_width() = outer_right() - outer_left();
function bearing_depth() = rear_plate_depth;
function rear_seat_z() = -frame_thickness - rear_seat_clearance;
function rear_ring_bottom() = rear_seat_z() - bearing_depth();
function chamber_depth() = frame_thickness + rear_seat_clearance + rear_plate_depth;
function flange_depth() = top_mount_only
    ? max(rear_flange_depth, mount_nut_depth + mount_nut_skin) : rear_flange_depth;
function flange_top_z() = top_mount_only ? flange_depth() : 0;
function rear_cup_height() = top_mount_only ? object_height() : outer_height();
function clip_screw_start_z() = flange_top_z() + rear_insert_clearance;
function minimum_panel_depth() = max(panel_depth,
    -rear_ring_bottom()*cos(tilt_angle)
        - (outer_height() - rear_cup_height())/2*sin(tilt_angle),
    clip_screw_start_z() + clip_screw_depth + mount_nut_skin,
    flange_top_z() + rear_insert_clearance + panel_depth);
function effective_panel_depth() = top_mount_only
    ? ceil(10*minimum_panel_depth())/10 : panel_depth;
function base_chamfer_start() = 1.2;
function seat_z() = effective_panel_depth() + outer_height()/2*sin(tilt_angle);
function seat_y() = -seat_z()*tan(tilt_angle);
function foot_depth() = outer_height()/cos(tilt_angle);
function inner_foot_depth() = sleeve_inner_height()/cos(tilt_angle);
function side_flange_overlap() = rear_tab_overlap;
function compact_top_mount() = top_mount_only
    && outer_width() >= 2*rear_bolt_end_inset + rear_flange_width + 2*rear_insert_clearance;
function compact_tab_y(end) =
    end*(foot_depth()/2 - rear_rail_trim + rear_flange_width/2 - rear_tab_overlap);
// Move the low pilot and its roof outside the tilted cavity.
function blind_tab_shift() = compact_top_mount()
    ? max(0, effective_panel_depth()*tan(tilt_angle)
        + clip_screw_diameter/2 + mount_nut_skin
        - (tray_wall/cos(tilt_angle) - rear_rail_trim
            + rear_flange_width/2 - rear_tab_overlap)) : 0;
function clip_boss_width() = rear_flange_width + 2*(rear_insert_clearance + panel_depth);
function clip_boss_radius() = clip_corner_radius + rear_insert_clearance + panel_depth;
function panel_countersink_depth() = (panel_mount_head_diameter - panel_mount_diameter)/2;
function bolt_x(side) = compact_top_mount()
    ? side*(outer_width()/2 - rear_bolt_end_inset)
    : side < 0 ? outer_left() - rear_flange_width/2 + side_flange_overlap()
        : outer_right() + rear_flange_width/2 - side_flange_overlap();
function bolt_y(end=1) = compact_top_mount()
    ? compact_tab_y(end) - (end < 0 ? blind_tab_shift() : 0)
    : end*(foot_depth()/2 - rear_bolt_end_inset);
function retainer_mount_points() = photo_mount_points();
function minimum_horizontal_pitch() = !top_mount_only
    ? ceil((outer_width() + 2*(rear_flange_width - side_flange_overlap()
        + rear_insert_clearance))/HP)
    : compact_top_mount() ? ceil(max(
        2*max(outer_width()/2 + rear_insert_clearance + panel_depth,
            outer_width()/2 - rear_bolt_end_inset + rear_flange_width/2
                + rear_insert_clearance + RACK_RAIL_HEIGHT),
        photo_extra_mounts(1)
            ? outer_width() + 2*(rear_flange_width - side_flange_overlap()
                + rear_insert_clearance + panel_depth) : 0)/HP)
    : ceil(2*(outer_width()/2 + rear_flange_width + RACK_RAIL_HEIGHT)/HP);
function minimum_vertical_units() = max(1, ceil(2*max(
    foot_depth() - 2*rear_rail_trim + 2*(RACK_RAIL_HEIGHT + rear_insert_clearance
        + (!compact_top_mount() && photo_extra_mounts(0)
            ? rear_flange_width - rear_tab_overlap : 0)),
    compact_top_mount() ? 2*(max(abs(bolt_y(-1)), abs(bolt_y(1))) + rear_flange_width/2
        + rear_insert_clearance + panel_depth) : 0)/U)/2);
function effective_horizontal_pitch() = max(horizontalPitch, minimum_horizontal_pitch());
function effective_vertical_units() = max(verticalUnits, minimum_vertical_units());
function cut_span() = hp_to_mm(effective_horizontal_pitch())
    + u_to_mm(effective_vertical_units()) + seat_z() + chamber_depth();
function world_y(y, z) = seat_y() + y*cos(tilt_angle) - z*sin(tilt_angle);

module object_placement() {
    translate([0, seat_y(), seat_z()])
        rotate([tilt_angle, 0, 0]) children();
}

module rectangle_between(left, right, height) {
    translate([(left + right)/2, 0]) square([right - left, height], center=true);
}

module object_profile() {
    rotate(-rotation)
        scale([mirror_outline ? -1 : 1, 1])
            import(outline_file, center=true);
}

module object_bore_profile() {
    offset(delta=module_clearance) object_profile();
}

module object_opening_profile() {
    offset(delta=-retention_lip) object_profile();
}

module object_rear_opening_profile() {
    offset(delta=-rear_support_width) object_profile();
}

module lip_roundover_clearance() {
    radius = front_lip_roundover;
    start = front_lip_depth - radius;
    difference() {
        translate([0, 0, start])
            linear_extrude(height=radius + epsilon)
                offset(delta=radius) object_opening_profile();
        // Dilate the material, not the opening, to preserve concave SVG details.
        minkowski() {
            translate([0, 0, start - epsilon])
                linear_extrude(height=epsilon)
                    difference() {
                        square([2*cut_span(), 2*cut_span()], center=true);
                        offset(delta=radius) object_opening_profile();
                    }
            sphere(r=radius, $fn=32);
        }
    }
}

module rear_bolt_holes(in_shell=false) {
    for (point = retainer_mount_points())
        if (in_shell && top_mount_only)
            translate([point[0], point[1], clip_screw_start_z() - epsilon])
                cylinder(d=clip_screw_diameter, h=clip_screw_depth + epsilon, $fn=32);
        else
            translate([point[0], point[1], 0])
                cylinder(d=rear_bolt_diameter, h=2*cut_span(), center=true, $fn=32);
}

module panel_mount_subtractions(countersunk=false) {
    linear_extrude(height=2*cut_span(), center=true)
        difference() {
            square([hp_to_mm(effective_horizontal_pitch()),
                u_to_mm(effective_vertical_units())], center=true);
            makerpanel_2d(effective_horizontal_pitch(), effective_vertical_units(),
                mount_hole_diameter=panel_mount_diameter);
        }
    if (countersunk)
        for (side = [-1, 1], end = [-1, 1])
            translate([side*(hp_to_mm(effective_horizontal_pitch()) - RACK_RAIL_HEIGHT)/2,
                end*(u_to_mm(effective_vertical_units()) - RACK_RAIL_HEIGHT)/2,
                panel_depth - panel_countersink_depth()]) {
                cylinder(d1=panel_mount_diameter, d2=panel_mount_head_diameter + 2*epsilon,
                    h=panel_countersink_depth() + epsilon, $fn=48);
                translate([0, 0, panel_countersink_depth()])
                    cylinder(d=panel_mount_head_diameter + 2*epsilon, h=cut_span(), $fn=48);
            }
}

module loading_and_chamber_clearance() {
    span = cut_span();
    object_placement() {
        translate([0, 0, -span])
            linear_extrude(height=span) object_bore_profile();
        linear_extrude(height=2*span, center=true) object_opening_profile();
        lip_roundover_clearance();
        translate([0, 0, -span])
            linear_extrude(height=span + rear_ring_bottom())
                rectangle_between(inner_left(), inner_right(), sleeve_inner_height());
    }
}

module top_enclosure_solid() {
    span = cut_span();
    intersection() {
        object_placement() {
            panel_extrude([outer_width(), outer_height()], front_lip_depth, chamfer_start=1.2)
                square([outer_width(), outer_height()], center=true);
            translate([0, 0, -span])
                linear_extrude(height=span)
                    rectangle_between(outer_left(), outer_right(), outer_height());
        }
        translate([-span, -span, panel_depth])
            cube([2*span, 2*span, span]);
    }
}

module mount_boss(point) {
    translate([point[0], point[1], effective_panel_depth()/2])
        panel_rounded_top_block([clip_boss_width(), clip_boss_width(), effective_panel_depth()],
            clip_boss_radius(), clip_boss_top_radius);
}

module photo_fit_panel() {
    difference() {
        difference() {
            union() {
                makerpanel(effective_horizontal_pitch(), effective_vertical_units(),
                    thickness=panel_depth, chamfer_start=base_chamfer_start(),
                    mount_hole_diameter=panel_mount_diameter);
                top_enclosure_solid();
                if (top_mount_only)
                    for (point = retainer_mount_points()) mount_boss(point);
            }
            loading_and_chamber_clearance();
        }
        if (top_mount_only)
            translate([0, 0, -epsilon])
                linear_extrude(height=flange_top_z() + rear_insert_clearance + epsilon)
                    rear_flange_profile(rear_insert_clearance);
        rear_bolt_holes(in_shell=true);
        panel_mount_subtractions(countersunk=true);
    }
}

module rear_flange_profile(clearance=0) {
    offset(delta=clearance)
        union() {
            rectangle_between(
                outer_left() - (compact_top_mount() ? 0 : rear_flange_width - side_flange_overlap()),
                outer_right() + (compact_top_mount() ? 0 : rear_flange_width - side_flange_overlap()),
                foot_depth() - 2*rear_rail_trim);
            for (point = retainer_mount_points())
                hull()
                    for (p = [point, [
                        max(outer_left() + rear_flange_width/2,
                            min(outer_right() - rear_flange_width/2, point[0])),
                        max(-foot_depth()/2 + rear_rail_trim + rear_flange_width/2,
                            min(foot_depth()/2 - rear_rail_trim - rear_flange_width/2, point[1]))]])
                        translate([p[0] - rear_flange_width/2, p[1] - rear_flange_width/2])
                            rounded_square([rear_flange_width, rear_flange_width],
                                r=clip_corner_radius, $fn=48);
        }
}

module bottom_flange() {
    translate([0, 0, flange_top_z() - flange_depth()])
        linear_extrude(height=flange_depth())
            difference() {
                rear_flange_profile();
                rectangle_between(inner_left() + rear_support_width,
                    inner_right() - rear_support_width,
                    inner_foot_depth() - 2*rear_support_width);
            }
}

module rear_cup_solid() {
    span = cut_span();
    intersection() {
        hull() {
            object_placement()
                translate([0, 0, rear_seat_z() - bearing_depth()/2])
                    cube([outer_width(), rear_cup_height(), bearing_depth()], center=true);
            translate([0, 0, flange_top_z() - flange_depth()/2])
                cube([outer_width(), foot_depth(), flange_depth()], center=true);
        }
        union() {
            translate([-span, -span, -span])
                cube([2*span, 2*span, span + flange_top_z()]);
            object_placement()
                cube([bore_width() - 2*rear_insert_clearance,
                    bore_height() - 2*rear_insert_clearance, 2*span], center=true);
        }
    }
}

module photo_fit_retainer() {
    difference() {
        union() {
            intersection() {
                rear_cup_solid();
                cube([2*cut_span(), foot_depth() - 2*rear_rail_trim, 2*cut_span()], center=true);
            }
            bottom_flange();
        }
        object_placement() {
            translate([0, 0, rear_seat_z()])
                linear_extrude(height=cut_span() - rear_seat_z()) object_bore_profile();
            linear_extrude(height=2*cut_span(), center=true) object_rear_opening_profile();
        }
        rear_bolt_holes();
        if (top_mount_only)
            for (point = retainer_mount_points())
                translate([point[0], point[1], -epsilon])
                    cylinder(d=mount_nut_width/cos(30), h=mount_nut_depth + epsilon, $fn=32);
        panel_mount_subtractions();
    }
}

module photo_fit_object() {
    color([0.2, 0.65, 0.8, 0.3])
        object_placement()
            translate([0, 0, -frame_thickness])
                linear_extrude(height=frame_thickness) object_profile();
}

assert(is_string(outline_file) && outline_file != "", "Select a traced SVG outline.");
assert(is_bool(top_mount_only), "Above MakerPanel only must be true or false.");
assert(tilt_angle >= 0 && tilt_angle <= 25, "Tilt must be between 0 and 25 degrees.");
assert(frame_thickness > 0 && min(object_width(), object_height()) >
    2*max(retention_lip, rear_support_width), "Invalid object size or bearing overlap.");
assert(front_lip_depth >= 1.2 && front_lip_depth <= 3
    && front_lip_depth - front_lip_roundover >= 0.8 && front_lip_roundover <= retention_lip/2,
    "Lip rounding must preserve 0.8 mm at the inside edge and half the lip overlap.");
assert(module_clearance > rear_insert_clearance && rear_insert_clearance > 0
    && rear_seat_clearance >= 0 && assembly_gap >= 0, "Invalid fit or assembly gap.");
assert(!top_mount_only || (clip_screw_diameter < rear_bolt_diameter
    && clip_screw_start_z() + clip_screw_depth + mount_nut_skin <= effective_panel_depth()),
    "Blind pilots must retain at least 1.2 mm of material closing the top.");
assert(!top_mount_only || (2*clip_boss_top_radius < effective_panel_depth()
    && clip_boss_top_radius + rear_bolt_diameter/2 + mount_nut_skin < clip_boss_width()/2
    && effective_panel_depth() - clip_boss_top_radius > flange_top_z() + rear_insert_clearance),
    "Mounting bosses must preserve their pad pockets and closed fastener roofs.");
assert(horizontalPitch >= minimum_horizontal_pitch() && verticalUnits >= minimum_vertical_units(),
    "Increase HP or U to fit the shell, fasteners and rail strips.");
assert(effective_panel_depth() + outer_height()*sin(tilt_angle) + front_lip_depth*cos(tilt_angle)
    - (top_mount_only ? 0 : min(-flange_depth(), panel_depth - chamber_depth()*cos(tilt_angle)))
    <= PANEL_DEPTH_MAX, "Object thickness or tilt exceeds the 60 mm depth limit.");

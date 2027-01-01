// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// Rear-loaded monitor held by a front lip and removable rear clips or rim.
// +Y is the monitor top; cable positions are measured downward from that edge.
// Prototype: measure the bezel, PCB, connectors, and hardware before printing.
include <makerpanel/common.scad>
include <makerpanel/panel.scad>

/* [Customization] */
// Filament color
filament_color = "Dark Green"; // [Lilac Purple, Dark Green, Ivory White, Marine Blue, Charcoal, Desert Tan, Dark Red, Ash Gray, Latte Brown, Dark Chocolate]
part = "assembly"; // [assembly, makerpanel, bottom]
monitor_model = "large"; // [large, pcb, custom]
horizontalPitch = 35; // [16:1:120]
verticalUnits = 2.5; // [1:0.5:10]
tilt_angle = 15; // [0:1:25]
// Top Mount Only: recess the retainer so the assembled back is flush at Z=0.
top_mount_only = true;
show_monitor = false;
assembly_gap = 0; // [0:1:50]

/* [Custom monitor frame] */
// Used only when monitor_model is custom; large and pcb use measured presets.
custom_width = 130;
custom_height = 77;
custom_thickness = 8; // [3:0.5:10]

/* [Hidden] */
module hidden() {}

// Measured geometry per monitor_model, as key/value pairs read with spec().
// +Y is the monitor top; cable "top" is measured downward from that edge.
// Openings of 0 use the frame minus retention_lip on each side.
function monitor_spec(model) =
	model == "large" ? [
		["width", 235], ["height", 145],
		// Thickness of the frame the rear bearing seats against.
		["thickness", 8],
		["opening_width", 0], ["opening_height", 0],
		["max_depth", 30],
		["cable_1_side", "left"], ["cable_1_top", 85.5], ["cable_1_length", 33],
		["cable_2_side", "none"], ["cable_2_top", 20], ["cable_2_length", 25],
		["cable_expansion", 0],
		// Left-side PCB, standoffs, and connector housing behind the frame.
		["env_width", 115], ["env_height", 60], ["env_top", 75],
		["env_depth", 13],
		// Below this top-edge measurement the rear stack is shallower.
		["env_step_top", 105], ["env_lower_depth", 9]
	] : model == "pcb" ? [
		["width", 135], ["height", 77],
		// The frame is the 3 mm board itself; the bearing seats on its backing.
		["thickness", 3],
		["opening_width", 122], ["opening_height", 76],
		["max_depth", 9.9],
		["cable_1_side", "right"], ["cable_1_top", 13], ["cable_1_length", 44],
		["cable_2_side", "none"], ["cable_2_top", 20], ["cable_2_length", 25],
		["cable_expansion", 3],
		["env_width", 0], ["env_height", 0], ["env_top", 0],
		["env_depth", 0], ["env_step_top", 0], ["env_lower_depth", 0]
	] : [
		["width", custom_width], ["height", custom_height],
		["thickness", custom_thickness],
		["opening_width", 0], ["opening_height", 0],
		["max_depth", 9.9],
		["cable_1_side", "none"], ["cable_1_top", 20], ["cable_1_length", 25],
		["cable_2_side", "none"], ["cable_2_top", 20], ["cable_2_length", 25],
		["cable_expansion", 0],
		["env_width", 0], ["env_height", 0], ["env_top", 0],
		["env_depth", 0], ["env_step_top", 0], ["env_lower_depth", 0]
	];
function spec(key) = let(table = monitor_spec(monitor_model),
	found = search([key], table, 1, 0)[0]) table[found][1];

top_mount_max_depth = spec("max_depth");
frame_thickness = spec("thickness");
display_opening_width = spec("opening_width");
display_opening_height = spec("opening_height");
pcb_cable_expansion = spec("cable_expansion");
large_pcb_width = spec("env_width");
large_pcb_height = spec("env_height");
large_pcb_top = spec("env_top");
large_pcb_rear_depth = spec("env_depth");
large_pcb_step_top = spec("env_step_top");
large_pcb_lower_rear_depth = spec("env_lower_depth");
cable_1_side = spec("cable_1_side");
cable_1_top = spec("cable_1_top");
cable_1_length = spec("cable_1_length");
cable_1_rear_drop = 7;
cable_2_side = spec("cable_2_side");
cable_2_top = spec("cable_2_top");
cable_2_length = spec("cable_2_length");
cable_2_rear_drop = 7;
// Usable side-pocket width beyond the inner sleeve wall, not connector size.
cable_side_space = 20;
cable_front_overlap = 1;
cable_inward_reach = 6;
cable_clearance = 0.5;

// PCB flange relief
// Extensions beyond the measured frame; zero disables that edge's relief.
pcb_flange_left = 0;
pcb_flange_right = 0;
pcb_flange_top = 0;
pcb_flange_bottom = 0;
pcb_flange_thickness = 1.6;
// Positive moves the flange's front face toward the screen from the frame back.
pcb_flange_front_from_back = 0;

// Fit and fabrication
panel_depth = 3;
panel_mount_diameter = 3.6;
panel_mount_head_diameter = 6.5;
tray_wall = 3;
front_lip_depth = 3;
module_clearance = 0.6;
retention_lip = 2.5;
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
// Large top-mount clips bear on the side edges near the monitor's corners.
capture_tab_length = 8;
// Bottom-driven M3 screws bite into the large top-mount capture clips.
clip_screw_diameter = 2.5;
clip_screw_depth = 6;
mount_nut_width = 5.8; // M3 nut recess across flats, including clearance
mount_nut_depth = 2.6;
mount_nut_skin = 1.2;
clip_corner_radius = 2;
clip_boss_top_radius = 2;

epsilon = 0.01;

function monitor_width() = spec("width");
function monitor_height() = spec("height");
function bore_width() = monitor_width() + 2*module_clearance;
function bore_height() = monitor_height() + 2*module_clearance;
function effective_display_opening_width() = display_opening_width == 0
	? monitor_width() - 2*retention_lip : display_opening_width;
function effective_display_opening_height() = display_opening_height == 0
	? monitor_height() - 2*retention_lip : display_opening_height;
function flange_enabled() = max(pcb_flange_left, pcb_flange_right,
	pcb_flange_top, pcb_flange_bottom) > 0;
function sleeve_inner_width() = bore_width()
	+ 2*max(pcb_flange_left, pcb_flange_right);
function sleeve_inner_height() = bore_height()
	+ 2*max(pcb_flange_top, pcb_flange_bottom);
function sleeve_width() = sleeve_inner_width() + 2*tray_wall;
function outer_height() = sleeve_inner_height() + 2*tray_wall;

function cable_side(index) = index == 2 ? cable_2_side : cable_1_side;
function cable_top(index) = index == 2 ? cable_2_top : cable_1_top;
function cable_length(index) = index == 2 ? cable_2_length : cable_1_length;
function cable_drop(index) = index == 2 ? cable_2_rear_drop : cable_1_rear_drop;
function side_space(side) =
	cable_side(1) == side || cable_side(2) == side
	? cable_side_space + tray_wall : 0;
function outer_left() = -sleeve_width()/2 - side_space("left");
function outer_right() = sleeve_width()/2 + side_space("right");
function inner_left() = outer_left() + tray_wall;
function inner_right() = outer_right() - tray_wall;
function outer_width() = outer_right() - outer_left();
function outer_center_x() = (outer_left() + outer_right())/2;
function cable_y(index) = monitor_height()/2
	- cable_top(index) - cable_length(index)/2;
function cable_z_low(index) = -frame_thickness - cable_drop(index) - cable_clearance;
function cable_z_high() = -frame_thickness + cable_front_overlap + cable_clearance;
function bearing_depth() = rear_plate_depth;
function rear_seat_z() = -frame_thickness - rear_seat_clearance;
function rear_ring_bottom() = rear_seat_z() - bearing_depth();
function cable_expansion() = pcb_cable_expansion;
function cable_opening_y_low(index) = max(
	-monitor_height()/2 + rear_support_width,
	cable_y(index) - cable_length(index)/2 - cable_clearance - cable_expansion());
function cable_opening_y_high(index) = min(
	monitor_height()/2 - rear_support_width,
	cable_y(index) + cable_length(index)/2 + cable_clearance + cable_expansion());
function cable_opening_z_low(index) = cable_z_low(index) - cable_expansion();
function cable_opening_z_high() = min(-epsilon, cable_z_high() + cable_expansion());
function flange_front_z() = -frame_thickness + pcb_flange_front_from_back;
function large_pcb_left() = min(-monitor_width()/2, inner_left());
function large_pcb_right() = -monitor_width()/2 + large_pcb_width;
function large_pcb_depth(level) = level == 1
	? large_pcb_lower_rear_depth : large_pcb_rear_depth;
function large_pcb_y_low(level) = monitor_height()/2
	- (level == 1 ? large_pcb_top + large_pcb_height : large_pcb_step_top);
function large_pcb_y_high(level) = monitor_height()/2
	- (level == 1 ? large_pcb_step_top : large_pcb_top);
function large_pcb_z_low(level) = -frame_thickness - large_pcb_depth(level);
function chamber_depth() = frame_thickness + max(
	rear_seat_clearance + rear_plate_depth,
	monitor_model == "large" ? large_pcb_rear_depth + module_clearance : 0,
	cable_side(1) == "none" ? 0 : cable_drop(1) + cable_clearance,
	cable_side(2) == "none" ? 0 : cable_drop(2) + cable_clearance,
	flange_enabled() ? pcb_flange_thickness
		- pcb_flange_front_from_back + module_clearance : 0);

function flange_depth() = top_mount_only
	? max(rear_flange_depth, mount_nut_depth + mount_nut_skin) : rear_flange_depth;
function flange_top_z() = top_mount_only ? flange_depth() : 0;
// Keep the full bearing band, but omit unused material beyond the frame ends.
function rear_cup_height() = top_mount_only ? monitor_height() : outer_height();
function large_pcb_level_required_depth(level) =
	-(large_pcb_z_low(level) - module_clearance)*cos(tilt_angle)
	- (outer_height()/2 + large_pcb_y_low(level) - module_clearance)*sin(tilt_angle);
function large_pcb_required_panel_depth() = monitor_model != "large" ? 0 :
	max(large_pcb_level_required_depth(1), large_pcb_level_required_depth(2));
function cable_required_panel_depth(index) = cable_side(index) == "none" ? 0 :
	-cable_z_low(index)*cos(tilt_angle)
	- (outer_height()/2 + cable_y(index) - cable_length(index)/2
		- cable_clearance)*sin(tilt_angle);
function flange_required_panel_depth() = !flange_enabled() ? 0 :
	-(flange_front_z() - pcb_flange_thickness - module_clearance)*cos(tilt_angle)
	- (outer_height()/2 - monitor_height()/2 - pcb_flange_bottom
		- module_clearance)*sin(tilt_angle);
function minimum_panel_depth() = max(panel_depth,
	-rear_ring_bottom()*cos(tilt_angle)
		- (outer_height() - rear_cup_height())/2*sin(tilt_angle),
	cable_required_panel_depth(1), cable_required_panel_depth(2),
	large_pcb_required_panel_depth(),
	flange_required_panel_depth(),
	flange_top_z() + rear_insert_clearance + panel_depth);
function effective_panel_depth() = top_mount_only
	? ceil(10*minimum_panel_depth())/10 : panel_depth;
function base_chamfer_start() = 1.2;
// Preserve the lip's mounting height independently of the thin MakerPanel base.
function seat_z() = effective_panel_depth() + outer_height()/2*sin(tilt_angle);
function seat_y() = -seat_z()*tan(tilt_angle);
function foot_depth() = outer_height()/cos(tilt_angle);
function inner_foot_depth() = sleeve_inner_height()/cos(tilt_angle);
function compact_top_mount() = top_mount_only
	&& (monitor_model == "pcb" || monitor_model == "large");
function side_tab_top_mount() = top_mount_only && monitor_model == "large";
function blind_retainer_mount() = side_tab_top_mount();
function clip_screw_start_z() = flange_top_z() + rear_insert_clearance;
function compact_tab_y(end) =
	end*(foot_depth()/2 - rear_rail_trim + rear_flange_width/2 - rear_tab_overlap);
function clip_boss_width() =
	rear_flange_width + 2*(rear_insert_clearance + panel_depth);
function clip_boss_radius() =
	clip_corner_radius + rear_insert_clearance + panel_depth;
function panel_countersink_depth() = (panel_mount_head_diameter - panel_mount_diameter)/2;
function capture_tab_y(end) = end*(monitor_height() - capture_tab_length)/2;
function clip_print_half_width(side) = max(
	abs(side*(monitor_width()/2 - rear_support_width) - bolt_x(side)),
	abs(side*(bore_width()/2 - rear_insert_clearance) - bolt_x(side)),
	rear_flange_width/2 + rear_plate_depth - rear_tab_overlap);
function clip_print_pitch_x() =
	2*max(clip_print_half_width(-1), clip_print_half_width(1)) + 3;
function clip_print_pitch_y() = 2*max(rear_flange_width/2,
	capture_tab_length/2*cos(tilt_angle)
		+ bearing_depth()/2*sin(tilt_angle)) + 3;
function clip_panel_left() = min(outer_left(),
	bolt_x(-1) - rear_flange_width/2 - rear_insert_clearance - panel_depth);
function clip_panel_right() = max(outer_right(),
	bolt_x(1) + rear_flange_width/2 + rear_insert_clearance + panel_depth);
function enclosure_offset_x() = side_tab_top_mount()
	? -(clip_panel_left() + clip_panel_right())/2
	: compact_top_mount() ? -outer_center_x() : 0;
function bolt_x(side) = side_tab_top_mount()
	? (side < 0
		? side_space("left") > 0
			? inner_left() + rear_insert_clearance + rear_flange_width/2
			: -sleeve_inner_width()/2 - rear_insert_clearance - rear_flange_width/2
		: side_space("right") > 0
			? inner_right() - rear_insert_clearance - rear_flange_width/2
			: sleeve_inner_width()/2 + rear_insert_clearance + rear_flange_width/2)
	: compact_top_mount()
	? outer_center_x() + side*(outer_width()/2 - rear_bolt_end_inset)
	: side < 0 ? outer_left() - rear_flange_width/2 :
	outer_right() + rear_flange_width/2;
function bolt_y(end=1) = side_tab_top_mount()
	? world_y(capture_tab_y(end), rear_seat_z() - bearing_depth()/2)
	: compact_top_mount()
		? compact_tab_y(end)
		: end*(foot_depth()/2 - rear_bolt_end_inset);
function retainer_mount_points() =
	[for (side = [-1, 1], end = [-1, 1]) [bolt_x(side), bolt_y(end)]];
function minimum_horizontal_pitch() = side_tab_top_mount()
	? ceil((clip_panel_right() - clip_panel_left())/HP)
	: compact_top_mount() ? ceil(
	2*max(outer_width()/2 + rear_insert_clearance + panel_depth,
		outer_width()/2 - rear_bolt_end_inset + rear_flange_width/2
			+ rear_insert_clearance + RACK_RAIL_HEIGHT)/HP)
	: ceil(2*(max(abs(outer_left()), abs(outer_right()))
		+ rear_flange_width + RACK_RAIL_HEIGHT)/HP);
function minimum_vertical_units() = side_tab_top_mount() ? ceil(
	4*(max(foot_depth()/2 - rear_rail_trim,
		max(abs(bolt_y(-1)), abs(bolt_y(1))) + rear_flange_width/2)
		+ rear_insert_clearance + RACK_RAIL_HEIGHT)/U)/2 : ceil(
	2*max(foot_depth() + 2*RACK_RAIL_HEIGHT,
		compact_top_mount() ? 2*(bolt_y() + rear_flange_width/2
			+ rear_insert_clearance + panel_depth) : 0)/U)/2;
function effective_horizontal_pitch() = max(horizontalPitch, minimum_horizontal_pitch());
function effective_vertical_units() = max(verticalUnits, minimum_vertical_units());
function cut_span() = hp_to_mm(effective_horizontal_pitch())
	+ u_to_mm(effective_vertical_units()) + seat_z() + chamber_depth();
function world_y(y, z) = seat_y() + y*cos(tilt_angle) - z*sin(tilt_angle);
function world_z(y, z) = seat_z() + y*sin(tilt_angle) + z*cos(tilt_angle);
function cable_mounts_clear(index) =
	world_y(cable_opening_y_low(index), cable_opening_z_high())
		> bolt_y(-1) + rear_flange_width/2 + panel_depth
	&& world_y(cable_opening_y_high(index), cable_opening_z_low(index))
		< bolt_y(1) - rear_flange_width/2 - panel_depth;

module monitor_placement() {
	translate([0, seat_y(), seat_z()])
		rotate([tilt_angle, 0, 0]) children();
}

module enclosure_placement() {
	translate([enclosure_offset_x(), 0, 0]) children();
}

module rectangle_between(left, right, height) {
	translate([(left + right)/2, 0]) square([right - left, height], center=true);
}

module monitor_profile() {
	square([monitor_width(), monitor_height()], center=true);
}

module monitor_bore_profile() {
	square([bore_width(), bore_height()], center=true);
}

module monitor_opening_profile() {
	square([effective_display_opening_width(),
		effective_display_opening_height()], center=true);
}

module monitor_rear_opening_profile() {
	square([monitor_width() - 2*rear_support_width,
		monitor_height() - 2*rear_support_width], center=true);
}

module flange_profile() {
	translate([(pcb_flange_right - pcb_flange_left)/2,
		(pcb_flange_top - pcb_flange_bottom)/2])
		square([monitor_width() + pcb_flange_left + pcb_flange_right
			+ 2*module_clearance,
			monitor_height() + pcb_flange_top + pcb_flange_bottom
			+ 2*module_clearance], center=true);
}

module cable_openings() {
	intersection() {
		if (top_mount_only && monitor_model == "pcb")
			translate([-cut_span(), -cut_span(), 0])
				cube([2*cut_span(), 2*cut_span(), 2*cut_span()]);
		monitor_placement()
		for (index = [1, 2])
			if (cable_side(index) != "none") {
				left = cable_side(index) == "left" ? inner_left() :
					monitor_width()/2 - cable_inward_reach;
				right = cable_side(index) == "left"
					? -monitor_width()/2 + cable_inward_reach : inner_right();
				translate([left, cable_opening_y_low(index), cable_opening_z_low(index)])
					cube([right - left,
						cable_opening_y_high(index) - cable_opening_y_low(index),
						cable_opening_z_high() - cable_opening_z_low(index)]);
			}
	}
}

module large_pcb_envelope(clearance=0) {
	if (monitor_model == "large")
		monitor_placement()
		for (level = [1, 2])
			translate([large_pcb_left() - clearance,
				large_pcb_y_low(level) - clearance,
				large_pcb_z_low(level) - clearance])
				cube([large_pcb_right() - large_pcb_left() + 2*clearance,
					large_pcb_y_high(level) - large_pcb_y_low(level) + 2*clearance,
					large_pcb_depth(level) + 2*clearance]);
}

module rear_bolt_holes(in_shell=false) {
	for (point = retainer_mount_points())
		if (in_shell && blind_retainer_mount())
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
				// Keep heads and tools accessible if a local boss reaches a rail strip.
				translate([0, 0, panel_countersink_depth()])
					cylinder(d=panel_mount_head_diameter + 2*epsilon, h=cut_span(), $fn=48);
			}
}

module loading_and_chamber_clearance() {
	span = cut_span();
	monitor_placement() {
		translate([0, 0, -span])
			linear_extrude(height=span)
				monitor_bore_profile();
		linear_extrude(height=2*span, center=true)
			monitor_opening_profile();
		if (flange_enabled())
			translate([0, 0, -span])
				linear_extrude(height=span + flange_front_z() + module_clearance)
					flange_profile();
		// Hollow cable bays retain their front roof and outside wall.
		for (side = [-1, 1])
			if (side_space(side < 0 ? "left" : "right") > 0) {
				left = side < 0 ? inner_left() : sleeve_width()/2;
				right = side < 0 ? -sleeve_width()/2 : inner_right();
				translate([0, 0, -span])
					linear_extrude(height=span)
						rectangle_between(left, right, sleeve_inner_height());
			}
		// Join the bays under the bearing rim, including the base loading hole.
		translate([0, 0, -span])
			linear_extrude(height=span + rear_ring_bottom())
				rectangle_between(inner_left(), inner_right(), sleeve_inner_height());
	}
}

module top_enclosure_solid() {
	span = cut_span();
	intersection() {
		monitor_placement() {
			translate([outer_center_x(), 0, 0])
				panel_extrude([outer_width(), outer_height()], front_lip_depth,
					chamfer_start=1.2)
					square([outer_width(), outer_height()], center=true);
			translate([0, 0, -span])
				linear_extrude(height=span)
					rectangle_between(outer_left(), outer_right(), outer_height());
		}
		translate([-span, -span, panel_depth])
			cube([2*span, 2*span, span]);
	}
}

module panel_enclosure_solid() {
	union() {
		makerpanel(effective_horizontal_pitch(), effective_vertical_units(),
			thickness=panel_depth, chamfer_start=base_chamfer_start(),
			mount_hole_diameter=panel_mount_diameter);
		enclosure_placement() top_enclosure_solid();
		if (top_mount_only)
			enclosure_placement()
				for (point = retainer_mount_points())
					mount_boss(point);
	}
}

module mount_boss(point) {
	translate([point[0], point[1], effective_panel_depth()/2])
		panel_rounded_top_block(
			[clip_boss_width(), clip_boss_width(), effective_panel_depth()],
			clip_boss_radius(), clip_boss_top_radius);
}

module capture_clip_solid(side, end, clearance=0) {
	inner_x = side*(monitor_width()/2 - rear_support_width);
	outer_x = side*(bore_width()/2 - rear_insert_clearance);
	union() {
		translate([bolt_x(side), bolt_y(end), flange_top_z() - flange_depth()/2])
			panel_rounded_block([rear_flange_width + 2*clearance,
				rear_flange_width + 2*clearance, flange_depth() + 2*clearance],
				clip_corner_radius + clearance);
		hull() {
			monitor_placement()
				translate([(inner_x + outer_x)/2, capture_tab_y(end),
					rear_seat_z() - bearing_depth()/2])
					cube([abs(outer_x - inner_x) + 2*clearance,
						capture_tab_length + 2*clearance,
						bearing_depth() + 2*clearance], center=true);
			// Join only the pad's inner edge, leaving the fastener recess clear.
			translate([bolt_x(side) - side*(rear_flange_width/2
					+ rear_plate_depth/2 - rear_tab_overlap),
				bolt_y(end), flange_top_z() - flange_depth()/2])
				panel_rounded_block([rear_plate_depth + 2*clearance,
					rear_flange_width + 2*clearance, flange_depth() + 2*clearance],
					min(clip_corner_radius, rear_plate_depth/3) + clearance);
		}
	}
}

module capture_mount_regions() {
	for (side = [-1, 1], end = [-1, 1])
		if (side_space(side < 0 ? "left" : "right") > 0)
			mount_boss([bolt_x(side), bolt_y(end)]);
}

module fixed_monitor_panel() {
	difference() {
		union() {
			difference() {
				panel_enclosure_solid();
				enclosure_placement() loading_and_chamber_clearance();
			}
			if (side_tab_top_mount())
				intersection() {
					panel_enclosure_solid();
					enclosure_placement() capture_mount_regions();
				}
		}
		enclosure_placement() {
			if (side_tab_top_mount())
				for (side = [-1, 1], end = [-1, 1])
					capture_clip_solid(side, end, rear_insert_clearance);
			else if (top_mount_only)
				translate([0, 0, -epsilon])
					linear_extrude(height=flange_top_z() + rear_insert_clearance + epsilon)
						rear_flange_profile(rear_insert_clearance);
			cable_openings();
			large_pcb_envelope(module_clearance);
			rear_bolt_holes(in_shell=true);
		}
		panel_mount_subtractions(countersunk=true);
	}
}

module rear_flange_profile(clearance=0) {
	offset(delta=clearance)
		union() {
			rectangle_between(
				outer_left() - (compact_top_mount() ? 0 : rear_flange_width),
				outer_right() + (compact_top_mount() ? 0 : rear_flange_width),
				foot_depth() - 2*rear_rail_trim);
			if (compact_top_mount())
				for (side = [-1, 1], end = [-1, 1])
					hull()
						for (y = [compact_tab_y(end), bolt_y(end)])
							translate([bolt_x(side) - rear_flange_width/2,
								y - rear_flange_width/2])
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
	union() {
		intersection() {
			// Like the Stream Deck retainer: a full cup joins the tilted seat
			// to the flat underside flange, rather than four isolated webs.
			hull() {
				monitor_placement()
					translate([outer_center_x(), 0,
						rear_seat_z() - bearing_depth()/2])
						cube([outer_width(), rear_cup_height(), bearing_depth()],
							center=true);
				translate([outer_center_x(), 0, flange_top_z() - flange_depth()/2])
					cube([outer_width(), foot_depth(), flange_depth()],
						center=true);
			}
			union() {
				translate([-span, -span, -span])
					cube([2*span, 2*span, span + flange_top_z()]);
				monitor_placement()
					cube([bore_width() - 2*rear_insert_clearance,
						bore_height() - 2*rear_insert_clearance, 2*span],
						center=true);
			}
		}
	}
}

module rear_cup_openings() {
	monitor_placement()
		linear_extrude(height=2*cut_span(), center=true) {
			monitor_rear_opening_profile();
			for (side = [-1, 1])
				if (side_space(side < 0 ? "left" : "right") > 0) {
					left = side < 0 ? inner_left() : sleeve_width()/2;
					right = side < 0 ? -sleeve_width()/2 : inner_right();
					rectangle_between(left, right,
						monitor_height() - 2*rear_support_width);
				}
		}
}

module pcb_flange_relief() {
	if (flange_enabled())
		monitor_placement()
			translate([0, 0, flange_front_z() - pcb_flange_thickness
				- module_clearance])
				linear_extrude(height=pcb_flange_thickness + 2*module_clearance)
					difference() {
						flange_profile();
						square([monitor_width(), monitor_height()], center=true);
					}
}

module fixed_monitor_bottom(selected_side=0, selected_end=0) {
	difference() {
		enclosure_placement() difference() {
			if (side_tab_top_mount()) {
				for (side = [-1, 1], end = [-1, 1])
					if ((selected_side == 0 || side == selected_side)
						&& (selected_end == 0 || end == selected_end))
						capture_clip_solid(side, end);
			} else union() {
				intersection() {
					rear_cup_solid();
					cube([2*cut_span(), foot_depth() - 2*rear_rail_trim,
						2*cut_span()], center=true);
				}
				bottom_flange();
			}
			// Recess the retainer wherever the low monitor edge crosses its flange.
			monitor_placement()
				translate([0, 0, rear_seat_z()])
					linear_extrude(height=cut_span() - rear_seat_z())
						monitor_bore_profile();
			if (!side_tab_top_mount())
				rear_cup_openings();
			pcb_flange_relief();
			cable_openings();
			large_pcb_envelope(module_clearance);
			rear_bolt_holes();
			if (top_mount_only)
				for (point = retainer_mount_points())
					translate([point[0], point[1], -epsilon])
						cylinder(d=mount_nut_width/cos(30),
							h=mount_nut_depth + epsilon,
							$fn=blind_retainer_mount() ? 32 : 6);
		}
		panel_mount_subtractions();
	}
}

module fixed_monitor_bottom_print_layout() {
	if (side_tab_top_mount()) {
		// Move finished clips only; keep every cutter in assembly coordinates.
		for (side = [-1, 1], end = [-1, 1])
			translate([side*clip_print_pitch_x()/2 - bolt_x(side)
					- enclosure_offset_x(),
				end*clip_print_pitch_y()/2 - bolt_y(end), 0])
				fixed_monitor_bottom(selected_side=side, selected_end=end);
	} else {
		fixed_monitor_bottom();
	}
}

module monitor_object() {
	color([0.2, 0.65, 0.8, 0.3])
		enclosure_placement() monitor_placement()
			translate([0, 0, -frame_thickness])
				linear_extrude(height=frame_thickness) monitor_profile();
}

module fixed_monitor_assembly() {
	color(filament_color_to_hex(filament_color)) fixed_monitor_panel();
	color(filament_color_to_hex(filament_color)) translate([0, 0, -assembly_gap]) fixed_monitor_bottom();
	if (show_monitor) {
		monitor_object();
		color([0.2, 0.65, 0.3, 0.5])
			enclosure_placement() large_pcb_envelope();
	}
}

assert(monitor_model == "large" || monitor_model == "pcb" || monitor_model == "custom",
	"Select large, pcb, or custom monitor_model.");
assert(part == "assembly" || part == "makerpanel" || part == "bottom",
	"Select assembly, makerpanel, or bottom part.");
assert(is_bool(top_mount_only), "Top Mount Only must be true or false.");
assert(!top_mount_only || (clip_corner_radius > 0
	&& clip_corner_radius < rear_flange_width/2
	&& clip_boss_top_radius > 0 && clip_boss_top_radius < clip_boss_radius()
	&& 2*clip_boss_top_radius < effective_panel_depth()
	&& clip_boss_top_radius + rear_bolt_diameter/2 + mount_nut_skin < clip_boss_width()/2
	&& effective_panel_depth() - clip_boss_top_radius
		> flange_top_z() + rear_insert_clearance),
	"Rounded mounting bosses must preserve their pad pockets, fastener roofs, and flat undersides.");
assert(!blind_retainer_mount()
	|| (clip_screw_diameter > 0 && clip_screw_diameter < rear_bolt_diameter
		&& clip_screw_depth > 0
		&& clip_screw_start_z() + clip_screw_depth + mount_nut_skin
			<= effective_panel_depth()),
	"Clip pilot holes must be smaller than the clearance bores and leave mount_nut_skin above their blind ends; reduce clip_screw_depth if needed.");
assert(panel_mount_diameter > 0 && panel_mount_head_diameter > panel_mount_diameter
	&& panel_countersink_depth() < panel_depth
	&& panel_mount_head_diameter/2
		+ max(0, panel_depth - base_chamfer_start()) < RACK_RAIL_HEIGHT/2,
	"Invalid MakerPanel clearance or countersink: preserve material below the 90-degree cone and inside the beveled panel edges.");
assert(!side_tab_top_mount() || effective_vertical_units() <= 4,
	"Large top-mount panels are limited to 4U. Reduce verticalUnits, tilt, wall thickness, or flange height to fit; the monitor clearance is never scaled.");
assert(!side_tab_top_mount() || (capture_tab_length > 0
	&& capture_tab_length + module_clearance
		< monitor_height() - large_pcb_top - large_pcb_height
	&& capture_tab_length + module_clearance < large_pcb_top
	&& (side_space("left") == 0
		|| cable_side_space >= rear_flange_width + 2*rear_insert_clearance)
	&& (side_space("right") == 0
		|| cable_side_space >= rear_flange_width + 2*rear_insert_clearance)),
	"Capture tabs need clear corner bearing surfaces outside the rear PCB and enough cable-pocket width for their recessed pads.");
assert(!top_mount_only || (top_mount_max_depth > 0
	&& effective_panel_depth() <= top_mount_max_depth + 0.000001),
	str("Top Mount Only requires ", effective_panel_depth(),
		" mm, exceeding the ", top_mount_max_depth,
		" mm limit. Increase tilt or the depth limit; do not thin bearing material without a fit review."));
assert(!top_mount_only || (min(mount_nut_width, mount_nut_depth, mount_nut_skin) > 0
	&& rear_flange_width > mount_nut_width/cos(30) + 2
	&& mount_nut_width > rear_bolt_diameter
	&& (compact_top_mount()
		|| rear_bolt_end_inset - rear_rail_trim > mount_nut_width/cos(30)/2)),
	"Invalid recessed nut dimensions or flange edge clearance.");
assert(!compact_top_mount() || (rear_tab_overlap > 0
	&& rear_tab_overlap + mount_nut_width/(2*cos(30)) < rear_flange_width/2
	&& rear_bolt_end_inset > rear_flange_width/2
	&& rear_bolt_end_inset < outer_width()/2),
	"Invalid compact top-mount tab overlap, nut clearance, or bolt inset.");
assert(tilt_angle >= 0 && tilt_angle <= 25, "Tilt must be between 0 and 25 degrees.");
assert(frame_thickness > 0 && min(monitor_width(), monitor_height()) >
	2*max(retention_lip, rear_support_width), "Invalid monitor size or bearing overlap.");
assert(pcb_cable_expansion >= 0, "PCB cable expansion must be nonnegative.");
assert(monitor_model != "large" || (min(large_pcb_width, large_pcb_height,
	large_pcb_rear_depth, large_pcb_lower_rear_depth) > 0
	&& large_pcb_lower_rear_depth <= large_pcb_rear_depth
	&& large_pcb_step_top > large_pcb_top
	&& large_pcb_step_top < large_pcb_top + large_pcb_height
	&& large_pcb_width + module_clearance < monitor_width() - rear_support_width
	&& large_pcb_top - module_clearance > rear_support_width
	&& large_pcb_top + large_pcb_height + module_clearance
		< monitor_height() - rear_support_width
	&& module_clearance < frame_thickness),
	"Invalid large PCB envelope: keep the step inside its height, the lower tier no deeper than the upper, and preserve the top, bottom, and right frame supports.");
assert(display_opening_width >= 0 && display_opening_height >= 0
	&& effective_display_opening_width() > 0 && effective_display_opening_height() > 0
	&& effective_display_opening_width() < monitor_width()
	&& effective_display_opening_height() < monitor_height(),
	"Invalid display opening: use 0 for model defaults or positive dimensions smaller than the frame on both axes.");
assert(min(panel_depth, tray_wall, front_lip_depth, rear_plate_depth,
	rear_support_width, retention_lip, rear_flange_depth) > 0,
	"Plate, wall, and bearing dimensions must be positive.");
assert(module_clearance > rear_insert_clearance && rear_insert_clearance > 0
	&& rear_seat_clearance >= 0 && cable_clearance >= 0
	&& assembly_gap >= 0,
	"Invalid fit, cable clearance, or assembly gap.");
assert(min(pcb_flange_left, pcb_flange_right, pcb_flange_top, pcb_flange_bottom) >= 0
	&& pcb_flange_thickness > 0 && pcb_flange_front_from_back >= 0
	&& pcb_flange_front_from_back + module_clearance < frame_thickness,
	"Invalid PCB flange dimensions or front-face position.");
assert(horizontalPitch > 0 && verticalUnits >= 1 && rear_rail_trim >= 0
	&& rear_bolt_diameter > 0 && rear_bolt_end_inset > rear_rail_trim + rear_bolt_diameter/2
	&& rear_bolt_end_inset < foot_depth()/2
	&& rear_flange_width > rear_bolt_diameter + 2
	&& rear_support_width > rear_insert_clearance,
	"Invalid panel size, rear flange, or bolt edge clearance.");
assert(cable_1_top >= 0, "Cable 1 top must be nonnegative.");
assert(cable_1_length > 0, "Cable 1 length must be positive.");
for (index = [1, 2]) {
	assert(cable_side(index) == "left" || cable_side(index) == "right"
		|| cable_side(index) == "none", "Cable side must be left, right, or none.");
	if (cable_side(index) != "none") {
		assert(!side_tab_top_mount()
			|| (cable_top(index) - cable_clearance > capture_tab_length
				&& cable_top(index) + cable_length(index) + cable_clearance
					< monitor_height() - capture_tab_length
				&& cable_mounts_clear(index)),
			"Cable openings must clear the corner capture tabs and their mounting bosses; move the opening or shorten capture_tab_length.");
		assert(cable_length(index) > 0 && cable_drop(index) >= 0
			&& cable_front_overlap >= 0 && cable_front_overlap + cable_clearance < frame_thickness
			&& cable_side_space > 0 && cable_inward_reach >= rear_support_width
			&& cable_inward_reach < monitor_width()/2,
			"Invalid cable opening dimensions or side-pocket width.");
		assert(cable_top(index) - cable_clearance >= rear_support_width
			&& cable_top(index) + cable_length(index) + cable_clearance
				<= monitor_height() - rear_support_width,
			"Cable opening must leave the top and bottom corner supports intact.");
	}
}

if (part == "assembly") {
	fixed_monitor_assembly();
} else if (part == "makerpanel") {
	color(filament_color_to_hex(filament_color)) fixed_monitor_panel();
} else if (part == "bottom") {
	color(filament_color_to_hex(filament_color)) fixed_monitor_bottom_print_layout();
}

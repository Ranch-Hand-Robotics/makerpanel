// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// Flat, rear-loaded keyboard clamshell with a narrow, curved-shoulder grip.
// Dimensions describe the case, not protruding keycaps, feet or battery covers.
include <makerpanel/common.scad>
include <makerpanel/panel.scad>
use <makerpanel/rails.scad>

/* [Customization] */
// Filament color
filament_color = "Dark Green"; // [Lilac Purple, Dark Green, Ivory White, Marine Blue, Charcoal, Desert Tan, Dark Red, Ash Gray, Latte Brown, Dark Chocolate]
part = "assembly"; // [assembly, makerpanel, bottom]
keyboard_model = "designer_compact"; // [designer_compact, hb030b, custom]
horizontalPitch = 35; // [16:1:120]
verticalUnits = 1; // [1:0.5:10]
// Top Mount Only: inset the bottom frame for a flush underside at Z=0.
top_mount_only = true;
top_mount_max_depth = 9.9;
custom_width = 200;
custom_height = 80;
custom_thickness = 5;
custom_corner_radius = 8;
custom_edge_radius = 0;
// -1 uses the preset; Designer's 2 mm vertical roll is a provisional assumption.
edge_radius_override = -1;
show_keyboard = false;
assembly_gap = 0; // [0:1:30]

/* [Fit and fabrication] */
// Overlap is measured inward from the case outline, not the clearance bore.
retention_lip = 1; // [0.5:0.1:1.5]
key_edge_border = 2;
key_clearance = 0.5;
side_clearance = 0.15;
clamp_clearance = 0.1;
panel_depth = 3;
tray_wall = 3;
front_lip_depth = 2;
rear_plate_depth = 3;
rear_support_width = 4;
rear_insert_clearance = 0.1;
rear_flange_width = 9;
rear_flange_depth = 3;
rear_bolt_diameter = 3.2;
rear_bolt_end_inset = 10;
mount_nut_width = 5.8; // M3 across flats, including fit allowance
mount_nut_depth = 2.6;
mount_nut_skin = 1.2;

/* [Hidden] */
module hidden() {}
epsilon = 0.01;
$fn = 64;

function keyboard_width() = keyboard_model == "designer_compact" ? 284 :
	keyboard_model == "hb030b" ? 247 : custom_width;
function keyboard_height() = keyboard_model == "designer_compact" ? 110 :
	keyboard_model == "hb030b" ? 50 : custom_height;
function keyboard_thickness() = keyboard_model == "designer_compact" ? 4 :
	keyboard_model == "hb030b" ? 6 : custom_thickness;
function keyboard_corner_radius() = keyboard_model == "designer_compact" ? 5 :
	keyboard_model == "hb030b" ? 10 : custom_corner_radius;
function keyboard_edge_radius() = edge_radius_override >= 0 ? edge_radius_override :
	keyboard_model == "designer_compact" ? 2 :
	keyboard_model == "hb030b" ? 0 : custom_edge_radius;
function bore_width() = keyboard_width() + 2*side_clearance;
function bore_height() = keyboard_height() + 2*side_clearance;
function outer_width() = bore_width() + 2*tray_wall;
function outer_height() = bore_height() + 2*tray_wall;
function flange_width() = outer_width() + 2*rear_flange_width;
function flange_depth() = top_mount_only
	? max(rear_flange_depth, mount_nut_depth + mount_nut_skin) : rear_flange_depth;
function flange_top_z() = top_mount_only ? flange_depth() : 0;
function rear_seat_z() = -keyboard_thickness() - clamp_clearance/2;
function rear_ring_bottom() = rear_seat_z() - rear_plate_depth;
function minimum_panel_depth() = max(panel_depth, -rear_ring_bottom(),
	flange_top_z() + rear_insert_clearance + panel_depth);
function effective_panel_depth() = top_mount_only
	? ceil(10*minimum_panel_depth())/10 : panel_depth;
function base_chamfer_start() = top_mount_only
	? max(1.2, effective_panel_depth() - 1.8) : 1.2;
function seat_z() = effective_panel_depth();
function bolt_x() = outer_width()/2 + rear_flange_width/2;
function bolt_y() = outer_height()/2 - rear_bolt_end_inset;
function minimum_horizontal_pitch() = ceil((flange_width() + 2*RACK_RAIL_HEIGHT)/HP);
function minimum_vertical_units() = ceil(2*(outer_height() + 2*RACK_RAIL_HEIGHT)/U)/2;
function effective_horizontal_pitch() = max(horizontalPitch, minimum_horizontal_pitch());
function effective_vertical_units() = max(verticalUnits, minimum_vertical_units());
function cut_span() = hp_to_mm(effective_horizontal_pitch())
	+ u_to_mm(effective_vertical_units()) + seat_z() + keyboard_thickness();

module keyboard_placement() {
	translate([0, 0, seat_z()]) children();
}

module centered_rounded_rect(size, radius) {
	if (radius == 0) square(size, center=true);
	else translate(-size/2) rounded_square(size, r=radius);
}

module keyboard_outline_2d(inset=0) {
	centered_rounded_rect([keyboard_width() - 2*inset, keyboard_height() - 2*inset],
		max(0, keyboard_corner_radius() - inset));
}

module outer_outline_2d() {
	keyboard_outline_2d(-side_clearance - tray_wall);
}

// Revolving this convex profile handles a fully rolled edge without a
// zero-height Minkowski core when depth == 2*roll.
module rounded_disk(radius, depth, roll) {
	rotate_extrude()
		intersection() {
			union() {
				if (radius > roll)
					translate([0, -depth/2]) square([radius - roll, depth]);
				hull()
					for (z = [-depth/2 + roll, depth/2 - roll])
						translate([radius - roll, z]) circle(r=roll, $fn=48);
			}
			translate([0, -depth/2]) square([radius, depth]);
		}
}

module keyboard_body(clearance=false) {
	side = clearance ? side_clearance : 0;
	axial = clearance ? clamp_clearance : 0;
	width = keyboard_width() + 2*side;
	height = keyboard_height() + 2*side;
	depth = keyboard_thickness() + axial;
	radius = keyboard_corner_radius() + side;
	roll = keyboard_edge_radius() == 0 ? 0 : keyboard_edge_radius() + axial/2;
	translate([0, 0, -keyboard_thickness()/2])
		if (roll == 0)
			linear_extrude(height=depth, center=true)
				centered_rounded_rect([width, height], radius);
		else
			hull()
				for (x = [-1, 1], y = [-1, 1])
					translate([x*(width/2 - radius), y*(height/2 - radius), 0])
						rounded_disk(radius, depth, roll);
}

module rear_bolt_holes() {
	for (x = [-1, 1], y = [-1, 1])
		translate([x*bolt_x(), y*bolt_y(), -cut_span()])
			cylinder(d=rear_bolt_diameter, h=2*cut_span(), $fn=32);
}

module generic_keyboard_panel() {
	difference() {
		union() {
			makerpanel(effective_horizontal_pitch(), effective_vertical_units(),
				thickness=effective_panel_depth(), chamfer_start=base_chamfer_start());
			keyboard_placement()
				linear_extrude(height=front_lip_depth) outer_outline_2d();
		}
		keyboard_placement() {
			keyboard_body(clearance=true);
			// The rear loading bore stops at mid-case; the upper half of the
			// socket follows the rolled shoulder rather than missing its lip.
			translate([0, 0, -cut_span()])
				linear_extrude(height=cut_span() - keyboard_thickness()/2)
					keyboard_outline_2d(-side_clearance);
			linear_extrude(height=2*cut_span(), center=true)
				keyboard_outline_2d(retention_lip);
		}
		if (top_mount_only)
			translate([0, 0, -epsilon])
				linear_extrude(height=flange_top_z() + rear_insert_clearance + epsilon)
					square([flange_width() + 2*rear_insert_clearance,
						outer_height() + 2*rear_insert_clearance], center=true);
		rear_bolt_holes();
	}
}

module rear_cup_solid() {
	bottom = min(seat_z() + rear_ring_bottom(), flange_top_z() - flange_depth());
	top = max(seat_z() + rear_seat_z(), flange_top_z());
	translate([0, 0, bottom])
		linear_extrude(height=top - bottom) outer_outline_2d();
	translate([0, 0, flange_top_z() - flange_depth()])
		linear_extrude(height=flange_depth())
			square([flange_width(), outer_height()], center=true);
}

module generic_keyboard_bottom() {
	difference() {
		intersection() {
			rear_cup_solid();
			union() {
				translate([-cut_span(), -cut_span(), -cut_span()])
					cube([2*cut_span(), 2*cut_span(), cut_span() + flange_top_z()]);
				linear_extrude(height=2*cut_span(), center=true)
					keyboard_outline_2d(-side_clearance + rear_insert_clearance);
			}
		}
		keyboard_placement()
			translate([0, 0, rear_seat_z()])
				linear_extrude(height=cut_span())
					keyboard_outline_2d(-side_clearance);
		linear_extrude(height=2*cut_span(), center=true)
			keyboard_outline_2d(rear_support_width);
		rear_bolt_holes();
		if (top_mount_only)
			for (x = [-1, 1], y = [-1, 1])
				translate([x*bolt_x(), y*bolt_y(), -epsilon])
					cylinder(d=mount_nut_width/cos(30), h=mount_nut_depth + epsilon, $fn=6);
	}
}

module generic_keyboard_assembly() {
	color(filament_color_to_hex(filament_color)) generic_keyboard_panel();
	color(filament_color_to_hex(filament_color)) translate([0, 0, -assembly_gap]) generic_keyboard_bottom();
	if (show_keyboard)
		color("SteelBlue") keyboard_placement() keyboard_body();
}

assert(keyboard_model == "designer_compact" || keyboard_model == "hb030b"
	|| keyboard_model == "custom", "Select designer_compact, hb030b, or custom.");
assert(part == "assembly" || part == "makerpanel" || part == "bottom",
	"Select assembly, makerpanel, or bottom.");
assert(is_bool(top_mount_only), "Top Mount Only must be true or false.");
assert(keyboard_thickness() > 0 && min(keyboard_width(), keyboard_height())
	> 2*max(rear_support_width, key_edge_border), "Invalid case dimensions or bearing width.");
assert(keyboard_corner_radius() >= 0
	&& keyboard_corner_radius() < min(keyboard_width(), keyboard_height())/2
	&& keyboard_edge_radius() >= 0
	&& keyboard_edge_radius() <= min(keyboard_thickness()/2, keyboard_corner_radius())
	&& (edge_radius_override == -1 || edge_radius_override >= 0),
	"Corner radius must fit the case; vertical roll cannot exceed half its depth or corner radius.");
assert(retention_lip >= 0.5 && key_clearance >= 0
	&& retention_lip <= key_edge_border - key_clearance,
	"Grip must be at least 0.5 mm and remain inside the key border with the requested key clearance.");
assert(min(panel_depth, tray_wall, front_lip_depth, rear_plate_depth,
	rear_support_width, rear_flange_depth, rear_flange_width, rear_bolt_diameter) > 0
	&& horizontalPitch > 0 && verticalUnits >= 1,
	"Panel, wall, plate, hardware and HP/U dimensions must be positive.");
assert(side_clearance > rear_insert_clearance && rear_insert_clearance > 0
	&& side_clearance < retention_lip && clamp_clearance >= 0
	&& clamp_clearance/2 <= side_clearance && rear_support_width > side_clearance
	&& assembly_gap >= 0,
	"Invalid fit allowances: inset clearance must be smaller than side clearance and grip overlap.");
assert(rear_flange_width > rear_bolt_diameter + 2
	&& rear_bolt_end_inset > rear_bolt_diameter/2 + 1
	&& rear_bolt_end_inset < outer_height()/2,
	"Rear fasteners must leave material around their holes and be separate from the case.");
assert(!top_mount_only || (min(mount_nut_width, mount_nut_depth, mount_nut_skin) > 0
	&& rear_flange_width > mount_nut_width/cos(30) + 2
	&& mount_nut_width > rear_bolt_diameter
	&& rear_bolt_end_inset > mount_nut_width/cos(30)/2 + 1),
	"Recessed M3 nut pockets require surrounding material and a positive roof thickness.");
assert(!top_mount_only || (top_mount_max_depth > 0
	&& effective_panel_depth() <= top_mount_max_depth + 0.000001),
	str("Top Mount Only requires ", effective_panel_depth(), " mm, exceeding the ",
		top_mount_max_depth, " mm limit. Increase the depth limit for a thicker custom keyboard."));

if (part == "assembly") {
	generic_keyboard_assembly();
} else if (part == "makerpanel") {
	color(filament_color_to_hex(filament_color)) generic_keyboard_panel();
} else if (part == "bottom") {
	color(filament_color_to_hex(filament_color)) generic_keyboard_bottom();
}

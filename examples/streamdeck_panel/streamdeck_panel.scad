// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// MakerPanel design for Elgato Stream Deck OEM Modules.
// Rear-loading sleeve with a separate, panel-bolted rear retainer.
// Laser-cut versions are intentionally not supported.

// Reference: https://www.elgato.com/us/en/p/stream-deck-module-32-keys
// All rectangular device envelopes and bezel overlaps are provisional.
// The numeric 32-key cutout helper describes an opening and mounting holes,
// not the device envelope; it is not used for this fit. Measure before fabrication.
include <makerpanel/common.scad>
include <makerpanel/panel.scad>
use <makerpanel/rails.scad>

/* [Customization] */
// Filament color
filament_color = "Dark Green"; // [Lilac Purple, Dark Green, Ivory White, Marine Blue, Charcoal, Desert Tan, Dark Red, Ash Gray, Latte Brown, Dark Chocolate]
part = "assembly"; // [assembly, makerpanel, bottom]
verticalUnits = 2.5; // [2:0.5:8] Panel height (U); adds 0.5U flange margin
horizontalPitch = 35; // [16:1:80] Panel width (HP); adds 4HP flange margin
tilt_angle = 15; // [0:1:25] positive raises the +Y edge
module_type = "32_key"; // [6_key, 15_key, 32_key]
// Recess four simple capture clips so the complete mount stays above Z=0.
top_mount_only = true;
top_mount_max_depth = 30;

/* [Hidden] */
module hidden() {}
panel_depth = 3; // mm
tray_wall = 3; // mm
front_lip_depth = 3; // mm along the device axis
module_clearance = 0.6; // mm per side
retention_lip = 2.5; // mm overlap onto device front perimeter
rear_plate_depth = 3; // mm along the device axis
rear_support_width = 6; // mm rear bearing rim around the cable opening
rear_seat_clearance = 0.2; // mm axial play; adjust for a thin compliant pad
rear_seat_recess = 3; // mm forward into the sleeve; bottom retainer only
rear_insert_clearance = 0.3; // mm per side where retainer enters the sleeve
rear_flange_width = 9; // mm beyond each side of the sleeve
rear_flange_depth = 3; // mm; flange mating face is always world Z=0
rear_rail_trim = 2; // mm removed from each +/-Y end of the rear retainer
rear_bolt_diameter = 3.2; // mm; four M3 through-bolts, not device screws
rear_bolt_end_inset = 12; // mm from each end of a side flange
// Measured approximately on the 15-key device; local device axes in mm.
rear_tab_length = 5; // along each left/right edge (Y)
rear_tab_width = 2; // inward from the device outer surface (X)
rear_tab_drop = 5; // behind the device rear face (-Z)
rear_tab_end_inset = 10; // tab centers from the top/bottom device edges
rear_tab_clearance = 0.3; // axial clearance at each end of the tab relief
rear_tab_side_clearance = 2; // generous X/Y clearance on each tab face
capture_tab_length = 5; // corner bearing length; avoids the device's metal tabs
rear_tab_overlap = 1;
clip_screw_diameter = 2.5; // blind M3 pilot in the fixed panel
clip_screw_depth = 6;
clip_head_diameter = 6.7;
clip_head_depth = 2.6;
clip_mount_skin = 1.2;
clip_corner_radius = 2; // vertical corner rounding; mating faces remain flat
clip_boss_top_radius = 2;
// Measured from the reference drawing; offsets center its combined bounds.
cutout_32_width = 158.756;
cutout_32_height = 81.524;
cutout_32_corner_radius = 7;
cutout_32_hole_diameter = 4;
cutout_32_hole_pitch_x = 151.2;
cutout_32_hole_pitch_y = 89;
cutout_32_opening_offset_y = 1.58;
cutout_32_hole_offset_x = 0.34;
epsilon = 0.01;

// Provisional device dimensions; a panel cutout does not define the body size.
function module_width_mm(kind) =
	kind == "6_key" ? 72 :
	kind == "15_key" ? 108 :
	170;

function module_height_mm(kind) =
	kind == "6_key" ? 52 :
	kind == "15_key" ? 71 :
	103;

function module_depth_mm(kind) =
	kind == "6_key" ? 11 :
	kind == "15_key" ? 13 :
	13;

function module_width() = module_width_mm(module_type);
function module_height() = module_height_mm(module_type);
function module_depth() = module_depth_mm(module_type);
function streamdeck_bore_width() = module_width() + 2*module_clearance;
function streamdeck_bore_height() = module_height() + 2*module_clearance;
function streamdeck_outer_width() = streamdeck_bore_width() + 2*tray_wall;
function streamdeck_outer_height() = streamdeck_bore_height() + 2*tray_wall;

// Device front seats at local Z=0, rear at local Z=-module_depth().
// Top-only mode preserves the raised seat while only the clip bosses are thick.
// Legacy mode keeps the original underside seat and rear flange plane.
function streamdeck_seat_z() =
	(top_mount_only ? streamdeck_panel_depth() : 0)
	+ streamdeck_outer_height()/2 * sin(tilt_angle);
// Center the sleeve at the panel underside, not at its raised front face.
function streamdeck_seat_y() = -streamdeck_seat_z() * tan(tilt_angle);
// Intersection of the straight, tilted sleeve with the flat panel plane.
function streamdeck_foot_y() =
	streamdeck_seat_y() + streamdeck_seat_z() * tan(tilt_angle);
function streamdeck_foot_depth() =
	streamdeck_outer_height() / cos(tilt_angle);
function streamdeck_rear_depth() =
	streamdeck_foot_depth() - 2*rear_rail_trim;
function minimum_horizontal_pitch() =
	top_mount_only
	? ceil(2*(streamdeck_bolt_x() + rear_flange_width/2
		+ rear_insert_clearance + panel_depth)/HP)
	: ceil((streamdeck_outer_width() + 2*rear_flange_width
		+ 2*RACK_RAIL_HEIGHT) / HP);
function minimum_vertical_units() =
	ceil(4*(max(streamdeck_foot_depth()/2,
		top_mount_only ? max(abs(streamdeck_clip_bolt_y(-1)),
			abs(streamdeck_clip_bolt_y(1))) + rear_flange_width/2
			+ rear_insert_clearance + panel_depth : 0) + RACK_RAIL_HEIGHT) / U) / 2;
function effective_horizontal_pitch() =
	max(horizontalPitch, minimum_horizontal_pitch());
function effective_vertical_units() =
	max(verticalUnits, minimum_vertical_units());
// Finite working bound for cutters and clipping planes, not a fit dimension.
function streamdeck_cut_span() =
	hp_to_mm(effective_horizontal_pitch())
	+ u_to_mm(effective_vertical_units())
	+ module_depth() + streamdeck_seat_z() + rear_plate_depth;
function streamdeck_rear_seat_z() =
	-module_depth() - rear_seat_clearance + rear_seat_recess;
function streamdeck_bolt_x() =
	(top_mount_only ? streamdeck_bore_width()/2 + rear_insert_clearance
		: streamdeck_outer_width()/2) + rear_flange_width/2;
function streamdeck_bolt_y_offset() =
	streamdeck_foot_depth()/2 - rear_bolt_end_inset;
function streamdeck_world_y(y, z) =
	streamdeck_seat_y() + y*cos(tilt_angle) - z*sin(tilt_angle);
function streamdeck_world_z(y, z) =
	streamdeck_seat_z() + y*sin(tilt_angle) + z*cos(tilt_angle);
function streamdeck_capture_y(end) = end*(module_height() - capture_tab_length)/2;
function streamdeck_clip_bolt_y(end) =
	streamdeck_world_y(streamdeck_capture_y(end),
		streamdeck_rear_seat_z() - rear_plate_depth/2);
function streamdeck_flange_depth() =
	top_mount_only ? max(rear_flange_depth, clip_head_depth + clip_mount_skin)
		: rear_flange_depth;
function streamdeck_flange_top_z() =
	top_mount_only ? streamdeck_flange_depth() : 0;
function streamdeck_clip_screw_start_z() =
	streamdeck_flange_top_z() + rear_insert_clearance;
function streamdeck_required_depth(y, z) =
	-z*cos(tilt_angle) - (streamdeck_outer_height()/2 + y)*sin(tilt_angle);
function streamdeck_minimum_panel_depth() = max(panel_depth,
	streamdeck_required_depth(-module_height()/2,
		-module_depth() - rear_seat_clearance),
	streamdeck_required_depth(-module_height()/2,
		streamdeck_rear_seat_z() - rear_plate_depth),
	module_type == "15_key" ? streamdeck_required_depth(
		-module_height()/2 + rear_tab_end_inset
			- rear_tab_length/2 - rear_tab_side_clearance,
		-module_depth() - rear_tab_drop - rear_tab_clearance) : 0,
	streamdeck_clip_screw_start_z() + clip_screw_depth + clip_mount_skin);
function streamdeck_panel_depth() = top_mount_only
	? ceil(10*streamdeck_minimum_panel_depth())/10 : panel_depth;
function streamdeck_clip_boss_width() =
	rear_flange_width + 2*(rear_insert_clearance + panel_depth);
function streamdeck_clip_boss_radius() =
	clip_corner_radius + rear_insert_clearance + panel_depth;
function streamdeck_boss_top_inset(angle) =
	panel_round_top_inset(clip_boss_top_radius, angle);
function streamdeck_boss_top_z(angle) =
	panel_round_top_z(streamdeck_panel_depth(), clip_boss_top_radius, angle);
function streamdeck_clip_print_half_width() = max(
	streamdeck_bolt_x() - (module_width()/2 - rear_support_width),
	rear_flange_width/2 + rear_plate_depth - rear_tab_overlap);
function streamdeck_clip_print_pitch_x() = 2*streamdeck_clip_print_half_width() + 3;
function streamdeck_clip_print_pitch_y() = 2*max(rear_flange_width/2,
	capture_tab_length/2*cos(tilt_angle)
		+ rear_plate_depth/2*sin(tilt_angle)) + 3;

module streamdeck_placement() {
	translate([0, streamdeck_seat_y(), streamdeck_seat_z()])
		rotate([tilt_angle, 0, 0]) children();
}

module streamdeck_32_cutout_2d() {
	union() {
		translate([-cutout_32_width/2,
			cutout_32_opening_offset_y - cutout_32_height/2])
			rounded_square([cutout_32_width, cutout_32_height],
				r=cutout_32_corner_radius, $fn=96);
		for (side = [-1, 1], end = [-1, 1])
			translate([cutout_32_hole_offset_x + side*cutout_32_hole_pitch_x/2,
				end*cutout_32_hole_pitch_y/2])
				circle(d=cutout_32_hole_diameter, $fn=48);
	}
}

module streamdeck_module_cutout_2d() {
	if (module_type == "32_key") {
		streamdeck_32_cutout_2d();
	} else {
		square([
			module_width_mm(module_type) + 2*module_clearance,
			module_height_mm(module_type) + 2*module_clearance
		], center=true);
	}
}

module streamdeck_device_clearance_3d() {
	// Full device envelope slides in from local -Z up to the front stop.
	// No rear floor or smaller rear opening may obstruct this path.
	span = streamdeck_cut_span();
	union() {
		translate([0, 0, -span/2])
			cube([
				streamdeck_bore_width(),
				streamdeck_bore_height(),
				span
			], center=true);

		// Smaller front aperture leaves a lip bearing on the device bezel.
		cube([
			module_width() - 2*retention_lip,
			module_height() - 2*retention_lip,
			2*span
		], center=true);
	}
}

module streamdeck_rear_bolt_holes(in_shell=false) {
	// One shared pattern for the panel and the removable retainer flanges.
	// Bolts are normal to the MakerPanel regardless of the device tilt.
	for (side = [-1, 1], end = [-1, 1])
		if (top_mount_only && in_shell)
			translate([side*streamdeck_bolt_x(), streamdeck_clip_bolt_y(end),
				streamdeck_clip_screw_start_z() - epsilon])
				cylinder(d=clip_screw_diameter, h=clip_screw_depth + epsilon, $fn=32);
		else
			translate([side*streamdeck_bolt_x(),
				top_mount_only ? streamdeck_clip_bolt_y(end)
					: streamdeck_foot_y() + end*streamdeck_bolt_y_offset(), 0])
				cylinder(d=rear_bolt_diameter,
					h=2*streamdeck_cut_span(), center=true, $fn=32);
}

// Preserve the standard rail-hole profile through any added host geometry.
// These bores stay normal to the flat panel, not the tilted device.
module streamdeck_panel_mount_subtractions() {
	linear_extrude(height=2*streamdeck_cut_span(), center=true)
		difference() {
			square([
				hp_to_mm(effective_horizontal_pitch()),
				u_to_mm(effective_vertical_units())
			], center=true);
			makerpanel_2d(
				effective_horizontal_pitch(),
				effective_vertical_units()
			);
		}
}

module streamdeck_device_subtractions() {
	streamdeck_placement() streamdeck_device_clearance_3d();
}

// Front/host cuts only. Do not apply these to the removable rear retainer.
// Keep cuts outside union()/hull() so joined material cannot refill them.
module streamdeck_subtractions() {
	union() {
		streamdeck_device_subtractions();
		streamdeck_panel_mount_subtractions();
		streamdeck_rear_bolt_holes(in_shell=true);
		if (top_mount_only)
			for (side = [-1, 1], end = [-1, 1])
				streamdeck_capture_clip_solid(side, end, rear_insert_clearance);
	}
}

// Apply the Stream Deck volumes to any number of positive child objects.
// Openings span the current assembly; larger host shells need longer cutters.
module streamdeck_subtract() {
	difference() {
		union() {
			children();
		}
		streamdeck_subtractions();
	}
}

module streamdeck_box_solid() {
	// Straight sleeve along the slide axis, trimmed at the panel underside.
	// Unlike a hull to an untilted foot, this cannot pinch the loading bore.
	span = streamdeck_cut_span();
	intersection() {
		streamdeck_placement()
			translate([0, 0, (front_lip_depth - span)/2])
				cube([streamdeck_outer_width(),
					streamdeck_outer_height(), span + front_lip_depth],
					center=true);
		translate([-span, -span, 0]) cube([2*span, 2*span, span]);
	}
}

module streamdeck_panel_solid() {
	// Standard MakerPanel body provides the actual rail mounting interface.
	// Rail mounting holes are supplied by makerpanel(), not device cutters.
	makerpanel(
		effective_horizontal_pitch(),
		effective_vertical_units(),
		thickness=panel_depth,
		chamfer_start=1.2
	);
}

module streamdeck_rounded_block(size, radius) {
	panel_rounded_block(size, radius);
}

module streamdeck_clip_boss_solid() {
	panel_rounded_top_block(
		[streamdeck_clip_boss_width(), streamdeck_clip_boss_width(),
			streamdeck_panel_depth()], streamdeck_clip_boss_radius(), clip_boss_top_radius);
}

module streamdeck_clip_mount_bosses() {
	if (top_mount_only)
		for (side = [-1, 1], end = [-1, 1])
			translate([side*streamdeck_bolt_x(), streamdeck_clip_bolt_y(end),
				streamdeck_panel_depth()/2])
				streamdeck_clip_boss_solid();
}

module streamdeck_solids() {
	union() {
		streamdeck_panel_solid();
		streamdeck_box_solid();
		streamdeck_clip_mount_bosses();
	}
}

module streamdeck_panel() {
	streamdeck_subtract() {
		streamdeck_solids();
		children();
	}
}

module streamdeck_capture_clip_solid(side, end, clearance=0) {
	inner_x = side*(module_width()/2 - rear_support_width);
	outer_x = side*(streamdeck_bore_width()/2 - rear_insert_clearance);
	union() {
		translate([side*streamdeck_bolt_x(), streamdeck_clip_bolt_y(end),
			streamdeck_flange_top_z() - streamdeck_flange_depth()/2])
			streamdeck_rounded_block([rear_flange_width + 2*clearance,
				rear_flange_width + 2*clearance,
				streamdeck_flange_depth() + 2*clearance],
				clip_corner_radius + clearance);
		hull() {
			streamdeck_placement()
				translate([(inner_x + outer_x)/2, streamdeck_capture_y(end),
					streamdeck_rear_seat_z() - rear_plate_depth/2])
					cube([abs(outer_x - inner_x) + 2*clearance,
						capture_tab_length + 2*clearance,
						rear_plate_depth + 2*clearance], center=true);
			translate([side*(streamdeck_bolt_x() - rear_flange_width/2
					- rear_plate_depth/2 + rear_tab_overlap),
				streamdeck_clip_bolt_y(end),
				streamdeck_flange_top_z() - streamdeck_flange_depth()/2])
				streamdeck_rounded_block([rear_plate_depth + 2*clearance,
					rear_flange_width + 2*clearance,
					streamdeck_flange_depth() + 2*clearance],
					min(clip_corner_radius, rear_plate_depth/3) + clearance);
		}
	}
}

module streamdeck_rear_flange_solids() {
	for (side = [-1, 1])
		translate([side*streamdeck_bolt_x(), streamdeck_foot_y(),
			-rear_flange_depth/2])
			cube([rear_flange_width + epsilon, streamdeck_foot_depth(),
				rear_flange_depth], center=true);
}

module streamdeck_rear_solid() {
	span = streamdeck_cut_span();
	union() {
		intersection() {
			// Angled back plate connected to a flat mating rim at world Z=0.
			hull() {
				streamdeck_placement()
					translate([0, 0, streamdeck_rear_seat_z()
						- rear_plate_depth/2])
						cube([streamdeck_outer_width(),
							streamdeck_outer_height(), rear_plate_depth],
							center=true);
				translate([0, streamdeck_foot_y(), -rear_flange_depth/2])
					cube([streamdeck_outer_width(), streamdeck_foot_depth(),
						rear_flange_depth], center=true);
			}
			union() {
				// The main cup stays behind the flat MakerPanel.
				translate([-span, -span, -span])
					cube([2*span, 2*span, span]);
				// The raised portion of the angled seat fits INSIDE the bore.
				// Clearance prevents collision with the fixed front sleeve.
				streamdeck_placement()
					cube([
						streamdeck_bore_width() - 2*rear_insert_clearance,
						streamdeck_bore_height() - 2*rear_insert_clearance,
						2*span
					], center=true);
			}
		}
		streamdeck_rear_flange_solids();
	}
}

// Four metal tabs: two on each side, flush with the device outer edges.
// Caller supplies streamdeck_placement(); never cut the front/host panel.
module streamdeck_rear_tab_clearance() {
	if (module_type == "15_key")
		for (side = [-1, 1], end = [-1, 1])
			translate([
				side*(module_width()/2 - rear_tab_width/2),
				end*(module_height()/2 - rear_tab_end_inset),
				// Keep the old rear extent and open through the recessed seat.
				-module_depth() + (rear_seat_recess - rear_tab_drop)/2
			])
				cube([
					rear_tab_width + 2*rear_tab_side_clearance,
					rear_tab_length + 2*rear_tab_side_clearance,
					rear_tab_drop + rear_seat_recess + 2*rear_tab_clearance
				], center=true);
}

module streamdeck_rear_subtractions() {
	span = streamdeck_cut_span();
	streamdeck_placement() {
		streamdeck_rear_tab_clearance();
		// Angled seating inset: leave a back plate at the device rear face.
		translate([0, 0, (streamdeck_rear_seat_z() + span)/2])
			cube([streamdeck_bore_width(), streamdeck_bore_height(),
				span - streamdeck_rear_seat_z()], center=true);
		if (!top_mount_only)
			cube([module_width() - 2*rear_support_width,
				module_height() - 2*rear_support_width, 2*span], center=true);
	}
	streamdeck_rear_bolt_holes();
	if (top_mount_only)
		for (side = [-1, 1], end = [-1, 1])
			translate([side*streamdeck_bolt_x(), streamdeck_clip_bolt_y(end), -epsilon])
				cylinder(d=clip_head_diameter, h=clip_head_depth + epsilon, $fn=32);
}

module streamdeck_rear(selected_side=0, selected_end=0) {
	difference() {
		if (top_mount_only) {
			for (side = [-1, 1], end = [-1, 1])
				if ((selected_side == 0 || side == selected_side)
					&& (selected_end == 0 || end == selected_end))
					streamdeck_capture_clip_solid(side, end);
		} else intersection() {
			streamdeck_rear_solid();
			translate([0, streamdeck_foot_y(), 0])
				cube([2*streamdeck_cut_span(), streamdeck_rear_depth(),
					2*streamdeck_cut_span()], center=true);
		}
		streamdeck_rear_subtractions();
	}
}

module streamdeck_rear_print_layout() {
	if (top_mount_only) {
		// Translate finished clips, keeping their cutters in assembly coordinates.
		for (side = [-1, 1], end = [-1, 1])
			translate([side*streamdeck_clip_print_pitch_x()/2
					- side*streamdeck_bolt_x(),
				end*streamdeck_clip_print_pitch_y()/2 - streamdeck_clip_bolt_y(end), 0])
				streamdeck_rear(selected_side=side, selected_end=end);
	} else {
		streamdeck_rear();
	}
}

// Attach future host geometry to the fixed front, never to the rear retainer:
// streamdeck_panel() my_hull(); or streamdeck_assembly() my_hull();
// Keep the world-Z<0 loading corridor clear; cutters open that corridor.
module streamdeck_assembly() {
	color(filament_color_to_hex(filament_color)) streamdeck_panel() children();
	color(filament_color_to_hex(filament_color)) streamdeck_rear();
}

assert(tilt_angle >= 0 && tilt_angle <= 25,
	"Rear-loading mount supports tilt angles from 0 to 25 degrees.");
assert(min(module_width(), module_height()) >
	2*max(retention_lip, rear_support_width), "Invalid retaining rim width.");
assert(rear_insert_clearance > 0 &&
	rear_insert_clearance < module_clearance + rear_support_width,
	"Rear insert needs clearance and a remaining support rim.");
assert(is_bool(top_mount_only), "Top Mount Only must be true or false.");
assert(!top_mount_only || (clip_boss_top_radius > 0
	&& clip_boss_top_radius < streamdeck_clip_boss_radius()
	&& 2*clip_boss_top_radius < streamdeck_panel_depth()
	&& clip_boss_top_radius + clip_screw_diameter/2 + clip_mount_skin
		< streamdeck_clip_boss_width()/2
	&& streamdeck_panel_depth() - clip_boss_top_radius
		> streamdeck_flange_top_z() + rear_insert_clearance),
	"Boss top rounding must preserve the pad pocket, flat pilot roof, and underside.");
assert(!top_mount_only || (clip_corner_radius > 0
	&& clip_corner_radius < rear_flange_width/2),
	"Clip corner radius must be positive and smaller than half the pad width.");
assert(!top_mount_only || (top_mount_max_depth > 0
	&& streamdeck_panel_depth() <= top_mount_max_depth),
	str("Top Mount Only requires ", streamdeck_panel_depth(),
		" mm; increase top_mount_max_depth or adjust the tilt."));
assert(!top_mount_only || (capture_tab_length > 0
	&& capture_tab_length < module_height()/2
	&& (module_type != "15_key" || capture_tab_length + rear_insert_clearance
		< rear_tab_end_inset - rear_tab_length/2 - rear_tab_side_clearance)),
	"Capture clips must leave clear corner bearing surfaces outside the device tabs.");
assert(!top_mount_only || (clip_screw_diameter > 0
	&& clip_screw_diameter < rear_bolt_diameter && clip_screw_depth > 0
	&& clip_head_diameter > rear_bolt_diameter && clip_head_depth > 0
	&& clip_mount_skin > 0 && rear_flange_width > clip_head_diameter + 2
	&& rear_tab_overlap > 0
	&& rear_tab_overlap + clip_head_diameter/2 < rear_flange_width/2
	&& streamdeck_clip_screw_start_z() + clip_screw_depth + clip_mount_skin
		<= streamdeck_panel_depth()),
	"Invalid clip screw, head recess, overlap, or blind pilot depth.");

color(filament_color_to_hex(filament_color))
if (part == "assembly") {
	streamdeck_assembly();
} else if (part == "makerpanel") {
	streamdeck_panel();
} else if (part == "bottom") {
	streamdeck_rear_print_layout();
}

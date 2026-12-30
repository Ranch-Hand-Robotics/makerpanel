// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// Switch Panel
// This a MakerPanel has holes for switches, with an option for a switch cover 
// The MakerPanel is 1U in height by default, but configurable.

include <common.scad>
include <makerpanel/panel.scad>

/* [Customization] */
// Filament color
filament_color = "Dark Green"; // [Lilac Purple, Dark Green, Ivory White, Marine Blue, Charcoal, Desert Tan, Dark Red, Ash Gray, Latte Brown, Dark Chocolate]
part = "assembly"; // [assembly, makerpanel, panel_2d]
horizontalPitch = 35; // [15:10:80] MakerPanel horizontal pitch (HP) for panel width
verticalUnits = 1; // [1:1:3] MakerPanel vertical units (U) for panel height
switch_count = 6; // [1:1:20] Number of switch pass-through holes
switch_hole_diameter = 12; // [4:0.5:30] Switch pass-through hole diameter in millimeters
switch_spacing = 20; // [12:1:40] Center-to-center spacing between switches in millimeters

/* [Hidden] */
switch_rail_buffer = 2; // [0:0.5:10] Clearance between switch hole edge and rail mount zone
panel_depth = 3; // [1:1:6] Panel thickness in millimeters

function switch_edge_inset_mm() = RACK_RAIL_HEIGHT + switch_rail_buffer + switch_hole_diameter / 2;
function switch_spacing_mm() = max(switch_spacing, switch_hole_diameter + switch_rail_buffer);
function minimum_panel_width_mm() = 2 * switch_edge_inset_mm()
	+ max(switch_count - 1, 0) * switch_spacing_mm();
function effective_horizontal_pitch() = max(horizontalPitch, ceil(minimum_panel_width_mm() / HP));

module switch_holes_2d() {
    for (i = [0 : switch_count - 1]) {
		x = (i - (switch_count - 1) / 2) * switch_spacing_mm();
		translate([x, 0])
			circle(d=switch_hole_diameter, $fn=32);
    }
}

module switch_panel_2d() {
	difference() {
		makerpanel_2d(effective_horizontal_pitch(), verticalUnits);
		switch_holes_2d();
	}
}

module switch_panel() {
	panel_extrude(
		[hp_to_mm(effective_horizontal_pitch()), u_to_mm(verticalUnits)],
		panel_depth, chamfer_start=1.2)
		switch_panel_2d();
}

color(filament_color_to_hex(filament_color))
if (part == "assembly") {
	switch_panel();
} else if (part == "makerpanel") {
	switch_panel();
} else if (part == "panel_2d") {
	switch_panel_2d();
}

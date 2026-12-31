// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// Blank MakerPanel with standard mounting holes and no component cutouts.

include <makerpanel/common.scad>
include <makerpanel/panel.scad>

// [Part Selection]
part = "makerpanel"; // [makerpanel, panel_2d, assembly]

/* [Customization] */
// Filament color
filament_color = "Dark Green"; // [Lilac Purple, Dark Green, Ivory White, Marine Blue, Charcoal, Desert Tan, Dark Red, Ash Gray, Latte Brown, Dark Chocolate]
verticalUnits = 4; // [1:1:8] MakerPanel vertical units (U) for panel height
horizontalPitch = 35; // [4:1:40] MakerPanel horizontal pitch (HP) for panel width

/* [Hidden] */
blank_panel_depth = 3; // mm - thickness of the panel

epsilon = 0.01;


// ============================================
// Modules
// ============================================

module blank_panel_2d() {
	makerpanel_2d(horizontalPitch, verticalUnits);
}

module blank_panel(thickness = blank_panel_depth) {
	makerpanel(horizontalPitch, verticalUnits,
		thickness=thickness, chamfer_start=1.2);
}

module blank_panel_assembly() {
	color(filament_color_to_hex(filament_color))
		blank_panel();
}

// ============================================
// Output
// ============================================

color(filament_color_to_hex(filament_color))
if (part == "makerpanel") {
	blank_panel();
} else if (part == "panel_2d") {
	blank_panel_2d();
} else if (part == "assembly") {
	blank_panel_assembly();
}
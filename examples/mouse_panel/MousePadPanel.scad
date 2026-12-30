// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// MousePadPanel
// This file builds an independent MakerPanel for a flat mouse pad.
// The panel is a flat laser cuttable or 3d printable plate where the mouse pad can be mounted
// while the panel can be installed in a MakerRail compatible case or cyberdeck.

include <common.scad>
include <makerpanel/panel.scad>

// [Part Selection]
part = "makerpanel"; // [makerpanel, mousepad_panel_laser, assembly]

/* [Customization] */
// Filament color
filament_color = "Dark Green"; // [Lilac Purple, Dark Green, Ivory White, Marine Blue, Charcoal, Desert Tan, Dark Red, Ash Gray, Latte Brown, Dark Chocolate]
verticalUnits = 4; // [1:1:8] MakerPanel vertical units (U) for panel height
horizontalPitch = 35; // [4:1:40] MakerPanel horizontal pitch (HP) for panel width

// The mouse pad is just a maker panel with specific dimensions and no cutouts, 
// positioned on the right rear quadrant of the deck.

// However, it does have an interesting data point:
// Because the mousepad spans the keyboard bay AND right front of the deck, there needs to be 
// mounting holes in the mousepad area that are not obstructed by the keyboard bay.

/* [Hidden] */
mousepad_panel_depth = 3; // mm - thickness of the panel

epsilon = 0.01;


// ============================================
// Modules
// ============================================

module mousepad_panel_laser() {
	// 2D panel for SVG/DXF export - flat mousepad surface with no cutouts
	makerpanel_2d(horizontalPitch, verticalUnits);
}

module mousepad_panel(thickness = mousepad_panel_depth) {
	// 3D printable panel - flat mousepad surface with T-slot mounting holes
	makerpanel(horizontalPitch, verticalUnits,
		thickness=thickness, chamfer_start=1.2);
}

module mousepad_assembly() {
	// Assembly view showing the mousepad panel
	// This can be used to verify mounting and positioning
	color(filament_color_to_hex(filament_color))
		mousepad_panel();
}

// ============================================
// Output
// ============================================

color(filament_color_to_hex(filament_color))
if (part == "makerpanel") {
	mousepad_panel();
} else if (part == "mousepad_panel_laser") {
	mousepad_panel_laser();
} else if (part == "assembly") {
	mousepad_assembly();
}
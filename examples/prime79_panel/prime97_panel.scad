// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// Prime79 keyboard panel
// This file builds one wide panel for an 80% Prime79 keyboard.
// The supplied DXF describes the keyboard plate cutout and keyboard mounting
// holes. MakerPanel supplies the actual panel boundary and rail mounting holes.
// Reference: https://github.com/yushakobo/build-documents/tree/master/Primer79

include <common.scad>
include <makerpanel/panel.scad>

/* [Customization] */
// Filament color
filament_color = "Dark Green"; // [Lilac Purple, Dark Green, Ivory White, Marine Blue, Charcoal, Desert Tan, Dark Red, Ash Gray, Latte Brown, Dark Chocolate]
verticalUnits = 4; // [1:1:8] MakerPanel vertical units (U) for panel height
horizontalPitch = 70; // [70:1:80] MakerPanel horizontal pitch (HP) for panel width

// [Part Selection]
part = "assembly"; // [assembly, makerpanel, prime79_keyboard_laser]

/* [Hidden] */
keyboard_panel_depth = 3; // mm
keyboard_cutout = "Prime79_outline.dxf";
keyboard_cutout_depth = 3; // mm

epsilon = 0.01;

module prime79_outline_2d() {
	import(keyboard_cutout, center=true);
}

module prime79_keyboard_laser() {
	// Standard MakerPanel boundary plus keyboard cutout for laser export.
	difference() {
		makerpanel_2d(horizontalPitch, verticalUnits);
		prime79_outline_2d();
	}
}

module prime79_keyboard(thickness=keyboard_panel_depth) {
	// Standard MakerPanel body includes the panel mounting holes.
	difference() {
		color(filament_color_to_hex(filament_color))
			makerpanel(horizontalPitch, verticalUnits,
				thickness=thickness, chamfer_start=1.2);
		translate([0, 0, -epsilon])
			linear_extrude(height=max(keyboard_cutout_depth, thickness) + 2*epsilon)
				prime79_outline_2d();
	}
}

// Assembly is intentionally one wide keyboard panel; no mirrored half is
// added because Prime79 is a single integrated 80% keyboard.
module prime79_keyboard_assembly() {
	prime79_keyboard();
}

color(filament_color_to_hex(filament_color))
if (part == "assembly") {
	prime79_keyboard_assembly();
} else if (part == "makerpanel") {
	prime79_keyboard();
} else if (part == "prime79_keyboard_laser") {
	prime79_keyboard_laser();
}

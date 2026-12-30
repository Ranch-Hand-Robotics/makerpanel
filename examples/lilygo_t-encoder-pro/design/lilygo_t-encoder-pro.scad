// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// LilyGo T-Encoder Pro Dial
// This is a simple panel for the LilyGo T-Encoder Pro, which is a rotary encoder with an attached PCB and optional battery, designed for handheld projects.
// The panel is a flat laser cuttable or 3d printable plate where the encoder can be mounted
// while the panel can be installed in a MakerRail compatible case or cyberdeck.

include <makerpanel/panel.scad>

/* [Customization] */
// Filament color
filament_color = "Dark Green"; // [Lilac Purple, Dark Green, Ivory White, Marine Blue, Charcoal, Desert Tan, Dark Red, Ash Gray, Latte Brown, Dark Chocolate]
part = "makerpanel"; // [makerpanel]
verticalUnits = 4; //[1:1:8] MakerPanel vertical units (U) for panel height
horizontalPitch = 17; // [4:1:40] MakerPanel horizontal pitch (HP) for panel width

/* [Hidden] */
module hidden() {}

panel_depth = 3; // mm.

lilygo_radius = 37/2; // mm, radius of the circular area for the encoder

module lilygo_panel() {
    // 3D printable panel (same XY geometry as laser version, extruded in Z)
    difference() {
        makerpanel(horizontalPitch, verticalUnits,
            thickness=panel_depth, chamfer_start=1.2);

        // Cutout for the encoder
        translate([0, 0, -1])
            linear_extrude(height=panel_depth + 2)
                circle(r=lilygo_radius, $fn=32);

    }
}

color(filament_color_to_hex(filament_color))
if (part == "makerpanel") {
    lilygo_panel();
} else {
    assert(false, str("Unknown part: ", part));
}
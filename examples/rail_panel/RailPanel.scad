// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// Standard rack faceplate or HP/U bridge with integrated MakerRail slot rows.

include <makerpanel/common.scad>
use <makerpanel/panel.scad>
use <makerpanel/rack.scad>

/* [Part Selection] */
part = "makerpanel"; // [makerpanel, rail_panel_2d]

/* [Customization] */
// Filament color
filament_color = "Dark Green"; // [Lilac Purple, Dark Green, Ivory White, Marine Blue, Charcoal, Desert Tan, Dark Red, Ash Gray, Latte Brown, Dark Chocolate]
rackWidthInches = 10; // [10:10 inch, 19:19 inch, 0:Custom (HP)]
// Width for Custom (HP) bridges; ignored for standard racks
horizontalPitch = 50; // [12:1:100]
// 0 = single straight rail; otherwise use half-U steps
verticalUnits = 1; // [0:0.5:8]


/* [Hidden] */
panelThickness = 3; // [1:0.5:3] Panel thickness in millimeters
function is_single_rail() = verticalUnits == 0;
function is_custom_rack() = rackWidthInches == 0;
function effective_vertical_units() = is_single_rail()
    ? RACK_RAIL_HEIGHT / U : verticalUnits;
function rack_outer_width() = is_custom_rack()
    ? hp_to_mm(horizontalPitch) : rack_outer_width_mm(rackWidthInches);
function rack_hole_spacing() = rack_mount_c2c_mm(rackWidthInches);
function center_clearance() = is_custom_rack()
    ? rack_outer_width() - 2 * RACK_RAIL_HEIGHT
    : rack_center_clearance_mm(rackWidthInches);

module rail_panel_2d() {
    assert(
        rackWidthInches == 10 || rackWidthInches == 19 || is_custom_rack(),
        "Rack width must be 10 inches, 19 inches, or Custom (0)."
    );
    assert(!is_custom_rack() ||
        (horizontalPitch >= 12 && horizontalPitch == floor(horizontalPitch)),
        "Custom bridge width must be a whole number of HP, at least 12 HP.");
    assert(verticalUnits >= 0 && verticalUnits * 2 == floor(verticalUnits * 2),
        "Height must be nonnegative in half-U steps.");
    assert(panelThickness > 0, "Panel thickness must be positive.");
    assert(
        part == "makerpanel" || part == "rail_panel_2d",
        "Part must be makerpanel or rail_panel_2d."
    );

    intersection() {
        if (is_custom_rack())
            makerpanel_2d(horizontalPitch, effective_vertical_units());

        if (is_single_rail()) {
            rack_single_rail_2d(
                outer_width=rack_outer_width(),
                hole_c2c=rack_hole_spacing(),
                center_clearance=center_clearance(),
                rack_mounting_holes=!is_custom_rack()
            );
        } else {
            rack_faceplate_2d(
                rack_u=effective_vertical_units(),
                outer_width=rack_outer_width(),
                hole_c2c=rack_hole_spacing(),
                center_clearance=center_clearance(),
                rack_mounting_holes=!is_custom_rack()
            );
        }
    }
}

module rail_panel(thickness=panelThickness) {
    if (is_single_rail()) {
        panel_extrude(size=[rack_outer_width(), RACK_RAIL_HEIGHT],
            thickness=thickness, chamfer_start=1.2) {
            rail_panel_2d();
            rack_single_rail_outline_2d(
                outer_width=rack_outer_width(),
                center_clearance=center_clearance()
            );
        }
    } else {
        panel_extrude(size=[rack_outer_width(),
            u_to_mm(effective_vertical_units())],
            thickness=thickness, chamfer_start=1.2)
            rail_panel_2d();
    }
}

color(filament_color_to_hex(filament_color))
if (part == "rail_panel_2d") {
    rail_panel_2d();
} else if (part == "makerpanel") {
    rail_panel();
} else {
    assert(false, str("Unknown part: ", part));
}

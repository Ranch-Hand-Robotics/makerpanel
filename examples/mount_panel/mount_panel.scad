// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// Stud-panel-style mounting plate with selectable mounting patterns.
include <makerpanel/common.scad>
include <makerpanel/panel.scad>
use <makerpanel/sbc_mounts.scad>

/* [Customization] */
// Filament color
filament_color = "Dark Green"; // [Lilac Purple, Dark Green, Ivory White, Marine Blue, Charcoal, Desert Tan, Dark Red, Ash Gray, Latte Brown, Dark Chocolate]
mountType = "mod_grid"; // [mod_grid:Mod-grid compatible, sbc:SBC screw patterns]
horizontalPitch = 35; // [4:1:80] MakerPanel width in HP
verticalUnits = 4; // [1:1:8] MakerPanel height in U
inset = 15; // [11:1:30] Minimum solid border around the mounting grid, in mm

/* [SBC mounting] */
sbc = "all"; // [nano:Jetson Nano, pi:Raspberry Pi, latte:LattePanda Alpha/Beta, all:All patterns]
sbc_hole_clearance = 0.3; // [0:0.05:1]

/* [Part Selection] */
part = "makerpanel"; // [makerpanel, panel_2d]

/* [Hidden] */
module hidden() {}
panelThickness = 3;
modGridHoleSize = 5;
modGridGap = 3;

function panel_width() = hp_to_mm(horizontalPitch);
function panel_height() = u_to_mm(verticalUnits);
function mod_grid_pitch() = modGridHoleSize + modGridGap;
function mod_grid_columns() = floor(
    (panel_width() - 2*inset - modGridHoleSize)/mod_grid_pitch()) + 1;
function mod_grid_rows() = floor(
    (panel_height() - 2*inset - modGridHoleSize)/mod_grid_pitch()) + 1;
function mod_grid_x(column) = (column - (mod_grid_columns() - 1)/2)*mod_grid_pitch();
function mod_grid_y(row) = (row - (mod_grid_rows() - 1)/2)*mod_grid_pitch();

module mod_grid_2d() {
    for (column = [0:mod_grid_columns() - 1], row = [0:mod_grid_rows() - 1])
        translate([mod_grid_x(column), mod_grid_y(row)])
            square([modGridHoleSize, modGridHoleSize], center=true);
}

module mount_panel_2d() {
    difference() {
        makerpanel_2d(horizontalPitch, verticalUnits);
        if (mountType == "mod_grid")
            mod_grid_2d();
        else if (mountType == "sbc")
            sbc_mount_holes_2d(sbc, sbc_hole_clearance);
    }
}

module mount_panel() {
    panel_extrude([panel_width(), panel_height()], panelThickness, chamfer_start=1.2)
        mount_panel_2d();
}

assert(mountType == "mod_grid" || mountType == "sbc",
    "Mount type must be mod_grid or sbc.");
assert(horizontalPitch > 0 && horizontalPitch == floor(horizontalPitch)
    && verticalUnits >= 1, "Choose a positive whole HP width and at least 1U height.");
assert(inset >= RACK_RAIL_HEIGHT,
    "Inset must preserve the full rail mounting strips.");
assert(mountType != "mod_grid" || (mod_grid_columns() >= 1 && mod_grid_rows() >= 1),
    "Panel size and inset must leave room for at least one complete mod-grid hole.");
if (mountType == "sbc") {
    assert(sbc != "none", "Choose an SBC mounting pattern");
    sbc_mount_check(sbc, [panel_width() - 2*inset, panel_height() - 2*inset],
        sbc_hole_clearance);
}

color(filament_color_to_hex(filament_color))
if (part == "panel_2d") {
    mount_panel_2d();
} else if (part == "makerpanel") {
    mount_panel();
} else {
    assert(false, str("Unknown part: ", part));
}

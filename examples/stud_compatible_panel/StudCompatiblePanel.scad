// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// VentPanel-style mounting plate with selectable studs or retaining pin holes.
// Uses MCAD for studs and native cylinders for the recessed pin-hole profile.
include <makerpanel/common.scad>
include <makerpanel/panel.scad>
use <MCAD/lego_compatibility.scad>

/* [Customization] */
// Filament color
filament_color = "Dark Green"; // [Lilac Purple, Dark Green, Ivory White, Marine Blue, Charcoal, Desert Tan, Dark Red, Ash Gray, Latte Brown, Dark Chocolate]
surfaceType = "pin_holes"; // [studs: Studs, pin_holes: Pin holes]
horizontalPitch = 35; // [4:1:80] MakerPanel width in HP
verticalUnits = 1; // [1:1:8] MakerPanel height in U

/* [Stud surface] */
panelThickness = 3; // [1:0.5:3] Stud-mode plate thickness, excluding studs
inset = 5; // [5:1:30] Minimum solid border around the stud field, in mm
studDiameterAdjustment = 0; // [-0.2:0.01:0.2] Diametral print-fit correction in mm
studHeight = 2; // [1.6:0.05:2] MCAD defaults to 2 mm; calibrate against real parts

/* [Pin hole surface] */
pinInset = 1; // [0:1:30] Border around the pin grid, in mm
pinFieldThickness = 7.8; // [7.6:0.05:8] Pin-mode stock and socket thickness
pinDiameterAdjustment = 0; // [-0.15:0.01:0.1] Positive loosens the bore and end recesses
endReliefDepth = 0.7; // [0.3:0.05:1] Recess depth at each face

/* [Part Selection] */
part = "makerpanel"; // [makerpanel, panel_2d]

/* [Hidden] */
module hidden() {}
// Dimensions from the pinned MCAD generator, checked by the regression tests.
mcadStudDiameter = 4.8;
mcadStudHeight = 2;
mcadStudPitch = 8;
mcadWallThickness = 1.45;
mcadBlockHeight = 9.5;
pinPitch = mcadStudPitch;
nominalBoreDiameter = 4.85;
nominalEndReliefDiameter = 6.16;
referencePinLipDiameter = 5;
minimumWall = 1.4;
epsilon = 0.01;
$fn = 64;

function panel_width() = hp_to_mm(horizontalPitch);
function panel_height() = u_to_mm(verticalUnits);
function stud_diameter() = mcadStudDiameter + studDiameterAdjustment;
function stud_scale_xy() = stud_diameter()/mcadStudDiameter;
function stud_scale_z() = studHeight/mcadStudHeight;
function stud_footprint() = (mcadStudDiameter + 2*mcadWallThickness)*stud_scale_xy();
function stud_columns() = floor((panel_width() - 2*inset - stud_footprint())/mcadStudPitch) + 1;
function stud_rows() = floor((panel_height() - 2*inset - stud_footprint())/mcadStudPitch) + 1;
function stud_x(column) = (column - (stud_columns() - 1)/2)*mcadStudPitch;
function stud_y(row) = (row - (stud_rows() - 1)/2)*mcadStudPitch;
function field_width() = panel_width() - 2*pinInset;
function field_height() = panel_height() - 2*pinInset;
function pin_bore_diameter() = nominalBoreDiameter + pinDiameterAdjustment;
function end_relief_diameter() = nominalEndReliefDiameter + pinDiameterAdjustment;
function pin_footprint() = end_relief_diameter() + 2*minimumWall;
function pin_columns() = floor((field_width() - pin_footprint())/pinPitch) + 1;
function pin_rows() = floor((field_height() - pin_footprint())/pinPitch) + 1;
function pin_x(column) = (column - (pin_columns() - 1)/2)*pinPitch;
function pin_y(row) = (row - (pin_rows() - 1)/2)*pinPitch;
function bearing_length() = pinFieldThickness - 2*endReliefDepth;
// Symmetry makes this the distance to the nearest canonical corner mount.
function clears_mount_holes(x, y, diameter) =
    norm([abs(x) - (panel_width() - RACK_RAIL_HEIGHT)/2,
        abs(y) - (panel_height() - RACK_RAIL_HEIGHT)/2])
        >= (diameter + MOUNT_HOLE_DIAMETER)/2 + minimumWall;
// Retain the original 1.8 mm bevel where the recessed sockets leave enough wall.
function pin_chamfer_depth() = max(0, min(1.8,
    panel_width()/2 - pin_x(pin_columns() - 1) - end_relief_diameter()/2 - minimumWall,
    panel_height()/2 - pin_y(pin_rows() - 1) - end_relief_diameter()/2 - minimumWall));

module pin_grid() {
    for (column = [0:pin_columns() - 1], row = [0:pin_rows() - 1])
        if (clears_mount_holes(pin_x(column), pin_y(row), end_relief_diameter()))
            translate([pin_x(column), pin_y(row), 0]) children();
}

module compatible_pin_holes() {
    // Union each grid in 2D so preview sees three cutters, not three per socket.
    // Convexity covers sightlines crossing multiple sockets.
    gridConvexity = pin_columns() + pin_rows();
    translate([0, 0, -epsilon])
        linear_extrude(height=pinFieldThickness + 2*epsilon, convexity=gridConvexity)
            pin_grid() circle(d=pin_bore_diameter());
    // Wider mouths admit the collar and split tip; the narrower middle
    // leaves an annular shoulder for the reference pin's end lip.
    translate([0, 0, -epsilon])
        linear_extrude(height=endReliefDepth + epsilon, convexity=gridConvexity)
            pin_grid() circle(d=end_relief_diameter());
    translate([0, 0, pinFieldThickness - endReliefDepth])
        linear_extrude(height=endReliefDepth + epsilon, convexity=gridConvexity)
            pin_grid() circle(d=end_relief_diameter());
}

module compatible_stud() {
    // Embed only a thin MCAD base in the plate. Scale each 1x1 block, not
    // the grid, so fit corrections never change the 8 mm center spacing.
    translate([0, 0, panelThickness - epsilon])
        scale([stud_scale_xy(), stud_scale_xy(), stud_scale_z()])
            block(1, 1, epsilon/(mcadBlockHeight*stud_scale_z()),
                solid_bottom=true, center=true);
}

module stud_compatible_panel_2d() {
    difference() {
        makerpanel_2d(horizontalPitch, verticalUnits);
        if (surfaceType == "pin_holes")
            pin_grid() circle(d=pin_bore_diameter());
    }
}

module stud_compatible_panel() {
    difference() {
        union() {
            if (surfaceType == "studs") {
                makerpanel(horizontalPitch, verticalUnits,
                    thickness=panelThickness, chamfer_start=1.2);
                for (column = [0:stud_columns() - 1], row = [0:stud_rows() - 1])
                    if (clears_mount_holes(stud_x(column), stud_y(row), stud_diameter()))
                        translate([stud_x(column), stud_y(row), 0]) compatible_stud();
            }
            else
                makerpanel(horizontalPitch, verticalUnits, thickness=pinFieldThickness,
                    chamfer_start=pinFieldThickness - pin_chamfer_depth());
        }
        if (surfaceType == "pin_holes")
            compatible_pin_holes();
        // Keep native rail holes open through either surface.
        translate([0, 0, -epsilon])
            linear_extrude(height=(surfaceType == "studs"
                ? panelThickness + studHeight : pinFieldThickness) + 2*epsilon)
                difference() {
                    square([panel_width(), panel_height()], center=true);
                    makerpanel_2d(horizontalPitch, verticalUnits);
                }
    }
}

assert(surfaceType == "studs" || surfaceType == "pin_holes",
    "Surface type must be studs or pin_holes.");
assert(horizontalPitch > 0 && horizontalPitch == floor(horizontalPitch)
    && verticalUnits >= 1, "Choose a positive whole HP width and at least 1U height.");
assert(surfaceType != "studs" || (panelThickness > 0 && panelThickness <= 3),
    "Panel thickness must be positive and at most 3 mm to preserve the rail-hole edge land.");
assert(surfaceType != "studs" || (studDiameterAdjustment >= -0.2 && studDiameterAdjustment <= 0.2),
    "Diameter adjustment must be between -0.2 and 0.2 mm; center pitch remains 8 mm.");
assert(surfaceType != "studs" || (studHeight >= 1.6 && studHeight <= 2),
    "Stud height must be between 1.6 and 2 mm; test fit before printing a full panel.");
assert(surfaceType != "studs" || (stud_columns() >= 1 && stud_rows() >= 1),
    "Panel size and inset must leave room for at least one complete stud footprint.");
assert(surfaceType != "pin_holes" || pinInset >= 0,
    "Pin inset must be nonnegative.");
assert(surfaceType != "pin_holes" || (pinFieldThickness >= 7.6 && pinFieldThickness <= 8),
    "Pin field thickness must be 7.6-8 mm for the nominal one-unit connector-pin socket.");
assert(surfaceType != "pin_holes" || (pinDiameterAdjustment >= -0.15 && pinDiameterAdjustment <= 0.1
    && pin_bore_diameter() < referencePinLipDiameter),
    "Diameter adjustment must be -0.15 to +0.1 mm, retaining a bore smaller than the reference pin lip.");
assert(surfaceType != "pin_holes" || (endReliefDepth >= 0.3 && endReliefDepth <= 1 && bearing_length() > 0
    && end_relief_diameter() > referencePinLipDiameter
    && pinPitch - end_relief_diameter() >= minimumWall),
    "End recess depth must be 0.3-1 mm, with a retaining shoulder and material between holes.");
assert(surfaceType != "pin_holes" || (pin_columns() >= 1 && pin_rows() >= 1),
    "Panel size and pin inset must leave at least one complete pin hole with its surrounding wall.");

color(filament_color_to_hex(filament_color))
if (part == "panel_2d") {
    stud_compatible_panel_2d();
} else if (part == "makerpanel") {
    stud_compatible_panel();
} else {
    assert(false, str("Unknown part: ", part));
}

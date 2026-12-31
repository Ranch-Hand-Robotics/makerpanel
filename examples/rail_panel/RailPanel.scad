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
// Width for Custom (HP) bridges; 0 = vertical single rail; ignored for standard racks
horizontalPitch = 50; // [0:1:100]
// 0 = single straight rail; otherwise use half-U steps
verticalUnits = 1; // [0:0.5:8]

/* [Laser Fabrication] */
// Top and bottom bend flanges, for rail sets at least 1U high
innerFlanges = true;
// Flat flange depth; bend rearward after removing the temporary bridges
flangeDepth = 4; // [3:0.5:5]
// Temporary bridges between rails or flanges, spaced 1U (44.45 mm) across the width
breakawayTabs = true;

/* [Hidden] */
panelThickness = 3; // [1:0.5:3] Panel thickness in millimeters
bendSlotLength = 5;
bendSlotWidth = 0.5;
bendWeb = 1.5;
flangeEndRelief = 1;
bridgeWidth = 3;
bridgeNeckWidth = 0.8;
bridgeNeckLength = 1.5;
fabricationOverlap = 0.2;
function is_single_rail() = verticalUnits == 0;
function supports_inner_fabrication() = verticalUnits >= 1
    && (!is_custom_rack() || horizontalPitch >= 12);
function has_inner_flanges() = innerFlanges && supports_inner_fabrication();
function has_breakaway_tabs() = breakawayTabs && supports_inner_fabrication();
function is_custom_rack() = rackWidthInches == 0;
function is_vertical_rail() = is_custom_rack() && horizontalPitch == 0;
function effective_vertical_units() = is_single_rail()
    ? RACK_RAIL_HEIGHT / U : verticalUnits;
function rack_outer_width() = is_custom_rack()
    ? hp_to_mm(horizontalPitch) : rack_outer_width_mm(rackWidthInches);
function rack_hole_spacing() = rack_mount_c2c_mm(rackWidthInches);
function center_clearance() = is_custom_rack()
    ? max(0, rack_outer_width() - 2 * RACK_RAIL_HEIGHT)
    : rack_center_clearance_mm(rackWidthInches);

module inner_fabrication_2d() {
    openingWidth = rack_center_open_width_mm(rack_outer_width(),
        rack_hole_spacing(), center_clearance(), !is_custom_rack());
    openingHeight = rack_center_open_height_mm(verticalUnits);
    flangeWidth = openingWidth - 2 * flangeEndRelief;
    bridgeSpan = openingHeight - 2 * (has_inner_flanges() ? flangeDepth : 0);
    slotPitch = bendSlotLength + bendWeb;
    slotCount = floor((flangeWidth - bendWeb) / slotPitch);
    bridgeCount = floor((flangeWidth - 2 * bridgeWidth) / U) + 1;

    assert(!has_inner_flanges() || (flangeDepth >= 3 && flangeDepth <= 5),
        "Flange depth must be between 3 and 5 mm.");
    assert(!has_breakaway_tabs() || bridgeSpan > 2 * bridgeNeckLength + bridgeWidth,
        "Opening is too short for the breakaway bridge.");
    assert((!has_inner_flanges() || slotCount >= 1)
        && (!has_breakaway_tabs() || bridgeCount >= 1),
        "Opening is too narrow for the laser fabrication features.");

    if (has_inner_flanges())
        for (side = [-1, 1])
            translate([0, side * (openingHeight/2
                - (flangeDepth - fabricationOverlap)/2)])
                square([flangeWidth, flangeDepth + fabricationOverlap],
                    center=true);
    if (has_breakaway_tabs())
        for (i = [0:bridgeCount - 1])
            translate([(i - (bridgeCount - 1)/2) * U, 0]) {
                rotate(90)
                    obround_slot_2d(bridgeSpan - 2 * bridgeNeckLength,
                        bridgeWidth);
                for (side = [-1, 1])
                    translate([0, side * (bridgeSpan/2
                        - bridgeNeckLength/2)])
                        square([bridgeNeckWidth,
                            bridgeNeckLength + 2 * fabricationOverlap],
                            center=true);
            }
}

module rail_panel_2d() {
    assert(
        rackWidthInches == 10 || rackWidthInches == 19 || is_custom_rack(),
        "Rack width must be 10 inches, 19 inches, or Custom (0)."
    );
    assert(!is_custom_rack() || (horizontalPitch == floor(horizontalPitch) &&
        (horizontalPitch >= 4 || is_vertical_rail())),
        "Custom width must be 0 HP (vertical rail) or a whole number of at least 4 HP.");
    assert(!is_vertical_rail() || verticalUnits > 0,
        "A 0 HP vertical rail needs a positive U height.");
    assert(verticalUnits >= 0 && verticalUnits * 2 == floor(verticalUnits * 2),
        "Height must be nonnegative in half-U steps.");
    assert(panelThickness > 0, "Panel thickness must be positive.");
    assert(
        part == "makerpanel" || part == "rail_panel_2d",
        "Part must be makerpanel or rail_panel_2d."
    );

    difference() {
        union() {
            rail_panel_base_2d();
            if (has_inner_flanges() || has_breakaway_tabs())
                inner_fabrication_2d();
        }
        // Continue the bend slots into the rail side of the bend line.
        if (has_inner_flanges())
            inner_bend_slots_2d();
    }
}

module inner_bend_slots_2d() {
    flangeWidth = rack_center_open_width_mm(rack_outer_width(),
        rack_hole_spacing(), center_clearance(), !is_custom_rack())
        - 2 * flangeEndRelief;
    slotPitch = bendSlotLength + bendWeb;
    slotCount = floor((flangeWidth - bendWeb) / slotPitch);
    for (side = [-1, 1], i = [0:slotCount - 1])
        translate([(i - (slotCount - 1)/2) * slotPitch,
            side * rack_center_open_height_mm(verticalUnits)/2])
            obround_slot_2d(bendSlotLength, bendSlotWidth);
}

module rail_panel_base_2d() {
    if (is_vertical_rail()) {
        rotate(90)
            intersection() {
                makerpanel_2d(u_to_mm(verticalUnits) / HP,
                    RACK_RAIL_HEIGHT / U);
                rack_single_rail_2d(
                    outer_width=u_to_mm(verticalUnits),
                    hole_c2c=0,
                    center_clearance=u_to_mm(verticalUnits) - 2 * RACK_RAIL_HEIGHT,
                    rack_mounting_holes=false
                );
            }
    } else intersection() {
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
    if (is_vertical_rail()) {
        panel_extrude(size=[RACK_RAIL_HEIGHT, u_to_mm(verticalUnits)],
            thickness=thickness, chamfer_start=1.2)
            rail_panel_2d();
    } else if (is_single_rail()) {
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

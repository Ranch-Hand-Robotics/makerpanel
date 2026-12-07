// 10-inch or 19-inch rack faceplate with integrated MakerRail slot rows.

include <makerpanel/common.scad>
use <makerpanel/panel.scad>
use <makerpanel/rack.scad>

/* [Part Selection] */
part = "makerpanel"; // [makerpanel, rail_panel_2d]

/* [Customization] */
// Filament color
filament_color = "Dark Green"; // [Lilac Purple, Dark Green, Ivory White, Marine Blue, Charcoal, Desert Tan, Dark Red, Ash Gray, Latte Brown, Dark Chocolate]
rackWidthInches = 10; // [10, 19] 10 inches (254 mm) or 19 inches (482.6 mm)
verticalUnits = 1; // [0:1:8] 0 = one offset-ear rail; rotate its mate 180 degrees


/* [Hidden] */
panelThickness = 3; // [1:0.5:3] Panel thickness in millimeters
function is_single_rail() = verticalUnits == 0;
function effective_vertical_units() = max(1, verticalUnits);
function rack_outer_width() = rack_outer_width_mm(rackWidthInches);
function rack_hole_spacing() = rack_mount_c2c_mm(rackWidthInches);
function center_clearance() = rack_center_clearance_mm(rackWidthInches);

module rail_panel_2d() {
    assert(
        rackWidthInches == 10 || rackWidthInches == 19,
        "Rack width must be 10 inches or 19 inches."
    );
    assert(panelThickness > 0, "Panel thickness must be positive.");
    assert(
        part == "makerpanel" || part == "rail_panel_2d",
        "Part must be makerpanel or rail_panel_2d."
    );

    if (is_single_rail()) {
        rack_single_rail_2d(
            outer_width=rack_outer_width(),
            hole_c2c=rack_hole_spacing(),
            center_clearance=center_clearance()
        );
    } else {
        rack_faceplate_2d(
            rack_u=effective_vertical_units(),
            outer_width=rack_outer_width(),
            hole_c2c=rack_hole_spacing(),
            center_clearance=center_clearance()
        );
    }
}

module rail_panel(thickness=panelThickness) {
    if (is_single_rail()) {
        // The actual offset-ear outline replaces the rectangular envelope.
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

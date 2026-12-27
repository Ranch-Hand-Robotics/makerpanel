// Prototype tooling for the perforated inner flanges of RailPanel.
include <makerpanel/common.scad>
use <makerpanel/rack.scad>
use <makerpanel/rails.scad>
use <makerpanel/joints.scad>

/* [Part Selection] */
part = "assembly"; // [assembly, exploded, base, upper, center, base_MxN, upper_MxN, center_MxN]

/* [Rail] */
rackWidthInches = 10; // [10:10 inch, 19:19 inch]
verticalUnits = 1; // [1:0.5:4]
// Match the actual blank, not the printer layer height
sheetThickness = 3; // [0.5:0.1:3]
flangeDepth = 4; // [3:0.5:5]

/* [Forming Fit] */
// Inside bend radius at the base shoulder; qualify on a material coupon
bendRadius = 0.5; // [0.3:0.1:2]
// Extra space beyond sheet thickness on each side of the punch
formingClearance = 0.15; // [0.05:0.05:0.5]
guideClearance = 0.25; // [0.1:0.05:0.5]
// Radial clearance in each blind dowel receiver
dowelClearance = 0.2; // [0.1:0.05:0.4]

/* [Printing] */
// Auto gives one section for 10-inch and three for 19-inch
sections = 0; // [0:Auto, 1:One, 2:Two, 3:Three]
printBedLength = 256; // [180:1:500]
dovetailClearance = 0.15; // [0.05:0.05:0.35]

/* [Preview] */
// 0 = punch above guide; 1 = shoulder seated on the upper block
pressPosition = 0; // [0:0.1:1]

/* [Hidden] */
$fn = 40;
baseThickness = 16;
upperThickness = 14;
capThickness = 5;
clampRelief = 0.8;
dowelDiameter = 5;
dowelEmbed = 6;
dowelTip = 1.5;
receiverBottomClearance = 0.5;
flangeEndRelief = 1;
punchEndClearance = 0.25;
leadHeight = 2;
leadInset = 1;
stopWidth = 4;
jointDepth = 6;
jointNeck = 4;
jointHead = 6;
epsilon = 0.01;

function fab_width() = rack_outer_width_mm(rackWidthInches);
function fab_height() = u_to_mm(verticalUnits);
function fab_open_width() = rack_center_open_width_mm(fab_width(),
    rack_mount_c2c_mm(rackWidthInches),
    rack_center_clearance_mm(rackWidthInches));
function fab_bend_y() = rack_center_open_height_mm(verticalUnits)/2;
function fab_row_y() = (fab_height() - RACK_RAIL_HEIGHT)/2;
function fab_sections() = sections == 0 ? (rackWidthInches == 19 ? 3 : 1) : sections;
function fab_section_span() = fab_width()/fab_sections();
function fab_seam(i) = -fab_width()/2 + i * fab_section_span();
function fab_punch_half() = fab_bend_y() - bendRadius
    - sheetThickness - formingClearance;
function fab_punch_width() = fab_open_width()
    - 2 * (flangeEndRelief + punchEndClearance);
function fab_lead_inset() = max(leadInset,
    flangeDepth - bendRadius - sheetThickness - formingClearance + 0.5);
function fab_guide_half() = fab_punch_half() + guideClearance;
function fab_travel() = flangeDepth + bendRadius + sheetThickness;
function fab_stem_height() = upperThickness + sheetThickness + fab_travel() + leadHeight;
function fab_pin_length() = sheetThickness + dowelEmbed;
function fab_seam_distance(x) = fab_sections() == 1 ? fab_width()
    : min([for (i = [1:fab_sections() - 1]) abs(x - fab_seam(i))]);
function fab_pin_xs() =
    let(s = maker_rail_slot_layout(fab_open_width()))
    [for (i = [0:s[0] - 1])
        let(x = -fab_open_width()/2 + s[2] + s[1]/2 + i * s[3])
        if ((i == 0 || i == s[0] - 1
                || i == floor((s[0] - 1)/2) || i == ceil((s[0] - 1)/2))
            && fab_seam_distance(x) > jointDepth + dowelDiameter/2
                + dowelClearance + 2)
            x];
function fab_middle(i) = i > 0 && i < fab_sections() - 1;
function fab_bar_count(kind, i) = kind != "center" && fab_middle(i) ? 2 : 1;

module fab_validate() {
    assert(rackWidthInches == 10 || rackWidthInches == 19,
        "Select a 10-inch or 19-inch rack.");
    assert(verticalUnits >= 1 && verticalUnits <= 4
        && verticalUnits * 2 == floor(verticalUnits * 2),
        "Height must be 1U to 4U in half-U steps.");
    assert(sheetThickness > 0 && sheetThickness <= 3,
        "Measure sheet thickness; supported range is greater than 0 through 3 mm.");
    assert(flangeDepth >= 3 && flangeDepth <= 5, "Use a 3-5 mm flange.");
    assert(bendRadius > 0 && formingClearance > 0
        && guideClearance > 0 && dowelClearance > 0,
        "Bend radius and fit clearances must be positive.");
    assert(sections >= 0 && sections <= 3 && sections == floor(sections),
        "Sections must be Auto (0), 1, 2 or 3.");
    assert(dovetailClearance > 0 && dovetailClearance <= 0.35,
        "Dovetail clearance must be positive and at most 0.35 mm per side.");
    assert(fab_section_span() + (fab_sections() > 1 ? jointDepth : 0)
        <= printBedLength && fab_height() <= printBedLength,
        "Section exceeds the print bed: increase sections or printBedLength.");
    assert(fab_punch_half() > fab_lead_inset() + jointHead/2,
        "Punch tip is too narrow for the tooling and its dovetail.");
    assert(flangeDepth > bendRadius + sheetThickness + formingClearance,
        "Punch would miss the flange: reduce radius/thickness or increase flange depth.");
    assert(fab_punch_half() - fab_lead_inset() < fab_bend_y() - flangeDepth,
        "Punch tip cannot enter the flat flange opening.");
    assert(fab_guide_half() < fab_bend_y()
        && fab_guide_half() + stopWidth < fab_height()/2,
        "Guide and stop shoulder must fit inside the rack envelope.");
    assert(baseThickness > fab_travel() + leadHeight + 2
        && baseThickness > dowelEmbed + receiverBottomClearance + 3,
        "Base is too shallow for the forming stroke or blind receivers.");
    assert(dowelDiameter + 2 * dowelClearance < T_SLOT_HEIGHT,
        "Dowels and receiver clearance must fit the MakerRail openings.");
    assert(pressPosition >= 0 && pressPosition <= 1, "Press position must be 0 to 1.");
    for (i = [0:fab_sections() - 1])
        assert(len([for (x = fab_pin_xs())
            if (x > fab_seam(i) && x < fab_seam(i + 1)) x]) > 0,
            "Each section needs a slot-aligned dowel pair clear of its dovetails.");
    children();
}

module fab_rack_holes() {
    rack_mount_holes_2d(verticalUnits, rack_mount_c2c_mm(rackWidthInches));
}

module fab_base_void() {
    b = fab_bend_y();
    z = baseThickness - bendRadius;
    // At the top, the tangent is the RailPanel bend line; below it the
    // opening narrows by one inside radius per side.
    translate([-fab_open_width()/2, 0, 0])
        rotate([90, 0, 90])
            linear_extrude(fab_open_width())
                polygon(concat(
                    [[-b + bendRadius, -epsilon], [b - bendRadius, -epsilon]],
                    [for (a = [0:5:90])
                        [b - bendRadius * cos(a), z + bendRadius * sin(a)]],
                    [[b, baseThickness + epsilon], [-b, baseThickness + epsilon]],
                    [for (a = [90:-5:0])
                        [-b + bendRadius * cos(a), z + bendRadius * sin(a)]]));
}

module fab_base() {
    difference() {
        linear_extrude(baseThickness) square([fab_width(), fab_height()], center=true);
        fab_base_void();
        translate([0, 0, -epsilon])
            linear_extrude(baseThickness + 2 * epsilon) fab_rack_holes();
        for (x = fab_pin_xs(), side = [-1, 1])
            translate([x, side * fab_row_y(), baseThickness]) {
                translate([0, 0, -dowelEmbed - receiverBottomClearance])
                    cylinder(d=dowelDiameter + 2 * dowelClearance,
                        h=dowelEmbed + receiverBottomClearance + epsilon);
                translate([0, 0, -0.5])
                    cylinder(d1=dowelDiameter + 2 * dowelClearance,
                        d2=dowelDiameter + 2 * dowelClearance + 1, h=0.5 + epsilon);
            }
    }
}

module fab_upper() {
    difference() {
        union() {
            linear_extrude(upperThickness)
                square([fab_width(), fab_height()], center=true);
            for (x = fab_pin_xs(), side = [-1, 1])
                translate([x, side * fab_row_y(), 0]) {
                    translate([0, 0, -fab_pin_length() + dowelTip])
                        cylinder(d=dowelDiameter,
                            h=fab_pin_length() - dowelTip + epsilon);
                    translate([0, 0, -fab_pin_length()])
                        cylinder(d1=0.8, d2=dowelDiameter, h=dowelTip + epsilon);
                }
        }
        translate([0, 0, -epsilon]) {
            linear_extrude(upperThickness + 2 * epsilon) {
                square([fab_punch_width() + 2 * guideClearance,
                    2 * fab_guide_half()], center=true);
                fab_rack_holes();
            }
            linear_extrude(clampRelief + epsilon)
                square([fab_open_width(), 2 * fab_bend_y()], center=true);
        }
    }
}

module fab_center() {
    union() {
        linear_extrude(leadHeight,
            scale=[1, fab_punch_half()/(fab_punch_half() - fab_lead_inset())])
            square([fab_punch_width(), 2 * (fab_punch_half() - fab_lead_inset())],
                center=true);
        translate([0, 0, leadHeight])
            linear_extrude(fab_stem_height() - leadHeight)
                square([fab_punch_width(), 2 * fab_punch_half()], center=true);
        translate([0, 0, fab_stem_height()])
            linear_extrude(capThickness)
                square([fab_punch_width(),
                    2 * (fab_guide_half() + stopWidth)], center=true);
    }
}

module fab_body(kind) {
    if (kind == "base") fab_base();
    else if (kind == "upper") fab_upper();
    else if (kind == "center") fab_center();
    else assert(false, "Unknown fab block.");
}

module fab_section(kind, i, bar=0) {
    assert(i >= 0 && i < fab_sections() && i == floor(i), "Invalid length-section index.");
    split = kind != "center" && fab_middle(i);
    assert(bar == 0 || (bar == 1 && split),
        "Bar 1 is only for the upper bar of a middle frame section.");
    intersection() {
        fab_body(kind);
        translate([0, 0, -fab_pin_length() - 1])
            linear_extrude(fab_stem_height() + capThickness + fab_pin_length() + 2)
                panel_dovetail_tile_2d(
                    [fab_seam(i), -fab_height()/2, fab_seam(i + 1), fab_height()/2],
                    [i, 0], [fab_sections(), 1], jointDepth, dovetailClearance,
                    kind == "center" ? [[0, jointNeck, jointHead]]
                        : [for (side = [-1, 1])
                            [side * fab_row_y(), jointNeck, jointHead]], []);
        if (split)
            translate([-fab_width(), bar == 0 ? -fab_height() : 0,
                -fab_pin_length() - 1])
                cube([2 * fab_width(), fab_height(),
                    fab_stem_height() + capThickness + fab_pin_length() + 2]);
    }
}

module fab_print(kind, cell=undef) {
    segmented = !is_undef(cell);
    i = segmented ? cell[0] : 0;
    bar = segmented ? cell[1] : 0;
    shiftX = segmented ? (fab_seam(i) + fab_seam(i + 1))/2 : 0;
    shiftY = segmented && kind != "center" && fab_middle(i)
        ? (bar == 0 ? -1 : 1) * fab_row_y() : 0;
    h = kind == "upper" ? upperThickness : fab_stem_height() + capThickness;
    if (kind == "base")
        translate([-shiftX, -shiftY, 0])
            if (segmented) fab_section(kind, i, bar);
            else fab_body(kind);
    else
        translate([-shiftX, shiftY, h])
            rotate([180, 0, 0])
                if (segmented) fab_section(kind, i, bar);
                else fab_body(kind);
}

module fab_array(kind, cell) {
    if (cell[0] >= 0 && cell[0] < fab_sections()
        && cell[1] >= 0 && cell[1] < fab_bar_count(kind, cell[0]))
        fab_print(kind, cell);
}

module fab_print_layout(kind) {
    for (i = [0:fab_sections() - 1], bar = [0:fab_bar_count(kind, i) - 1])
        translate([i * (fab_section_span() + jointDepth + 10),
            bar * (fab_height() + 10), 0])
            fab_print(kind, [i, bar]);
}

module fab_assembly(explode=0) {
    upperZ = baseThickness + sheetThickness + explode;
    stopZ = upperZ + upperThickness;
    lift = (1 - pressPosition) * (fab_stem_height() + 1);
    color("SteelBlue") fab_base();
    color("DarkOrange") translate([0, 0, upperZ]) fab_upper();
    color("SeaGreen")
        translate([0, 0, stopZ - fab_stem_height() + lift + explode])
            fab_center();
}

module fab_dispatch() {
    baseIndex = panel_array_indices(part, "base_");
    upperIndex = panel_array_indices(part, "upper_");
    centerIndex = panel_array_indices(part, "center_");
    if (part == "assembly") fab_assembly();
    else if (part == "exploded") fab_assembly(20);
    else if (part == "base") fab_print("base");
    else if (part == "upper") fab_print("upper");
    else if (part == "center") fab_print("center");
    else if (part == "base_MxN") fab_print_layout("base");
    else if (part == "upper_MxN") fab_print_layout("upper");
    else if (part == "center_MxN") fab_print_layout("center");
    else if (!is_undef(baseIndex)) fab_array("base", baseIndex);
    else if (!is_undef(upperIndex)) fab_array("upper", upperIndex);
    else if (!is_undef(centerIndex)) fab_array("center", centerIndex);
    else assert(false, "Unknown part selector.");
}

fab_validate() fab_dispatch();

// Open-top low-voltage box; prototype joints, not a rated enclosure.
// HP/U size the rail footprint; layers count the base and 1U stack intervals.
include <makerpanel/common.scad>
use <makerpanel/makerstack.scad>
use <makerpanel/panel.scad>
use <makerpanel/sbc_mounts.scad>
use <makerpanel/rails.scad>
use <makerpanel/joints.scad>

/* [Box dimensions - MakerPanel units] */
horizontalPitch = 36; // [24:1:192] Width in HP (rail-center span)
verticalUnits = 3; // [2:1:6] Length in U (panel span)
layers = 3; // [2:1:5] Depth in layer units (including base)

/* [Appearance and mounting] */
filament_color = "Dark Green"; // [Lilac Purple, Dark Green, Ivory White, Marine Blue, Charcoal, Desert Tan, Dark Red, Ash Gray, Latte Brown, Dark Chocolate]
greebles = true;
// Greeble style
greeble_style = "cyberpunk"; // [cyberpunk:Cyberpunk, spaceship:Spaceship, aircraft:Aircraft, airship:Airship, steampunk:Steampunk, none:None]
// Mounts belong to the bottom/base only; screw axes are vertical (Z).
mounting = "none"; // [none,tabs,keyslots]

/* [Bottom SBC mounting] */
// Through holes for screws and separate spacers, independent of external mounts.
sbc = "none"; // [none:None, nano:Jetson Nano, pi:Raspberry Pi, latte:LattePanda Alpha/Beta, all:All patterns]

/* [Rear panel] */
// Cyberdeck rear opening; requires at least 36HP. No inserts.
power_panel = false;

/* [Part Selection] */
// MxN templates also accept concrete tokens such as tier_2x1 (zero-based).
part = "assembly"; // [assembly,exploded,makerpanel,tier,base_MxN,tier_MxN,joint]

/* [Hidden] */
$fn = 48;
show_panel = false;
corner_radius = 2; // [0:0.25:3]
// Automatic tiling assumes a 220mm usable XY bed; defaults have no joint gap.
bed_size = 220;
join_clearance = 0;
split_columns = 0;
split_rows = 0;
tile_x = 0;
tile_y = 0;
floor_t = 3;
wall_t = 3.2;
wall_gap = 0.6;
depth = 15;
channel = makerstack_channel_dimensions();
support = channel[0] + 2 * channel[3];
nut = [8, 0.25, 8];
post = concat([14, 14, 3, 6.2, 3.4], makerstack_key_dimensions());
cap = makerstack_rail_total_t(RACK_RAIL_THICKNESS, 0);
pitch = u_to_mm(1);
frame = hp_to_mm(horizontalPitch);
spacing = u_to_mm(verticalUnits) - RACK_RAIL_HEIGHT;
width = frame + support + 2 * (wall_t + wall_gap);
length = spacing + support + 2 * (wall_t + wall_gap);
// Match rear_panel.scad standalone defaults and rear_panel_geometry.scad datums.
power_size = [160, 30];
power_fit = 0.2;
power_recess = 2;
power_boss_depth = 13;
power_wall_t = 2 * power_recess + power_boss_depth;
power_bounds = [-power_size[1] / 2 + 2, power_size[1] / 2 - 1.5];
power_screw_x = power_size[0] / 2 - 8;
power_opening = [power_size[0] - 2 * (8 + 5.25 / 2 + 3), power_size[1] - 4];
power_pilot_depth = min(7, (power_boss_depth - 1) / 2);
power_center_z = floor_t + wall_t + power_fit + power_size[1] / 2;
base_z = power_panel ? floor_t + 2 * wall_t + power_size[1] + 2 * power_fit
    : floor_t + depth;
upper_tiers = layers - 1;
height = base_z + upper_tiers * pitch;
// Identical upper tiers each span one MakerStack 1U seating interval.
tier_pitch = (height - base_z) / upper_tiers;
joint_depth = 4;
wall_neck = 1.6;
wall_head = 2.4;
floor_neck = 6;
floor_head = 10;
tab_projection = 8;
detail_projection = greebles && greeble_style != "none" ? 1.2 : 0;
feature_margin = max(detail_projection, mounting == "tabs" ? tab_projection : 0);
// Conservative envelope includes tongues on either edge and decorations.
tile_span = bed_size - 2 * (joint_depth + feature_margin) - 2;
nx = split_columns == 0 ? ceil(width / tile_span) : split_columns;
ny = split_rows == 0 ? ceil(length / tile_span) : split_rows;

assert(horizontalPitch >= 24 && horizontalPitch == floor(horizontalPitch)
    && verticalUnits >= 2 && verticalUnits == floor(verticalUnits)
    && layers >= 2 && layers == floor(layers),
    "Use whole MakerPanel units: width >= 24HP, length >= 2U, depth >= 2 layers including the base");
assert(width > 0 && length > 0 && height >= base_z + pitch,
    str("Height must allow the ", base_z, "mm base plus one full 1U tier"));
assert(!power_panel || frame - post[0] > power_size[0] + 2 * (wall_t + power_fit),
    "Set width to at least 36HP: clear rear pillar span must exceed the 160mm cyberdeck rear panel and its mounting border");
assert(bed_size >= 100 && tile_span > 60,
    "Use at least a 100mm usable bed");
assert(join_clearance >= 0 && join_clearance <= 0.35,
    "Qualify 0..0.35mm per-side dovetail clearance");
assert(corner_radius >= 0 && corner_radius <= wall_t,
    "Corner radius must be between zero and the wall thickness");
assert(mounting == "none" || mounting == "tabs" || mounting == "keyslots",
    "Unknown bottom mounting option");
assert(len(search([greeble_style],
    ["cyberpunk", "spaceship", "aircraft", "airship", "steampunk", "none"], 0)[0]) > 0,
    "Unknown greeble style");
assert(split_columns >= 0 && split_columns <= 40 && split_columns == floor(split_columns)
    && split_rows >= 0 && split_rows <= 40 && split_rows == floor(split_rows),
    "Split columns/rows must be integers from 0 (automatic) to 40");
assert(width / nx <= tile_span && length / ny <= tile_span,
    "Selected M x N grid exceeds the usable bed; increase columns/rows or use 0 for automatic");
assert(tile_x >= 0 && tile_x == floor(tile_x)
    && tile_y >= 0 && tile_y == floor(tile_y),
    "Tile coordinates must be nonnegative integers");

function box_cell_bounds(ix, iy) =
    [-width / 2 + ix * width / nx, -length / 2 + iy * length / ny,
     -width / 2 + (ix + 1) * width / nx, -length / 2 + (iy + 1) * length / ny];

// The upper tiers are the enclosure walls, not supports inside a shell.
function box_cell_active(c, kind) =
    kind == "base" ? true :
    let(inner = [frame - support, spacing - support])
    !(c[0] >= -inner[0] / 2 && c[2] <= inner[0] / 2
            && c[1] >= -inner[1] / 2 && c[3] <= inner[1] / 2);

function box_cells(kind) =
    [for (iy = [0:ny - 1], ix = [0:nx - 1])
        if (box_cell_active(box_cell_bounds(ix, iy), kind)) [ix, iy]];

// [position along seam, neck, head]. Thin wall joints fit inside 3.2mm.
// Every tier joins both its thin walls and its wider rail supports.
function box_stations(lo, hi, axis, kind) =
    let(edge = ((axis == 0 ? length : width) - wall_t) / 2,
        rail = (axis == 0 ? spacing : frame) / 2,
        count = max(1, floor((hi - lo) / 35)))
    concat(
        [for (p = [-edge, edge])
            if (p >= lo && p <= hi) [p, wall_neck, wall_head]],
        [for (p = [-rail, rail])
            if (p >= lo && p <= hi) [p, floor_neck, floor_head]],
        kind == "base" ?
            [for (i = [0:count - 1])
                let(p = lo + (i + 0.5) * (hi - lo) / count)
                if (abs(p) < edge - floor_head) [p, floor_neck, floor_head]] : []);

module box_dovetail_2d(neck, head) {
    panel_dovetail_2d(joint_depth, neck, head);
}

module box_seam_2d(at, stations, axis, female = false) {
    for (s = stations)
        translate(axis == 0 ? [at, s[0]] : [s[0], at])
            rotate(axis == 0 ? 0 : 90)
                offset(delta = female ? join_clearance : 0)
                    box_dovetail_2d(s[1], s[2]);
}

// West/south receive sockets, east/north carry tongues. All joints slide
// parallel to Z; there is no impossible lateral insertion of a wide head.
// The same exact seam stations serve both adjacent cells.
module box_tile_2d(ix, iy, kind) {
    c = box_cell_bounds(ix, iy);
    xs = box_stations(c[1], c[3], 0, kind);
    ys = box_stations(c[0], c[2], 1, kind);
    margin = feature_margin + 0.1;
    panel_dovetail_tile_2d(c, [ix, iy], [nx, ny], joint_depth,
        join_clearance, xs, ys, margin);
}

module box_support(base = false) {
    difference() {
        makerstack_support(base = base, frame = frame, spacing = spacing,
            pitch = tier_pitch, depth = depth, cap = cap, channel = channel,
            nut = nut, post = post, metal = 0);
        // Retain corner joint pads; the span between pillars is no longer a rail.
        if (base && power_panel)
            translate([0, spacing / 2, -depth / 2])
                cube([frame - post[0], support + 0.04, depth + 0.04], center = true);
    }
}

// Local XY is the panel face; local +Z points inward from the rear (+Y).
module box_power_placement() {
    translate([0, length / 2, power_center_z])
        rotate([90, 0, 0]) children();
}

module box_power_cutout() {
    box_power_placement() {
        translate([0, 0, -0.02])
            linear_extrude(power_wall_t + 0.04)
                square(power_opening, center = true);
        for (inside = [false, true]) {
            translate([0, (power_bounds[0] + power_bounds[1]) / 2,
                inside ? power_wall_t - power_recess : -0.02])
                linear_extrude(power_recess + 0.02)
                    square([power_size[0] + 2 * power_fit,
                        power_bounds[1] - power_bounds[0] + 2 * power_fit], center = true);
            for (sx = [-1, 1])
                translate([sx * power_screw_x, 0,
                    inside ? power_wall_t - power_recess + 0.02 : power_recess - 0.02])
                    rotate([inside ? 180 : 0, 0, 0])
                        cylinder(d = 2.5, h = power_pilot_depth + 0.02, $fn = 32);
        }
    }
}

module box_outline_2d(inset = 0) {
    size = [width - 2 * inset, length - 2 * inset];
    if (corner_radius > inset)
        translate(-size / 2)
            rounded_square(size, corner_radius - inset);
    else square(size, center = true);
}

module box_floor() {
    sbc_mount_check(sbc, [frame - support, spacing - support]);
    if (mounting == "keyslots")
        for (spec = sbc_mount_specs(sbc), p = sbc_mount_points(spec),
            x = [-width / 4, width / 4], y = [-length / 6, length / 6])
            assert(norm(p - [x, min(max(p[1], y), y + 8)])
                >= (spec[5]) / 2 + 4 + 2,
                "SBC hole conflicts with a bottom keyslot; resize the box or choose tabs/none");
    difference() {
        union() {
            linear_extrude(floor_t) box_outline_2d();
            translate([0, 0, base_z]) box_level(true);
            if (mounting == "tabs") box_tabs();
        }
        if (mounting == "keyslots") box_keyslots();
        translate([0, 0, -0.02])
            linear_extrude(floor_t + 0.04)
                sbc_mount_holes_2d(sbc);
        if (power_panel) box_power_cutout();
    }
}

// Local XY is the decorated face; +Z is outward. Both ends are beveled
// for upright previews and inverted tier printing, with <=45-degree flanks.
module box_relief(projection) {
    hull() {
        translate([0, 0, -0.04])
            linear_extrude(0.02) children();
        translate([0, 0, projection - 0.02])
            linear_extrude(0.02)
                offset(delta = -projection) children();
    }
}

module box_relief_cut(projection) {
    hull() {
        translate([0, 0, -0.06])
            linear_extrude(0.02) children();
        translate([0, 0, projection])
            linear_extrude(0.02)
                offset(delta = projection) children();
    }
}

module box_armor_2d(w, h) {
    c = min(1, h / 21, w / 42);
    polygon([[-w / 2 + 4 * c, -h / 2], [w / 2 - 7 * c, -h / 2],
        [w / 2, -h / 2 + 7 * c], [w / 2, h / 2 - 3 * c],
        [w / 2 - 3 * c, h / 2], [-w / 2 + 7 * c, h / 2],
        [-w / 2 + 7 * c, h / 2 - 3 * c], [-w / 2, h / 2 - 3 * c],
        [-w / 2, -h / 2 + 4 * c]]);
}

module box_cyberpunk_greebles(w, h) {
    plate_inset = min(4, h / 4);
    union() {
        difference() {
            box_relief(0.6) box_armor_2d(w, h);
            box_relief_cut(0.6)
                offset(delta = -plate_inset + 0.4) box_armor_2d(w, h);
        }
        difference() {
            box_relief(detail_projection)
                offset(delta = -plate_inset) box_armor_2d(w, h);
            // Cosmetic louvers expose the wall, not the equipment bay.
            for (x = [w / 2 - 30, w / 2 - 24, w / 2 - 18])
                translate([x, 0])
                    box_relief_cut(detail_projection)
                        rotate(-25) square([2, h], center = true);
        }
        // Broken circuit trace with an enlarged terminal pad.
        translate([-w / 2 + 3, -h / 2 - 1.8, 0])
            box_relief(0.6)
                union() {
                    square([w * 0.55, 1.6]);
                    translate([w * 0.55 - 1.6, 0]) square([3.2, 3.2]);
                }
    }
}

module box_themed_greebles(w, h) {
    if (greeble_style == "spaceship") {
        // Three angular hull panels with long recessed cooling slots.
        for (x = [-w / 3, 0, w / 3])
            translate([x, 0, 0])
                difference() {
                    box_relief(detail_projection)
                        scale([w * 0.31, h])
                            polygon([[-0.5, -0.22], [-0.33, -0.5],
                                [0.5, -0.5], [0.5, 0.22],
                                [0.33, 0.5], [-0.5, 0.5]]);
                    for (y = [-h / 5, h / 5])
                        translate([0, y, 0])
                            box_relief_cut(detail_projection)
                                square([w / 6, 1.4], center = true);
                }
    } else if (greeble_style == "aircraft") {
        // Swept stiffeners and two rows of raised rivets.
        for (side = [-1, 1])
            scale([side, 1, 1]) {
                box_relief(0.85)
                    scale([w, h])
                        polygon([[0.025, -0.15], [0.35, 0.06],
                            [0.48, 0.22], [0.27, 0.22], [0.025, 0.08]]);
                for (i = [0:7], y = [-h * 0.35, h * 0.35])
                    translate([w * (0.03 + 0.062 * i), y, 0])
                        box_relief(0.6) circle(d = 2.4, $fn = 16);
            }
    } else if (greeble_style == "airship") {
        // Rounded envelope with shallow transverse ribs.
        difference() {
            box_relief(detail_projection)
                hull()
                    for (x = [-w / 2 + h / 2, w / 2 - h / 2])
                        translate([x, 0]) circle(d = h);
            for (i = [-2:2])
                translate([i * w / 7, 0, 0.6])
                    box_relief_cut(detail_projection - 0.6)
                        square([1.6, h + 2], center = true);
        }
    } else if (greeble_style == "steampunk") {
        // Linked cog covers with recessed hubs and visible teeth.
        r = h * 0.36;
        box_relief(0.6) square([w, 3.2], center = true);
        for (x = [-w / 3, 0, w / 3])
            translate([x, 0, 0])
                difference() {
                    union() {
                        box_relief(detail_projection) circle(r = r);
                        for (a = [0:45:315])
                            rotate(a)
                                translate([r * 0.97, 0, 0])
                                    box_relief(1)
                                        square([max(2.4, r * 0.4), max(2.8, r * 0.6)],
                                            center = true);
                    }
                    box_relief_cut(detail_projection) circle(r = r * 0.42);
                }
    }
}

module box_greeble_face(span, wall_height) {
    w = span - 20;
    h = wall_height - 2 * min(4, wall_height / 7.5);
    translate([0, -wall_height / 2, 0])
        if (greeble_style == "cyberpunk")
            box_cyberpunk_greebles(w, h);
        else
            box_themed_greebles(w, h);
}

// Decorate all four walls, including the shallow base. The rear-panel
// keepout includes its seating recess and a 2mm border, through the relief.
module box_greebles(base = false) {
    wall_height = base ? base_z - floor_t : tier_pitch;
    for (sy = [-1, 1])
        translate([0, sy * length / 2, 0])
            rotate([90, 0, sy < 0 ? 0 : 180])
                difference() {
                    box_greeble_face(width, wall_height);
                    if (base && power_panel && sy > 0)
                        translate([0, -wall_height / 2, detail_projection / 2])
                            cube([power_size[0] + 2 * (power_fit + 2),
                                wall_height + 0.2, detail_projection + 0.2],
                                center = true);
                }
    for (sx = [-1, 1])
        translate([sx * width / 2, 0, 0])
            rotate([90, 0, sx * 90]) box_greeble_face(length, wall_height);
}

module box_tabs() {
    for (x = [-width / 4, width / 4], sy = [-1, 1])
        translate([x, sy * length / 2, 0])
            difference() {
                translate([-7, sy < 0 ? -tab_projection : -wall_t, 0])
                    cube([14, wall_t + tab_projection, floor_t]);
                translate([0, sy * tab_projection / 2, -0.02])
                    cylinder(d = 4.5, h = floor_t + 0.04);
            }
}

// Heads enter from underneath and slide along +Y into the narrow stems.
module box_keyslots() {
    for (x = [-width / 4, width / 4], y = [-length / 6, length / 6])
        translate([x, y, -0.02])
                linear_extrude(floor_t + 0.04)
                    union() {
                        circle(d = 8);
                        hull() {
                            circle(d = 4.5);
                            translate([0, 8]) circle(d = 4.5);
                        }
                    }
}

// Seating plane at Z=0; walls reach the seating plane of the tier below.
module box_level(base = false) {
    bottom = base ? -(base_z - floor_t) : -tier_pitch;
    difference() {
        union() {
            translate([0, 0, bottom])
                linear_extrude(-bottom)
                    difference() {
                        box_outline_2d();
                        box_outline_2d(wall_t);
                    }
            // Collar stays strictly outside the shared rail support.
            translate([0, 0, -depth])
                linear_extrude(depth)
                    difference() {
                        box_outline_2d();
                        square([frame + support, spacing + support], center = true);
                    }
            box_support(base);
            if (base && power_panel)
                translate([-(power_size[0] / 2 + wall_t + power_fit),
                    length / 2 - power_wall_t, bottom])
                    cube([power_size[0] + 2 * (wall_t + power_fit),
                        power_wall_t, -bottom]);
            if (detail_projection > 0) box_greebles(base);
        }
    }
}

module box_tile(kind, cell) {
    intersection() {
        if (kind == "base") box_floor();
        else box_level();
        translate([0, 0, -tier_pitch - post[7] - 1])
            linear_extrude(height + tier_pitch + post[7] + 2)
                box_tile_2d(cell[0], cell[1], kind);
    }
}

module box_all_tiles(kind) {
    for (cell = box_cells(kind)) box_tile(kind, cell);
}

module box_assembly(gap = 0) {
    box_all_tiles("base");
    for (i = [1:upper_tiers])
            translate([0, 0, base_z + i * (tier_pitch + gap)])
                box_all_tiles("tier");
    if (show_panel)
        translate([0, 0, height + (upper_tiers + 1) * gap])
            makerpanel(min(16, horizontalPitch), verticalUnits);
}

module box_print_cell(kind, cell) {
    c = box_cell_bounds(cell[0], cell[1]);
    // Center the nominal cell on the bed; true XY envelope includes tongues.
    translate([-(c[0] + c[2]) / 2,
        (kind == "base" ? -1 : 1) * (c[1] + c[3]) / 2, 0])
        if (kind == "base") box_tile(kind, cell);
        else rotate([180, 0, 0]) box_tile(kind, cell);
}

module box_print_piece(kind) {
    for (cell = box_cells(kind))
        translate([cell[0] * (bed_size + 5), cell[1] * (bed_size + 5), 0])
            box_print_cell(kind, cell);
}

// Like cyberdeck.scad, host probes beyond array bounds emit no geometry.
module box_array(kind, ix, iy) {
    if (ix >= 0 && iy >= 0 && ix < nx && iy < ny
        && box_cell_active(box_cell_bounds(ix, iy), kind))
        box_print_cell(kind, [ix, iy]);
}

function box_uint(text, i = 0, value = 0) =
    i == len(text) ? (i > 0 ? value : undef) :
    ord(text[i]) < ord("0") || ord(text[i]) > ord("9") ? undef :
    box_uint(text, i + 1, value * 10 + ord(text[i]) - ord("0"));

function box_array_indices(token, prefix) =
    let(matches = len(token) > len(prefix)
            && [for (i = [0:len(prefix) - 1]) token[i]]
                == [for (i = [0:len(prefix) - 1]) prefix[i]],
        separators = matches ? [for (i = [len(prefix):len(token) - 1])
            if (token[i] == "x") i] : [],
        at = len(separators) == 1 ? separators[0] : -1,
        x = at > len(prefix) ? box_uint(
            [for (i = [len(prefix):at - 1]) token[i]]) : undef,
        y = at >= 0 && at < len(token) - 1 ? box_uint(
            [for (i = [at + 1:len(token) - 1]) token[i]]) : undef)
    !is_undef(x) && !is_undef(y) ? [x, y] : undef;

// Two wall-size dovetails as a small fit/slide coupon, Z=0 on the bed.
module box_joint_coupon() {
    for (side = [0, 1])
        translate([side * 24, 0, 0])
            linear_extrude(12)
                if (side == 0)
                    union() {
                        translate([-10, -wall_t / 2]) square([10, wall_t]);
                        box_dovetail_2d(wall_neck, wall_head);
                    }
                else difference() {
                    translate([0, -wall_t / 2]) square([10, wall_t]);
                    offset(delta = join_clearance)
                        box_dovetail_2d(wall_neck, wall_head);
                }
}

echo(rail_hp = horizontalPitch, panel_u = verticalUnits,
    upper_tiers = upper_tiers, tier_interval = tier_pitch,
    base_height = base_z, outside_mm = [width, length, height],
    grid = [nx, ny], base_pieces = len(box_cells("base")),
    tier_pieces = len(box_cells("tier")));

base_index = box_array_indices(part, "base_");
tier_index = box_array_indices(part, "tier_");

color(filament_color_to_hex(filament_color))
if (part == "assembly") {
    box_assembly();
} else if (part == "exploded") {
    box_assembly(20);
} else if (part == "makerpanel") {
    box_print_piece("base");
} else if (part == "tier") {
    box_print_piece("tier");
} else if (part == "base_MxN") {
    box_array("base", tile_x, tile_y);
} else if (part == "tier_MxN") {
    box_array("tier", tile_x, tile_y);
} else if (part == "joint") {
    box_joint_coupon();
} else if (!is_undef(base_index)) {
    box_array("base", base_index[0], base_index[1]);
} else if (!is_undef(tier_index)) {
    box_array("tier", tier_index[0], tier_index[1]);
} else {
    assert(false, "Unknown part selector");
}

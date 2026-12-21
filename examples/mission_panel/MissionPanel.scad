// Single wall-bearing MakerStack tier with a flat bottom mounting plane.
// Low-voltage prototype; not a load-rated mount or sealed enclosure.
include <makerpanel/common.scad>
use <makerpanel/makerstack.scad>
use <makerpanel/rails.scad>
use <makerpanel/greebles.scad>

/* [Part Selection] */
part = "assembly"; // [assembly,makerpanel]

/* [Size] */
horizontalPitch = 35; // [24:1:192] Width in HP (rail-center span)
verticalUnits = 3; // [1:1:6] Length in U (panel span)

/* [Appearance] */
filament_color = "Dark Green"; // [Lilac Purple, Dark Green, Ivory White, Marine Blue, Charcoal, Desert Tan, Dark Red, Ash Gray, Latte Brown, Dark Chocolate]
greebles = true;
greeble_style = "cyberpunk"; // [cyberpunk:Cyberpunk, spaceship:Spaceship, aircraft:Aircraft, airship:Airship, steampunk:Steampunk, none:None]

/* [Hidden] */
$fn = 48;
// A 10mm channel clears the reference nut's turning envelope within an 11mm rail.
channel = [10, 8, 2.5, (RACK_RAIL_HEIGHT - 10) / 2];
wall_t = channel[3] + 1;
inner_wall_t = 2;
corner_radius = channel[3];
corner_reinforcement = 3.2;
support = channel[0] + 2 * channel[3];
nut = [8, 0.25, 8];
post = concat([RACK_RAIL_HEIGHT, RACK_RAIL_HEIGHT, 3, 6.2, 3.4],
    makerstack_key_dimensions());
cap = makerstack_rail_total_t(RACK_RAIL_THICKNESS, 0);
// Only the slotted cap, nut channel and underside screw seat set the depth.
depth = cap + channel[1];
height = depth + post[2];
frame = hp_to_mm(horizontalPitch);
spacing = u_to_mm(verticalUnits) - RACK_RAIL_HEIGHT;
width = frame + channel[0] + 2 * wall_t;
length = spacing + channel[0] + 2 * wall_t;
detail_projection = greebles && greeble_style != "none" ? 1.2 : 0;

assert(horizontalPitch >= 24 && horizontalPitch == floor(horizontalPitch)
    && verticalUnits >= 1 && verticalUnits == floor(verticalUnits),
    "Use whole MakerPanel units: width >= 24HP and length >= 1U");
assert(corner_radius >= 0 && corner_radius <= wall_t,
    "Corner radius must be between zero and the wall thickness");
assert(len(search([greeble_style], greeble_styles(), 0)[0]) > 0,
    "Unknown greeble style");

module mission_outline_2d(inset = 0) {
    size = [width - 2 * inset, length - 2 * inset];
    if (corner_radius > inset)
        translate(-size / 2)
            rounded_square(size, corner_radius - inset);
    else square(size, center = true);
}

module mission_corners() {
    intersection() {
        translate([0, 0, -height])
            linear_extrude(height) mission_outline_2d();
        makerstack_posts(frame / 2, spacing)
            translate([0, 0, -height])
                makerstack_column(height,
                    post[0] + 2 * corner_reinforcement,
                    post[1] + 2 * corner_reinforcement,
                    post[2], post[3], post[4], [post[5], post[6], 0]);
    }
}

module mission_inner_wall() {
    // The channel-facing edge stays fixed; all added thickness enters the cavity.
    inner = [frame - channel[0], spacing - channel[0]];
    translate([0, 0, -height])
        linear_extrude(height)
            difference() {
                square(inner, center = true);
                square(inner - [2 * inner_wall_t, 2 * inner_wall_t], center = true);
            }
}

// Grow the outer skirt 1mm beyond the rail outline without narrowing the channel.
module mission_panel() {
    translate([0, 0, height]) {
        translate([0, 0, -height])
            linear_extrude(height)
                difference() {
                    mission_outline_2d();
                    mission_outline_2d(wall_t);
                }
        makerstack_support(base = false, frame = frame, spacing = spacing,
            pitch = height, depth = depth, cap = cap, channel = channel,
            nut = nut, post = post, metal = 0);
        mission_inner_wall();
        mission_corners();
        if (detail_projection > 0) {
            for (sy = [-1, 1])
                translate([0, sy * length / 2, 0])
                    rotate([90, 0, sy < 0 ? 0 : 180])
                        greeble_face(width, height, greeble_style, detail_projection);
            for (sx = [-1, 1])
                translate([sx * width / 2, 0, 0])
                    rotate([90, 0, sx * 90])
                        greeble_face(length, height, greeble_style, detail_projection);
        }
    }
}

echo(rail_hp = horizontalPitch, panel_u = verticalUnits, tiers = 1,
    outside_mm = [width, length, height],
    mounting_axes = makerstack_floor_points(frame / 2, spacing));

color(filament_color_to_hex(filament_color))
if (part == "assembly") {
    mission_panel();
} else if (part == "makerpanel") {
    mission_panel();
} else {
    assert(false, "Unknown part selector");
}

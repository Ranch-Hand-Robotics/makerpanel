// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// Local XY is the decorated face; +Z is outward. Both ends are beveled
// for upright and inverted printing, with <=45-degree flanks.
function greeble_styles() =
    ["cyberpunk", "spaceship", "aircraft", "steampunk", "none"];

module greeble_relief(projection) {
    hull() {
        translate([0, 0, -0.04])
            linear_extrude(0.02) children();
        translate([0, 0, projection - 0.02])
            linear_extrude(0.02)
                offset(delta = -projection) children();
    }
}

module greeble_relief_cut(projection) {
    hull() {
        translate([0, 0, -0.06])
            linear_extrude(0.02) children();
        translate([0, 0, projection])
            linear_extrude(0.02)
                offset(delta = projection) children();
    }
}

module greeble_armor_2d(w, h) {
    c = min(1, h / 21, w / 42);
    polygon([[-w / 2 + 4 * c, -h / 2], [w / 2 - 7 * c, -h / 2],
        [w / 2, -h / 2 + 7 * c], [w / 2, h / 2 - 3 * c],
        [w / 2 - 3 * c, h / 2], [-w / 2 + 7 * c, h / 2],
        [-w / 2 + 7 * c, h / 2 - 3 * c], [-w / 2, h / 2 - 3 * c],
        [-w / 2, -h / 2 + 4 * c]]);
}

module greeble_cyberpunk(w, h, projection) {
    plate_inset = min(4, h / 4);
    union() {
        difference() {
            greeble_relief(0.6) greeble_armor_2d(w, h);
            greeble_relief_cut(0.6)
                offset(delta = -plate_inset + 0.4) greeble_armor_2d(w, h);
        }
        difference() {
            greeble_relief(projection)
                offset(delta = -plate_inset) greeble_armor_2d(w, h);
            // Cosmetic louvers expose the wall, not the equipment bay.
            for (x = [w / 2 - 30, w / 2 - 24, w / 2 - 18])
                translate([x, 0])
                    greeble_relief_cut(projection)
                        rotate(-25) square([2, h], center = true);
        }
        translate([-w / 2 + 3, -h / 2 - 1.8, 0])
            greeble_relief(0.6)
                union() {
                    square([w * 0.55, 1.6]);
                    translate([w * 0.55 - 1.6, 0]) square([3.2, 3.2]);
                }
    }
}

module greeble_honeycomb(w, h, projection) {
    pitch = min(21, h / 3);
    dx = pitch * sqrt(3) / 2;
    radius = (pitch - 1.8) / sqrt(3);
    nx = floor((w / 2 - radius) / dx);
    ny = ceil(h / (2 * pitch));
    for (i = [-nx:nx], j = [-ny:ny])
        let(y = (j + abs(i) % 2 / 2) * pitch)
            if (abs(y) + radius * cos(30) <= h / 2)
                translate([i * dx, y])
                    greeble_relief(projection) circle(r = radius, $fn = 6);
}

module greeble_cog(teeth, unit, projection) {
    r = teeth * unit;
    difference() {
        union() {
            greeble_relief(projection) circle(r = r - unit, $fn = 64);
            for (i = [0:teeth-1])
                rotate(i * 360 / teeth)
                    translate([r - unit * 0.45, 0])
                        greeble_relief(projection)
                            square([3 * unit, 2.6 * unit], center = true);
        }
        for (a = [0:60:300])
            rotate(a)
                translate([r * 0.56, 0])
                    greeble_relief_cut(projection)
                        circle(r = r * 0.16, $fn = 24);
        greeble_relief_cut(projection) circle(r = r * 0.17, $fn = 6);
    }
}

module greeble_clockwork(w, h, projection) {
    rows = max(1, floor(h / 60));
    pairs = max(1, floor(w / 92));
    unit = min(w / (44 * pairs + 4), h / (40 * rows));
    for (j = [0:rows-1])
        translate([0, (j - (rows - 1) / 2) * h / rows]) {
            for (side = [-1, 1])
                translate([0, side * 17 * unit]) {
                    greeble_relief(0.7)
                        square([w, 2.2 * unit], center = true);
                    for (i = [0:pairs*2-1])
                        translate([(i + 0.5 - pairs) * 22 * unit, 0])
                            greeble_relief(projection)
                                square([3 * unit, 4 * unit], center = true);
                }
            for (i = [0:pairs-1])
                translate([(i - (pairs - 1) / 2) * 44 * unit, 0]) {
                    translate([-9 * unit, 0])
                        greeble_cog(13, unit, projection);
                    translate([13 * unit, 0])
                        greeble_cog(9, unit, projection);
                }
        }
}

module greeble_themed(w, h, style, projection) {
    large = w >= 96 && h >= 44;
    if (large && style == "spaceship")
        greeble_honeycomb(w, h, projection);
    else if (large && style == "steampunk")
        greeble_clockwork(w, h, projection);
    else if (style == "spaceship") {
        for (x = [-w / 3, 0, w / 3])
            translate([x, 0, 0])
                difference() {
                    greeble_relief(projection)
                        scale([w * 0.31, h])
                            polygon([[-0.5, -0.22], [-0.33, -0.5],
                                [0.5, -0.5], [0.5, 0.22],
                                [0.33, 0.5], [-0.5, 0.5]]);
                    for (y = [-h / 5, h / 5])
                        translate([0, y, 0])
                            greeble_relief_cut(projection)
                                square([w / 6, 1.4], center = true);
                }
    } else if (style == "aircraft") {
        for (side = [-1, 1])
            scale([side, 1, 1]) {
                greeble_relief(0.85)
                    scale([w, h])
                        polygon([[0.025, -0.15], [0.35, 0.06],
                            [0.48, 0.22], [0.27, 0.22], [0.025, 0.08]]);
                for (i = [0:7], y = [-h * 0.35, h * 0.35])
                    translate([w * (0.03 + 0.062 * i), y, 0])
                        greeble_relief(0.6) circle(d = 2.4, $fn = 16);
            }
    } else if (style == "steampunk") {
        r = h * 0.36;
        greeble_relief(0.6) square([w, 3.2], center = true);
        for (x = [-w / 3, 0, w / 3])
            translate([x, 0, 0])
                difference() {
                    union() {
                        greeble_relief(projection) circle(r = r);
                        for (a = [0:45:315])
                            rotate(a)
                                translate([r * 0.97, 0, 0])
                                    greeble_relief(1)
                                        square([max(2.4, r * 0.4), max(2.8, r * 0.6)],
                                            center = true);
                    }
                    greeble_relief_cut(projection) circle(r = r * 0.42);
                }
    }
}

// Face top is Y=0; patterns grow down toward -wall_height.
module greeble_face(span, wall_height, style = "cyberpunk", projection = 1.2) {
    assert(len(search([style], greeble_styles(), 0)[0]) > 0,
        "Unknown greeble style");
    w = span - 20;
    h = wall_height - 2 * min(4, wall_height / 7.5);
    translate([0, -wall_height / 2, 0])
        if (style == "cyberpunk")
            greeble_cyberpunk(w, h, projection);
        else
            greeble_themed(w, h, style, projection);
}

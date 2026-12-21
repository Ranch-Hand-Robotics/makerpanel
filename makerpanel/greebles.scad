// Local XY is the decorated face; +Z is outward. Both ends are beveled
// for upright and inverted printing, with <=45-degree flanks.
function greeble_styles() =
    ["cyberpunk", "spaceship", "aircraft", "airship", "steampunk", "none"];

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

module greeble_themed(w, h, style, projection) {
    if (style == "spaceship") {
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
    } else if (style == "airship") {
        difference() {
            greeble_relief(projection)
                hull()
                    for (x = [-w / 2 + h / 2, w / 2 - h / 2])
                        translate([x, 0]) circle(d = h);
            for (i = [-2:2])
                translate([i * w / 7, 0, 0.6])
                    greeble_relief_cut(projection - 0.6)
                        square([1.6, h + 2], center = true);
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

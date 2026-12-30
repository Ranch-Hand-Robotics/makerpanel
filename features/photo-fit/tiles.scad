// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// Photo-fit parts use the same integral, Z-sliding joints as MakerStack.
use <makerpanel/joints.scad>

function photo_joint_depth() = 4;
function photo_mount_span() = 180;
function photo_seam_screw_offset() = 12;

function photo_base_bounds(kind) =
    kind == "makerpanel"
        ? [-hp_to_mm(horizontalPitch)/2, -u_to_mm(verticalUnits)/2,
            hp_to_mm(horizontalPitch)/2, u_to_mm(verticalUnits)/2]
        : let(side = compact_top_mount() ? 0 : rear_flange_width - side_flange_overlap())
            [outer_left() - side,
                compact_top_mount()
                    ? bolt_y(-1) - rear_flange_width/2 : -foot_depth()/2 + rear_rail_trim,
                outer_right() + side,
                compact_top_mount()
                    ? bolt_y(1) + rear_flange_width/2 : foot_depth()/2 - rear_rail_trim];

function photo_grid_count(size, bed) =
    size <= bed ? 1 : ceil(size/(bed - photo_joint_depth()));
function photo_base_split(axis) =
    max([for (kind = ["makerpanel", "bottom"])
        let(b = photo_base_bounds(kind))
        photo_grid_count(b[axis + 2] - b[axis],
            axis == 0 ? print_bed_width : print_bed_depth)]) > 1;
function photo_extra_mounts(axis) =
    (axis == 0 ? bolt_x(1) - bolt_x(-1) : bolt_y(1) - bolt_y(-1)) > photo_mount_span()
        || photo_base_split(axis);
function photo_bounds(kind) =
    let(b = photo_base_bounds(kind),
        side = kind == "bottom" && compact_top_mount() && photo_extra_mounts(1)
            ? rear_flange_width - side_flange_overlap() : 0,
        end = kind == "bottom" && !compact_top_mount() && photo_extra_mounts(0)
            ? rear_flange_width - rear_tab_overlap : 0)
    [b[0] - side, b[1] - end, b[2] + side, b[3] + end];
function photo_grid(kind) = let(b = photo_bounds(kind))
    [photo_grid_count(b[2] - b[0], print_bed_width),
        photo_grid_count(b[3] - b[1], print_bed_depth)];
function photo_cell(kind, x, y) =
    let(b = photo_bounds(kind), n = photo_grid(kind),
        width = (b[2] - b[0])/n[0], height = (b[3] - b[1])/n[1])
    [b[0] + x*width, b[1] + y*height,
        b[0] + (x + 1)*width, b[1] + (y + 1)*height];

function photo_seams(axis) =
    [for (kind = ["makerpanel", "bottom"])
        let(b = photo_bounds(kind), n = photo_grid(kind)[axis])
        if (n > 1)
            for (i = [1:n - 1]) b[axis] + i*(b[axis + 2] - b[axis])/n];
function photo_mount_stations(axis) =
    let(lo = axis == 0 ? bolt_x(-1) : bolt_y(-1),
        hi = axis == 0 ? bolt_x(1) : bolt_y(1),
        seams = photo_seams(axis),
        count = ceil((hi - lo)/photo_mount_span()),
        candidates = concat(
            [for (seam = seams, side = [-1, 1]) seam + side*photo_seam_screw_offset()],
            count > 1 ? [for (i = [1:count - 1]) lo + i*(hi - lo)/count] : []),
        safe = [for (p = candidates)
            if (p > lo + rear_flange_width && p < hi - rear_flange_width
                && (len(seams) == 0
                    || min([for (seam = seams) abs(p - seam)]) >= photo_seam_screw_offset() - epsilon)) p])
    len(safe) == 0 ? [] : [for (i = [0:len(safe) - 1])
        if (i == 0 || min([for (j = [0:i - 1]) abs(safe[i] - safe[j])]) >= rear_flange_width + rear_insert_clearance)
            safe[i]];
function photo_mount_points() = concat(
    [for (side = [-1, 1], end = [-1, 1]) [bolt_x(side), bolt_y(end)]],
    [for (x = photo_mount_stations(0), end = [-1, 1])
        [x, compact_top_mount() ? bolt_y(end) : compact_tab_y(end)]],
    [for (y = photo_mount_stations(1), side = [-1, 1])
        [side < 0 ? outer_left() - rear_flange_width/2 + side_flange_overlap()
            : outer_right() + rear_flange_width/2 - side_flange_overlap(), y]]);

function photo_edge_stations(kind, axis) =
    kind == "makerpanel"
        ? axis == 0
            ? [for (s = [-1, 1]) [s*(u_to_mm(verticalUnits)/2 - RACK_RAIL_HEIGHT/2), 3.2, 6]]
            : [for (s = [-1, 1]) [s*(hp_to_mm(horizontalPitch)/2 - 1.5), 1.6, 2.4]]
        : axis == 0
            ? [for (s = [-1, 1])
                [world_y(s*(object_height()/2 - rear_support_width/2),
                    rear_ring_bottom() + bearing_depth()/2), 1.6, 2.4]]
            : [for (s = [-1, 1])
                [s*(object_width()/2 - rear_support_width/2), 1.6, 2.4]];

function photo_stations(lo, hi, kind, axis) =
    let(edges = photo_edge_stations(kind, axis),
        count = max(1, floor((hi - lo)/35)))
    concat(
        [for (s = edges)
            if (s[0] > lo + s[2]/2 + splice_clearance
                && s[0] < hi - s[2]/2 - splice_clearance) s],
        [for (i = [0:count - 1])
            let(p = lo + (i + 0.5)*(hi - lo)/count)
            if (p > lo + 6 && p < hi - 6
                && min([for (s = edges) abs(p - s[0]) - s[2]/2]) > 6)
                [p, 6, 10]]);

module photo_raw_part(kind) {
    if (kind == "makerpanel") photo_fit_panel();
    else photo_fit_retainer();
}

module photo_tile(kind, x, y) {
    n = photo_grid(kind);
    if (x >= 0 && y >= 0 && x < n[0] && y < n[1]) {
        if (n == [1, 1]) photo_raw_part(kind);
        else {
            c = photo_cell(kind, x, y);
            intersection() {
                photo_raw_part(kind);
                linear_extrude(2*cut_span(), center=true)
                    panel_dovetail_tile_2d(c, [x, y], n, photo_joint_depth(),
                        splice_clearance,
                        photo_stations(c[1], c[3], kind, 0),
                        photo_stations(c[0], c[2], kind, 1));
            }
        }
    }
}

module photo_all_tiles(kind) {
    n = photo_grid(kind);
    for (x = [0:n[0] - 1], y = [0:n[1] - 1]) photo_tile(kind, x, y);
}

function photo_uint(text, i=0, value=0) =
    i == len(text) ? (i > 0 ? value : undef) :
    ord(text[i]) < ord("0") || ord(text[i]) > ord("9") ? undef :
    photo_uint(text, i + 1, value*10 + ord(text[i]) - ord("0"));
function photo_indices(token, prefix) =
    let(matches = len(token) > len(prefix)
            && [for (i = [0:len(prefix) - 1]) token[i]]
                == [for (i = [0:len(prefix) - 1]) prefix[i]],
        separators = matches ? [for (i = [len(prefix):len(token) - 1])
            if (token[i] == "x") i] : [],
        at = len(separators) == 1 ? separators[0] : -1,
        x = at > len(prefix) ? photo_uint([for (i = [len(prefix):at - 1]) token[i]]) : undef,
        y = at >= 0 && at < len(token) - 1
            ? photo_uint([for (i = [at + 1:len(token) - 1]) token[i]]) : undef)
    !is_undef(x) && !is_undef(y) ? [x, y] : undef;

assert(print_bed_width >= 50 && print_bed_width <= 1000
    && print_bed_depth >= 50 && print_bed_depth <= 1000,
    "Print bed width and depth must be between 50 and 1000 mm.");
assert(splice_clearance >= 0 && splice_clearance <= 0.35,
    "Dovetail clearance must be between 0 and 0.35 mm per side.");

photo_front_index = photo_indices(part, "makerpanel_");
photo_back_index = photo_indices(part, "bottom_");
assert(part == "assembly" || part == "makerpanel" || part == "bottom"
    || !is_undef(photo_front_index) || !is_undef(photo_back_index),
    "Unknown photo-fit part selector.");

color(filament_color_to_hex(filament_color))
if (outline_debug_only) {
    photo_fit_object();
} else if (part == "assembly") {
    photo_all_tiles("makerpanel");
    translate([0, 0, -assembly_gap]) photo_all_tiles("bottom");
    if (show_object) %photo_fit_object();
} else if (part == "makerpanel" || part == "bottom") {
    photo_all_tiles(part);
} else if (!is_undef(photo_front_index)) {
    photo_tile("makerpanel", photo_front_index[0], photo_front_index[1]);
} else if (!is_undef(photo_back_index)) {
    photo_tile("bottom", photo_back_index[0], photo_back_index[1]);
}

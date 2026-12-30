// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// Shared Z-sliding dovetails, originally used by the MakerStack control box.
module panel_dovetail_2d(depth, neck, head) {
    polygon([[0, -neck/2], [depth, -head/2],
        [depth, head/2], [0, neck/2]]);
}

module panel_dovetail_seam_2d(at, stations, axis, depth, clearance=0) {
    for (station = stations)
        translate(axis == 0 ? [at, station[0]] : [station[0], at])
            rotate(axis == 0 ? 0 : 90)
                offset(delta=clearance)
                    panel_dovetail_2d(depth, station[1], station[2]);
}

// West/south receive sockets; east/north carry tongues.
module panel_dovetail_tile_2d(bounds, cell, grid, depth, clearance,
    x_stations, y_stations, margin=0) {
    difference() {
        union() {
            translate([bounds[0] - (cell[0] == 0 ? margin : 0),
                bounds[1] - (cell[1] == 0 ? margin : 0)])
                square([bounds[2] - bounds[0]
                        + (cell[0] == 0 ? margin : 0)
                        + (cell[0] == grid[0] - 1 ? margin : 0),
                    bounds[3] - bounds[1]
                        + (cell[1] == 0 ? margin : 0)
                        + (cell[1] == grid[1] - 1 ? margin : 0)]);
            if (cell[0] < grid[0] - 1)
                panel_dovetail_seam_2d(bounds[2], x_stations, 0, depth);
            if (cell[1] < grid[1] - 1)
                panel_dovetail_seam_2d(bounds[3], y_stations, 1, depth);
        }
        if (cell[0] > 0)
            panel_dovetail_seam_2d(bounds[0], x_stations, 0, depth, clearance);
        if (cell[1] > 0)
            panel_dovetail_seam_2d(bounds[1], y_stations, 1, depth, clearance);
    }
}

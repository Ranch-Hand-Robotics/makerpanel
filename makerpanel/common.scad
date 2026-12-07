// =============================================================================
// MakerPanel System OpenSCAD Models
// Copyright (c) 2025 Ranch Hand Robotics, LLC. All rights reserved.
// Licensed under MIT License: https://opensource.org/licenses/MIT
// Modular maker panel system with T-slot rail mounting support
// All dimensions in millimeters
// =============================================================================

// ============================================
// Constants
// ============================================

// Panel Units
INCH = 25.4;         // Millimeters per inch
HP = 5.08;           // Horizontal Pitch = 5.08mm (0.200")
U = 44.45;           // Vertical Unit outer span = 44.45mm (1.75")

// T-Slot Specifications
// Standard T-slot twist nuts (M5/M6 compatible, drop-in style)
T_SLOT_HEIGHT = 6.9;           // T-slot nut width (M5/M6)
T_SLOT_WIDTH = 5.75 * HP;      // 5.75 HP (29.06mm) avoids even 4-HP grid alignment
T_SLOT_CORNER_RADIUS = 1.0;

// Rack Specifications
RACK_SUPPORT_WIDTH = 3; 
RACK_HOLE_DIAMETER = 3.5;   // M3 mounting holes
RACK_RAIL_HEIGHT = 11; 
RACK_RAIL_THICKNESS = 3;    // Rail material thickness
RACK_MOUNT_SLOT_LEN = 8;
CENTER_CUTOUT_SIDE_MARGIN = 2.5;
CENTER_CUTOUT_SLOT_MARGIN = 2;

// Rack Widths
RACK_19_WIDTH = 19 * INCH;  // 19 inches = 482.6 mm
RACK_10_WIDTH = 10 * INCH;  // 10 inches = 254 mm

// Panel Specifications
PANEL_THICKNESS = 3;        // Aluminum panel thickness
PANEL_DEPTH_MAX = 60;       // Maximum panel depth from front
MOUNT_HOLE_DIAMETER = 3.5;  // M3 mounting hole (for T-nuts)


// ============================================
// Utility Functions
// ============================================

// Convert HP to millimeters
function hp_to_mm(hp) = hp * HP;

// Convert U to millimeters
function u_to_mm(u) = u * U;

// Convert U to clear opening between adjacent T-slots.
// For 1U this is: U - (2 * T_SLOT_HEIGHT).
function u_clear_to_mm(u) = u * U - 2 * T_SLOT_HEIGHT;

FILAMENT_COLORS = [
    ["Lilac Purple", "#AE96D4"],
    ["Dark Green", "#68724D"],
    ["Ivory White", "#FFFFFF"],
    ["Marine Blue", "#0078BF"],
    ["Charcoal", "#000000"],
    ["Desert Tan", "#E8DBB7"],
    ["Dark Red", "#BB3D43"],
    ["Ash Gray", "#9B9EA0"],
    ["Latte Brown", "#D3B7A7"],
    ["Dark Chocolate", "#4D3324"]
];

function filament_color_to_hex(color_name) =
    let(matches = [for (entry = FILAMENT_COLORS) if (entry[0] == color_name) entry[1]])
    assert(len(matches) == 1, str("Unknown filament color: ", color_name))
    matches[0];

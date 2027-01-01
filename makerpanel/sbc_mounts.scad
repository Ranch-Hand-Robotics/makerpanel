// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// SBC through-hole templates shared by control-box floors and mount panels.
// Board dimensions come from MakerStack; verify the exact board revision.
use <makerstack.scad>

function sbc_mount_specs(key) =
    let(specs = makerstack_sbc_selected(key))
    assert(key == "none" || len(specs) > 0, str("Unknown SBC pattern: ", key))
    specs;

// Match the cyberdeck template's common mounting edge, not its bay rotation.
function sbc_mount_offset_x(spec) =
    spec[0] == "pi" ?
        max([for (board = makerstack_sbc_specs())
            for (p = makerstack_sbc_mount_2d(board)) p[0]])
        - max([for (p = makerstack_sbc_mount_2d(spec)) p[0]]) : 0;

function sbc_mount_points(spec) =
    [for (p = makerstack_sbc_mount_2d(spec))
        p + [sbc_mount_offset_x(spec), 0]];

module sbc_mount_holes_2d(key, clearance = 0.3) {
    assert(clearance >= 0 && clearance <= 1,
        "SBC screw-hole clearance must be from 0 to 1 mm");
    for (spec = sbc_mount_specs(key))
        for (p = sbc_mount_points(spec))
            translate(p) circle(d = spec[5] + clearance, $fn = 32);
}

// Reject the whole pattern rather than silently dropping unsupported holes.
// Size is the unobstructed board bay, not the host's outside dimensions.
module sbc_mount_check(key, size, clearance = 0.3, margin = 2) {
    assert(clearance >= 0 && clearance <= 1,
        "SBC screw-hole clearance must be from 0 to 1 mm");
    for (spec = sbc_mount_specs(key)) {
        assert(spec[2] / 2 + abs(sbc_mount_offset_x(spec)) + margin <= size[0] / 2
            && spec[3] / 2 + margin <= size[1] / 2,
            str(spec[1], " does not fit the SBC bay; increase width/length or HP/U"));
        for (p = sbc_mount_points(spec))
            assert(abs(p[0]) + (spec[5] + clearance) / 2 + margin <= size[0] / 2
                && abs(p[1]) + (spec[5] + clearance) / 2 + margin <= size[1] / 2,
                str(spec[1], " mounting holes need more solid border"));
    }
}

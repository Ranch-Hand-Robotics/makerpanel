// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// Source-derived analytic checks; rendered geometry is validated separately.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
    .replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '');
const source = read('../examples/streamdeck_panel/streamdeck_panel.scad');
const common = read('../makerpanel/common.scad');
const panel = read('../makerpanel/panel.scad');
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

function dimensions(kind, tilt, units = 2.5, topMount = false) {
    const context = vm.createContext({
        sin: x => Math.sin(x * Math.PI / 180),
        cos: x => Math.cos(x * Math.PI / 180),
        tan: x => Math.tan(x * Math.PI / 180),
        abs: Math.abs, ceil: Math.ceil, max: Math.max, min: Math.min,
    });
    // These dimension functions use the same expression syntax as JavaScript.
    for (const text of [common, panel, source]) {
        // Top-level defaults are unindented; skip module-local assignments.
        for (const [, name, expression] of text.matchAll(
            /^(\w+)\s*=\s*([^;]+);/gm)) {
            context[name] = vm.runInContext(expression, context);
        }
        for (const [, name, args, expression] of text.matchAll(
            /function\s+(\w+)\(([^)]*)\)\s*=\s*([^;]+);/g)) {
            // The color lookup uses SCAD-only list comprehensions, not dimensional math.
            if (name === 'filament_color_to_hex') continue;
            vm.runInContext(
                `function ${name}(${args}) { return ${expression}; }`,
                context);
        }
    }
    context.module_type = kind;
    context.tilt_angle = tilt;
    context.verticalUnits = units;
    context.top_mount_only = topMount;
    return context;
}

test('tilted sleeve footprint is centered between the rail strips', () => {
    for (const kind of ['6_key', '15_key', '32_key']) {
        for (const tilt of [0, 5, 15, 25]) {
            for (const units of [2, 2.5, 3, 4, 8]) {
                const d = dimensions(kind, tilt, units);
                // Independently intersect the rotated sleeve sides with Z=0.
                const center = d.streamdeck_seat_y()
                    + d.streamdeck_seat_z() * d.tan(tilt);
                const halfDepth = d.streamdeck_outer_height()
                    / (2 * d.cos(tilt));
                const wellHalf = d.u_to_mm(d.effective_vertical_units()) / 2
                    - d.RACK_RAIL_HEIGHT;
                near(center, 0);
                near(d.streamdeck_foot_y(), center);
                near(wellHalf - (center + halfDepth),
                    center - halfDepth + wellHalf);
                assert.ok(wellHalf >= halfDepth);
            }
        }
    }
});

test('15-key module keeps equal margins at 2.5U and 15 degrees', () => {
    const d = dimensions('15_key', 15);
    near(d.effective_vertical_units(), 2.5);
    assert.ok(d.streamdeck_seat_y() < -2.7);
    assert.ok(d.streamdeck_seat_y() > -2.72);
    const margin = d.u_to_mm(2.5) / 2 - d.RACK_RAIL_HEIGHT
        - d.streamdeck_foot_depth() / 2;
    assert.ok(margin > 4 && margin < 4.1);
});

test('device, retainer flanges, and bolt pattern share corrected placement',
    () => {
        assert.match(source, new RegExp(
            'module streamdeck_placement\\(\\)\\s*\\{\\s*'
            + 'translate\\(\\[0, streamdeck_seat_y\\(\\), '
            + 'streamdeck_seat_z\\(\\)\\]\\)'));
        assert.match(source,
            /streamdeck_foot_y\(\) \+ end\*streamdeck_bolt_y_offset\(\)/);
        assert.match(source,
            /side\*streamdeck_bolt_x\(\), streamdeck_foot_y\(\)/);
        assert.match(source,
            /translate\(\[0, streamdeck_foot_y\(\), -rear_flange_depth\/2\]\)/);
    });

test('rear-only trim increases rail clearance without moving bolts', () => {
    const d = dimensions('15_key', 15);
    near(d.rear_rail_trim, 2);
    near(d.streamdeck_rear_depth(), d.streamdeck_foot_depth() - 4);
    const margin = d.u_to_mm(2.5) / 2 - d.RACK_RAIL_HEIGHT
        - d.streamdeck_rear_depth() / 2;
    assert.ok(margin > 6 && margin < 6.1);
    const boltEdge = d.streamdeck_rear_depth() / 2
        - d.streamdeck_bolt_y_offset() - d.rear_bolt_diameter / 2;
    near(boltEdge, 8.4);
    // Clipping is part of the exported retainer, not the host panel.
    assert.match(source,
        /module streamdeck_rear\([^)]*\)\s*\{\s*difference\(\)/);
    assert.match(source, /else intersection\(\)\s*\{\s*streamdeck_rear_solid\(\);/);
    assert.match(source,
        /cube\(\[2\*streamdeck_cut_span\(\), streamdeck_rear_depth\(\),/);
});

test('top-only mounts keep the device, tabs, and complete clip bearings above Z=0', () => {
    for (const kind of ['6_key', '15_key', '32_key']) {
        for (const tilt of [0, 5, 15, 25]) {
            const d = dimensions(kind, tilt, 2.5, true);
            near(d.streamdeck_foot_y(), 0);
            near(d.streamdeck_world_z(-d.streamdeck_outer_height() / 2, 0),
                d.streamdeck_panel_depth());
            const low = [
                d.streamdeck_world_z(-d.module_height() / 2,
                    -d.module_depth() - d.rear_seat_clearance),
                d.streamdeck_world_z(-d.module_height() / 2,
                    d.streamdeck_rear_seat_z() - d.rear_plate_depth),
            ];
            if (kind === '15_key') {
                low.push(d.streamdeck_world_z(-d.module_height() / 2
                    + d.rear_tab_end_inset - d.rear_tab_length / 2
                    - d.rear_tab_side_clearance,
                -d.module_depth() - d.rear_tab_drop - d.rear_tab_clearance));
                assert.ok(d.capture_tab_length + d.rear_insert_clearance
                    < d.rear_tab_end_inset - d.rear_tab_length / 2
                    - d.rear_tab_side_clearance);
            }
            assert.ok(Math.min(...low) >= -1e-9, `${kind}, ${tilt}: ${low}`);
            assert.ok(d.streamdeck_panel_depth() - d.streamdeck_minimum_panel_depth()
                < 0.1 + 1e-9);
            assert.ok(d.streamdeck_panel_depth() <= d.top_mount_max_depth);
            near(d.streamdeck_flange_top_z() - d.streamdeck_flange_depth(), 0);
        }
    }
});

test('recessed clip pads and blind pilots fit the base outside the loading bore', () => {
    for (const kind of ['6_key', '15_key', '32_key']) {
        for (const tilt of [0, 15, 25]) {
            const d = dimensions(kind, tilt, 2, true);
            const railInner = d.u_to_mm(d.effective_vertical_units()) / 2
                - d.RACK_RAIL_HEIGHT;
            const halfWidth = d.hp_to_mm(d.effective_horizontal_pitch()) / 2;
            assert.ok(d.streamdeck_bolt_x() - d.rear_flange_width / 2
                > d.streamdeck_bore_width() / 2);
            assert.ok(d.streamdeck_bolt_x() + d.rear_flange_width / 2
                + d.rear_insert_clearance + d.panel_depth <= halfWidth);
            for (const end of [-1, 1]) {
                assert.ok(Math.abs(d.streamdeck_clip_bolt_y(end))
                    + d.rear_flange_width / 2 + d.rear_insert_clearance <= railInner);
            }
            const start = d.streamdeck_clip_screw_start_z();
            const stop = start + d.clip_screw_depth;
            assert.ok(start > d.streamdeck_flange_top_z());
            assert.ok(stop + d.clip_mount_skin <= d.streamdeck_panel_depth());
            assert.ok(d.clip_head_depth + 6 > start);
            assert.ok(d.clip_head_depth + 6 < stop);
        }
    }
    assert.match(source, /streamdeck_rear_bolt_holes\(in_shell=true\);/);
    assert.match(source, /if \(top_mount_only && in_shell\)[\s\S]*?cylinder\(d=clip_screw_diameter, h=clip_screw_depth \+ epsilon/);
    assert.match(source, /if \(top_mount_only\)[\s\S]*?streamdeck_capture_clip_solid\(side, end, rear_insert_clearance\);/);
    assert.match(source, /if \(!top_mount_only\)\s*cube\(\[module_width\(\) - 2\*rear_support_width/);
});

test('bottom exports separate compact clips without moving installed geometry', () => {
    for (const kind of ['6_key', '15_key', '32_key']) {
        for (const tilt of [0, 15, 25]) {
            const d = dimensions(kind, tilt, 2.5, true);
            const pitchX = d.streamdeck_clip_print_pitch_x();
            const pitchY = d.streamdeck_clip_print_pitch_y();
            near(pitchX / 2 - d.streamdeck_clip_print_half_width(), 1.5);
            assert.ok(pitchX < d.module_width() / 2);
            for (const end of [-1, 1]) {
                const dy = end * pitchY / 2 - d.streamdeck_clip_bolt_y(end);
                for (const y of [-1, 1]) {
                    for (const z of [-1, 1]) {
                        const bearingY = d.streamdeck_world_y(d.streamdeck_capture_y(end)
                            + y * d.capture_tab_length / 2,
                        d.streamdeck_rear_seat_z() - d.rear_plate_depth / 2
                            + z * d.rear_plate_depth / 2);
                        assert.ok(end * (bearingY + dy) >= 1.5 - 1e-9);
                    }
                }
            }
        }
    }
    assert.match(source, /module streamdeck_rear_print_layout\(\)[\s\S]*?streamdeck_rear\(selected_side=side, selected_end=end\);[\s\S]*?else \{\s*streamdeck_rear\(\);/);
    assert.match(source, /else if \(part == "bottom"\) \{\s*streamdeck_rear_print_layout\(\);/);
    assert.match(source, /module streamdeck_assembly\(\)[\s\S]*?color\(filament_color_to_hex\(filament_color\)\) streamdeck_rear\(\);/);
});

test('thin base uses local bosses that surround the clip pockets and avoid rail strips', () => {
    assert.match(source, /module streamdeck_panel_solid\(\)[\s\S]*?thickness=panel_depth,\s*chamfer_start=1\.2/);
    assert.match(source, /module streamdeck_clip_mount_bosses\(\) \{\s*if \(top_mount_only\)/);
    assert.match(source, /module streamdeck_clip_mount_bosses\(\)[\s\S]*?streamdeck_clip_boss_solid\(\);/);
    assert.match(source, /module streamdeck_solids\(\)[\s\S]*?streamdeck_clip_mount_bosses\(\);/);
    for (const kind of ['6_key', '15_key', '32_key']) {
        for (const tilt of [0, 5, 15, 25]) {
            const d = dimensions(kind, tilt, 2, true);
            assert.ok(d.panel_depth < d.streamdeck_panel_depth() / 3);
            const bossHalf = d.streamdeck_clip_boss_width() / 2;
            const pocketHalf = d.rear_flange_width / 2 + d.rear_insert_clearance;
            near(bossHalf - pocketHalf, d.panel_depth);
            // The boss overlaps the sleeve, not just the thin base.
            assert.ok(d.streamdeck_bolt_x() - bossHalf
                < d.streamdeck_outer_width() / 2);
            assert.ok(d.streamdeck_bolt_x() + bossHalf
                <= d.hp_to_mm(d.effective_horizontal_pitch()) / 2 + 1e-9);
            const railInner = d.u_to_mm(d.effective_vertical_units()) / 2
                - d.RACK_RAIL_HEIGHT;
            for (const end of [-1, 1]) {
                assert.ok(Math.abs(d.streamdeck_clip_bolt_y(end)) + bossHalf
                    <= railInner + 1e-9);
            }
            assert.ok(d.streamdeck_panel_depth()
                >= d.streamdeck_clip_screw_start_z() + d.clip_screw_depth
                    + d.clip_mount_skin);
        }
    }
});

test('rounded pads, pockets, and bosses keep concentric corners and fit clearance', () => {
    const d = dimensions('32_key', 15, 2.5, true);
    const padHalf = d.rear_flange_width / 2;
    const pocketHalf = padHalf + d.rear_insert_clearance;
    const pocketRadius = d.clip_corner_radius + d.rear_insert_clearance;
    const bossHalf = d.streamdeck_clip_boss_width() / 2;
    assert.ok(d.clip_corner_radius > 0 && d.clip_corner_radius < padHalf);
    near(padHalf - d.clip_corner_radius, pocketHalf - pocketRadius);
    near(pocketHalf - pocketRadius, bossHalf - d.streamdeck_clip_boss_radius());
    near(d.streamdeck_clip_boss_radius() - pocketRadius, d.panel_depth);
    // The circular head recess fits inside even the narrowest rounded-pad span.
    assert.ok(d.clip_head_diameter / 2 < padHalf);
    assert.match(source, /module streamdeck_rounded_block\(size, radius\) \{\s*panel_rounded_block\(size, radius\);/);
    assert.match(panel, /module panel_rounded_block\(size, radius\)[\s\S]*?linear_extrude\(height=size\[2\], center=true\)[\s\S]*?rounded_square\(\[size\[0\], size\[1\]\], r=radius/);
    assert.match(source, /streamdeck_flange_depth\(\) \+ 2\*clearance\],\s*clip_corner_radius \+ clearance/);
});

test('boss top fillets preserve the pocket, flat pilot roof, and original envelope', () => {
    for (const kind of ['6_key', '15_key', '32_key']) {
        for (const tilt of [0, 15, 25]) {
            const d = dimensions(kind, tilt, 2.5, true);
            const roll = d.clip_boss_top_radius;
            const width = d.streamdeck_clip_boss_width();
            const depth = d.streamdeck_panel_depth();
            assert.ok(roll > 0 && roll < d.streamdeck_clip_boss_radius());
            assert.ok(depth - 2 * roll > 0);
            near(d.streamdeck_boss_top_inset(0), 0);
            near(d.streamdeck_boss_top_inset(90), roll);
            near(d.streamdeck_boss_top_z(0), depth / 2 - roll);
            near(d.streamdeck_boss_top_z(90), depth / 2);
            for (let angle = 0; angle <= 90; angle += 90 / 8) {
                const x = roll - d.streamdeck_boss_top_inset(angle);
                const z = d.streamdeck_boss_top_z(angle) - (depth / 2 - roll);
                near(x * x + z * z, roll * roll);
            }
            assert.ok(depth - roll > d.streamdeck_flange_top_z()
                + d.rear_insert_clearance);
            assert.ok(width / 2 - roll > d.clip_screw_diameter / 2
                + d.clip_mount_skin);
            assert.ok(depth - d.streamdeck_clip_screw_start_z()
                - d.clip_screw_depth >= d.clip_mount_skin - 1e-9);
        }
    }
    assert.match(source, /module streamdeck_clip_boss_solid\(\) \{\s*panel_rounded_top_block\(/);
    assert.match(panel, /translate\(\[0, 0, -roll\/2\]\)[\s\S]*?size\[2\] - roll/);
    assert.match(panel, /for \(step = \[0:7\]\)\s*hull\(\)[\s\S]*?panel_round_top_z\(size\[2\], roll, angle\) - epsilon\/2[\s\S]*?size\[0\] - 2\*inset/);
});

test('numeric 32-key cutout reproduces the DXF opening and holes with centered bounds', () => {
    const lines = readFileSync(new URL(
        '../examples/streamdeck_panel/32_cutout.dxf', import.meta.url), 'utf8')
        .trim().split(/\r?\n/);
    const entities = [];
    let entity;
    for (let i = 0; i < lines.length; i += 2) {
        const code = Number(lines[i]);
        const value = lines[i + 1].trim();
        if (code === 0) {
            entity = ['LINE', 'ARC', 'CIRCLE'].includes(value) ? { type: value } : null;
            if (entity) entities.push(entity);
        } else if (entity) {
            entity[code] = Number(value);
        }
    }
    const arcs = entities.filter(e => e.type === 'ARC');
    const holes = entities.filter(e => e.type === 'CIRCLE');
    assert.equal(arcs.length, 4);
    assert.equal(holes.length, 4);
    const d = dimensions('32_key', 15);
    const min = (items, field) => Math.min(...items.map(e => e[field]));
    const max = (items, field) => Math.max(...items.map(e => e[field]));
    const radius = arcs[0][40];
    for (const arc of arcs) near(arc[40], d.cutout_32_corner_radius);
    const left = min(arcs, 10) - radius;
    const right = max(arcs, 10) + radius;
    const bottom = min(arcs, 20) - radius;
    const top = max(arcs, 20) + radius;
    near(right - left, d.cutout_32_width);
    near(top - bottom, d.cutout_32_height);
    near(max(holes, 10) - min(holes, 10), d.cutout_32_hole_pitch_x);
    near(max(holes, 20) - min(holes, 20), d.cutout_32_hole_pitch_y);
    const centerX = (left + right) / 2;
    const centerY = (min(holes, 20) + max(holes, 20)) / 2;
    near((top + bottom) / 2 - centerY, d.cutout_32_opening_offset_y);
    near((min(holes, 10) + max(holes, 10)) / 2 - centerX,
        d.cutout_32_hole_offset_x);
    for (const hole of holes) {
        near(2 * hole[40], d.cutout_32_hole_diameter);
        assert.ok(Math.abs(hole[10] - centerX) + hole[40] < d.cutout_32_width / 2);
    }
    near(d.cutout_32_hole_pitch_y + d.cutout_32_hole_diameter, 93);
    assert.doesNotMatch(source, /\bimport\s*\(/);
    assert.match(source, /rounded_square\(\[cutout_32_width, cutout_32_height\],\s*r=cutout_32_corner_radius/);
    assert.match(source, /cutout_32_hole_offset_x \+ side\*cutout_32_hole_pitch_x\/2,\s*end\*cutout_32_hole_pitch_y\/2/);
    near(d.module_width(), 170);
    near(d.module_height(), 103);
});

test('trim retains bearing overlap through the rear plate thickness', () => {
    for (const kind of ['6_key', '15_key', '32_key']) {
        for (let tilt = 0; tilt <= 25; tilt++) {
            const d = dimensions(kind, tilt);
            const half = d.streamdeck_rear_depth() / 2;
            const openingHalf = d.module_height() / 2 - d.rear_support_width;
            for (const z of [d.streamdeck_rear_seat_z(),
                d.streamdeck_rear_seat_z() - d.rear_plate_depth]) {
                // Express world-Y clipping planes in local device coordinates.
                const localMin = (-half - d.streamdeck_seat_y()
                    + z * d.sin(tilt)) / d.cos(tilt);
                const localMax = (half - d.streamdeck_seat_y()
                    + z * d.sin(tilt)) / d.cos(tilt);
                const overlap = Math.min(d.module_height() / 2,
                    -localMin, localMax) - openingHalf;
                assert.ok(overlap >= 4,
                    `${kind} at ${tilt} degrees: ${overlap} mm bearing`);
            }
        }
    }
});
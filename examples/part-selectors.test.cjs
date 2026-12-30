// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// Source contracts only: no OpenSCAD executable or generated SCAD required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

// [path, default, other Customizer options, base module, assembly module]
// A null assembly module means the assembly dispatch calls the base directly.
const samples = [
    ['mission_panel/MissionPanel.scad', 'assembly', ['assembly'],
        'mission_panel', null],
    ['makerstack_control_box/MakerStackControlBox.scad', 'assembly',
        ['assembly', 'exploded', 'tier', 'base_MxN', 'tier_MxN', 'joint'],
        'box_print_piece', 'box_assembly', 'box_print_piece("base");'],
    ['grid_plate/GridPlate.scad', 'makerpanel', ['panel_2d'],
        'grid_plate', null],
    ['Antenna/antenna.scad', 'assembly', ['assembly', 'panel_2d'],
        'antenna_maker_panel', null],
    ['iris_keyboard/IrisMakerPanel.scad', 'assembly',
        ['assembly', 'iris_keyboard_laser'],
        'iris_keyboard', 'iris_keyboard_assembly'],
    ['joystick/design/joystick.scad', 'assembly', ['assembly', 'panel_2d'],
        'joystick_panel', null],
    ['lilygo_screen_4_7_s3/lilygo_screen.scad', 'assembly',
        ['assembly', 'lilygo_screen', 'lilygo_pcb'], 'lilygo_makerpanel', null],
    ['lilygo_t-encoder-pro/design/lilygo_t-encoder-pro.scad',
        'makerpanel', [], 'lilygo_panel', null],
    ['articulated_monitor_panel/monitor.scad', 'assembly',
        ['assembly', 'vesa_panel', 'brace', 'brace_2d'],
        'maker_panel', 'assembly'],
    ['fixed_monitor_panel/fixed_monitor_panel.scad', 'assembly',
        ['assembly', 'bottom'], 'fixed_monitor_panel', 'fixed_monitor_assembly'],
    ['generic_keyboard_panel/generic_keyboard_panel.scad', 'assembly',
        ['assembly', 'bottom'], 'generic_keyboard_panel', 'generic_keyboard_assembly'],
    ['mouse_panel/MousePadPanel.scad', 'makerpanel',
        ['mousepad_panel_laser', 'assembly'],
        'mousepad_panel', 'mousepad_assembly'],
    ['mount_panel/mount_panel.scad', 'makerpanel', ['panel_2d'],
        'mount_panel', null],
    ['power_panel/PowerPanel.scad', 'assembly', ['panel_2d', 'outer', 'inner', 'assembly'],
        'power_panel', 'power_panel_assembly'],
    ['prime79_panel/prime97_panel.scad', 'assembly',
        ['assembly', 'prime79_keyboard_laser'],
        'prime79_keyboard', 'prime79_keyboard_assembly'],
    ['rail_panel/RailPanel.scad', 'makerpanel', ['rail_panel_2d'],
        'rail_panel', null],
    ['streamdeck_panel/streamdeck_panel.scad', 'assembly',
        ['assembly', 'bottom'], 'streamdeck_panel', 'streamdeck_assembly'],
    ['stud_compatible_panel/StudCompatiblePanel.scad', 'makerpanel', ['panel_2d'],
        'stud_compatible_panel', null],
    ['switch_panel/switch_panel.scad', 'assembly', ['assembly', 'panel_2d'],
        'switch_panel', null],
    ['trackball_panel/trackball_panel.scad', 'makerpanel',
        ['panel_2d', 'assembly', 'footprint'],
        'trackball_panel', 'trackball_assembly'],
    ['vent_panel/VentPanel.scad', 'makerpanel', ['panel_2d'],
        'vent_panel', null],
];

function read(file) {
    return fs.readFileSync(path.join(__dirname, file), 'utf8');
}

function uncomment(source) {
    return source.replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
        token => token.startsWith('/') ? ' ' : token);
}

function block(source, marker) {
    const match = marker.exec(source);
    assert.ok(match, `Missing block: ${marker}`);
    const start = source.indexOf('{', match.index);
    let depth = 1;
    for (let i = start + 1; i < source.length; i++) {
        if (source[i] === '{') depth++;
        if (source[i] === '}' && --depth === 0) {
            return source.slice(start + 1, i).trim();
        }
    }
    assert.fail(`Unclosed block: ${marker}`);
}

function branch(source, selector) {
    return block(source,
        new RegExp(`if\\s*\\(part == "${selector}"\\)\\s*\\{`));
}

function scadFiles(dir = __dirname, prefix = '') {
    // Never traverse vendored code, firmware dependencies, or Git internals.
    const ignored = new Set(['IsoGridScad', 'MCAD', 'software', '.git', 'node_modules']);
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        if (ignored.has(entry.name)) return [];
        const relative = prefix + entry.name;
        if (entry.isDirectory()) {
            return scadFiles(path.join(dir, entry.name), relative + '/');
        }
        return entry.isFile() && entry.name.endsWith('.scad') ? [relative] : [];
    });
}

test('every non-vendored SCAD entry point is classified', () => {
    assert.deepEqual(scadFiles().sort(),
        samples.map(([file]) => file).sort());
});

for (const [file, initial, others, base, assembly, baseCall] of samples) {
    test(`${file}: canonical base and retained outputs`, () => {
        const raw = read(file);
        const source = uncomment(raw);
        const declarations = [...raw.matchAll(
            /^part\s*=\s*"([^"]+)";\s*\/\/\s*\[([^\]]+)\]/gm)];
        assert.equal(declarations.length, 1);
        const [, actualDefault, optionText] = declarations[0];
        assert.equal(actualDefault, initial);
        assert.deepEqual(optionText.split(',').map(s => s.trim()).sort(),
            ['makerpanel', ...others].sort());
        assert.doesNotMatch(source, /\bparts\s*(?:=|==)/);
        assert.doesNotMatch(source, /\b(?:module|function)\s+makerpanel\s*\(/);
        assert.equal(branch(source, 'makerpanel').replace(
            /^color\(filament_color_to_hex\(filament_color\)\)\s*/, ''),
        baseCall || `${base}();`);
        for (const selector of others) {
            assert.ok(branch(source, selector).length > 0);
        }

        if (others.includes('assembly')) {
            const dispatch = branch(source, 'assembly');
            assert.equal(dispatch, `${assembly || base}();`);
            if (assembly) {
                const body = block(source,
                    new RegExp(`module ${assembly}\\([^)]*\\)\\s*\\{`));
                // Color and children do not change placement. The primary
                // base must precede any companion transforms or geometry.
                if (file.startsWith('makerstack_control_box/')) {
                    assert.match(body, /^\s*box_all_tiles\("base"\);/);
                    return;
                }
                const prefix = assembly === 'iris_keyboard_assembly'
                    ? 'panel_width_mm = hp_to_mm(horizontalPitch);' : '';
                const normalized = body.replace(/\s+/g, ' ');
                const baseStart = normalized.slice(prefix.length).trim();
                assert.match(baseStart, new RegExp(
                    `^(?:color\\((?:"[^"\\n]+"|filament_color_to_hex\\(filament_color\\))\\) )?${base}\\(\\)`));
            }
        }
    });
}

test('each example exposes its own filament dropdown and uses the shared color mapping', async () => {
    const { filamentPalette } = await import('../scripts/customizer-assets.mjs');
    const palette = filamentPalette(read('../makerpanel/common.scad'));
    for (const [file] of samples) {
        const raw = read(file);
        const parameter = /^filament_color\s*=\s*"([^"]+)";\s*\/\/\s*\[([^\]]+)\]/m.exec(raw);
        assert.ok(parameter, `${file}: missing filament dropdown`);
        assert.ok(Object.hasOwn(palette, parameter[1]), `${file}: unknown default color`);
        assert.deepEqual(parameter[2].split(',').map(value => value.trim()), Object.keys(palette), file);
        const source = uncomment(raw);
        const color = /color\(filament_color_to_hex\(filament_color\)\)/;
        if (['generic_keyboard_panel/', 'fixed_monitor_panel/',
            'articulated_monitor_panel/'].some(prefix => file.startsWith(prefix))) {
            assert.doesNotMatch(source,
                /color\(filament_color_to_hex\(filament_color\)\)\s*if \(part == "assembly"/,
                `${file}: a global color would override hardware and screen colors`);
            for (const selector of ['makerpanel', ...samples.find(sample => sample[0] === file)[2]]
                .filter(selector => selector !== 'assembly')) {
                assert.match(branch(source, selector), color,
                    `${file}: ${selector} needs the selected filament color`);
            }
        } else {
            assert.match(source, /color\(filament_color_to_hex\(filament_color\)\)\s*if \(part ==/,
                `${file}: selected color must wrap the part dispatch`);
        }
    }
});

test('Iris companion remains mirrored and adjacent to the primary origin', () => {
    const source = uncomment(read('iris_keyboard/IrisMakerPanel.scad'));
    const body = block(source, /module iris_keyboard_assembly\(\)\s*\{/);
    assert.equal(body.replace(/\s+/g, ' '),
        'panel_width_mm = hp_to_mm(horizontalPitch); iris_keyboard(); '
        + 'translate([panel_width_mm, 0, 0]) mirror([1, 0, 0]) iris_keyboard();');
});

test('trackball base has no assembly-only offset or rotation', () => {
    const source = uncomment(read('trackball_panel/trackball_panel.scad'));
    const body = block(source, /module trackball_assembly\(\)\s*\{/);
    assert.equal(body.replace(/\s+/g, ' '),
        'trackball_panel(); '
        + '%translate([0, trackballOffsetY, -footprint_preview_thickness]) '
        + 'linear_extrude(height = footprint_preview_thickness) '
        + 'trackball_footprint_2d();');
});

test('trackball opening and module bolts move together within a fixed panel',
    () => {
        const source = uncomment(read('trackball_panel/trackball_panel.scad'));
        const scalar = name => Number(source.match(
            new RegExp(`\\b${name}\\s*=\\s*(-?[\\d.]+);`))[1]);
        assert.equal(scalar('openingWidth'), 54);
        assert.equal(scalar('openingInset'), 3);
        assert.equal(scalar('trackballOffsetY'), 20);
        assert.match(source, new RegExp(
            'opening_size\\s*=\\s*\\[openingWidth,\\s*'
            + 'trackball_hole_pitch\\.y\\s*-\\s*2\\s*\\*\\s*openingInset\\]'));
        const pitch = source.match(
            /trackball_hole_pitch\s*=\s*\[([\d.]+),\s*([\d.]+)\]/);
        const rowPitch = Number(pitch[2]);
        const height = rowPitch - 2 * scalar('openingInset');
        const offset = scalar('trackballOffsetY');
        const close = (actual, expected) =>
            assert.ok(Math.abs(actual - expected) < 1e-9);
        close(height, 80.8);
        close(offset - height / 2, -20.4);
        close(offset + height / 2, 60.4);
        for (const sign of [-1, 1]) {
            const rowY = offset + sign * rowPitch / 2;
            const edgeY = offset + sign * height / 2;
            close(Math.abs(rowY - edgeY), 3);
            close(Math.abs(rowY - edgeY)
                - scalar('trackball_hole_diameter') / 2, 1.9);
        }
        assert.match(source,
            /trackball_offset\s*=\s*\[0,\s*trackballOffsetY\]/);
        const panel = block(source, /module trackball_panel_2d\(\)\s*\{/);
        assert.equal(panel.replace(/\s+/g, ' '),
            'validate_trackball_panel() difference() { '
            + 'makerpanel_2d(horizontalPitch, verticalUnits); '
            + 'translate(trackball_offset) { trackball_mount_holes_2d(); '
            + 'square(opening_size, center = true); } }');
        assert.equal(branch(source, 'footprint'), 'trackball_footprint_2d();');
    });

test('articulated monitor retains base, VESA plate, and brace outputs', () => {
    const source = uncomment(read('articulated_monitor_panel/monitor.scad'));
    assert.deepEqual([...source.matchAll(/part == "([^"]+)"/g)]
        .map(match => match[1]),
        ['assembly', 'makerpanel', 'vesa_panel', 'brace', 'brace_2d']);
});
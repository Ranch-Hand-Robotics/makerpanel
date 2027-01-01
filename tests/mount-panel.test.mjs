// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8')
    .replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '');
const source = read('../examples/mount_panel/mount_panel.scad');
const common = read('../makerpanel/common.scad');
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8);

function dimensions(overrides = {}) {
    const context = vm.createContext({ floor: Math.floor });
    for (const text of [common, source]) {
        for (const [, name, expression] of text.matchAll(/^(\w+)\s*=\s*([^;]+);/gm)) {
            context[name] = Object.hasOwn(overrides, name) ? overrides[name]
                : vm.runInContext(`(${expression})`, context);
        }
        for (const [, name, args, expression] of text.matchAll(
            /function\s+(\w+)\(([^)]*)\)\s*=\s*([^;]+);/g)) {
            // The color lookup uses SCAD-only list comprehensions, not dimensional math.
            if (name === 'filament_color_to_hex') continue;
            vm.runInContext(`function ${name}(${args}) { return ${expression}; }`, context);
        }
    }
    return context;
}

test('mod-grid has 5 mm square openings with 3 mm webs in a centered 3 mm plate', () => {
    const d = dimensions();
    near(d.panel_width(), 177.8);
    near(d.panel_height(), 177.8);
    near(d.panelThickness, 3);
    near(d.modGridHoleSize, 5);
    near(d.mod_grid_columns(), 18);
    near(d.mod_grid_rows(), 18);
    for (const [count, position, span] of [
        [d.mod_grid_columns(), d.mod_grid_x, d.panel_width()],
        [d.mod_grid_rows(), d.mod_grid_y, d.panel_height()],
    ]) {
        near(position(0), -position(count - 1));
        near(position(1) - position(0) - d.modGridHoleSize, 3);
        near(span/2 - position(count - 1) - d.modGridHoleSize/2, 18.4);
    }
    assert.match(source, /square\(\[modGridHoleSize, modGridHoleSize\], center=true\)/);
    assert.match(source, /panel_extrude\(\[panel_width\(\), panel_height\(\)\], panelThickness, chamfer_start=1\.2\)\s*mount_panel_2d\(\)/);
    assert.match(source, /makerpanel_2d\(horizontalPitch, verticalUnits\)/);
});

test('resized mod-grids keep complete holes, centered margins, and clear rail strips', () => {
    for (const overrides of [
        { horizontalPitch: 7, verticalUnits: 1 },
        { horizontalPitch: 12, verticalUnits: 2, inset: 11 },
        { horizontalPitch: 20, verticalUnits: 3, inset: 18 },
    ]) {
        const d = dimensions(overrides);
        for (const [count, position, span] of [
            [d.mod_grid_columns(), d.mod_grid_x, d.panel_width()],
            [d.mod_grid_rows(), d.mod_grid_y, d.panel_height()],
        ]) {
            assert.ok(count >= 1);
            near(position(0), -position(count - 1));
            const margin = span/2 - position(count - 1) - d.modGridHoleSize/2;
            assert.ok(margin >= d.inset - 1e-8);
            assert.ok(margin >= d.RACK_RAIL_HEIGHT);
            assert.ok(count*d.mod_grid_pitch() + d.modGridHoleSize >
                span - 2*d.inset, 'Another complete hole must not fit in the inset region');
        }
    }
});

test('invalid mount types and undersized grid regions fail explicitly', () => {
    const guards = [...source.matchAll(/assert\(([\s\S]*?),\s*"[^"]+"\);/g)]
        .map(([, expression]) => expression);
    for (const [overrides, valid] of [
        [{}, true], [{ horizontalPitch: 7, verticalUnits: 1 }, true],
        [{ horizontalPitch: 4 }, false], [{ inset: 10 }, false],
        [{ inset: 90 }, false], [{ horizontalPitch: 7.5 }, false],
        [{ mountType: 'studs' }, false], [{ mountType: 'pin_holes' }, false],
    ]) {
        const d = dimensions(overrides);
        assert.equal(guards.every(guard => vm.runInContext(guard, d)), valid);
    }
});

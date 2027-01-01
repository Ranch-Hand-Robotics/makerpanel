// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createOpenSCAD } from 'openscad-wasm-prebuilt';
import { Ray, Triangle, Vector3 } from 'three';

const entry = 'examples/rail_panel/RailPanel.scad';
const files = [entry, 'makerpanel/common.scad', 'makerpanel/panel.scad',
    'makerpanel/rack.scad', 'makerpanel/rails.scad'];
const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

async function render(settings, format = 'stl') {
    const logs = [];
    const runtime = (await createOpenSCAD({
        noInitialRun: true, print: line => logs.push(line),
        printErr: line => logs.push(line),
    })).getInstance();
    for (const file of files) {
        runtime.FS.mkdirTree(`/${file.slice(0, file.lastIndexOf('/'))}`);
        runtime.FS.writeFile(`/${file}`, read(file));
    }
    runtime.FS.chdir('/');
    const output = `/rail.${format}`;
    const status = runtime.callMain(['-o', output, '--backend=Manifold',
        ...(format === 'stl' ? ['--export-format=binstl'] : []),
        ...Object.entries(settings).flatMap(([key, value]) =>
            ['-D', `${key}=${JSON.stringify(value)}`]), `/${entry}`]);
    return { status, logs, data: status ? null :
        Buffer.from(runtime.FS.readFile(output)) };
}

function mesh(result) {
    assert.equal(result.status, 0, result.logs.join('\n'));
    assert.ok(!result.logs.some(line => /WARNING:|ERROR:/i.test(line)),
        result.logs.join('\n'));
    const b = result.data;
    const count = b.readUInt32LE(80);
    assert.ok(count > 0);
    assert.equal(b.length, 84 + 50 * count);
    const lo = [Infinity, Infinity, Infinity], hi = lo.map(x => -x);
    const triangles = Array.from({ length: count }, (_, i) =>
        new Triangle(...[0, 1, 2].map(j => {
            const p = [0, 1, 2].map(k =>
                b.readFloatLE(84 + 50 * i + 12 + j * 12 + k * 4));
            p.forEach((v, k) => {
                lo[k] = Math.min(lo[k], v);
                hi[k] = Math.max(hi[k], v);
            });
            return new Vector3(...p);
        })));
    const inside = (x, y) => {
        const ray = new Ray(new Vector3(x, y, 0.6),
            new Vector3(0.0013, 0.0021, 1).normalize());
        const hits = triangles.flatMap(t => {
            const hit = ray.intersectTriangle(t.a, t.b, t.c, false, new Vector3());
            return hit ? [hit.distanceTo(ray.origin)] : [];
        }).sort((a, b) => a - b);
        return hits.filter((v, i) => i === 0 || v - hits[i - 1] > 1e-5)
            .length % 2 === 1;
    };
    return { lo, hi, inside };
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.0001, `${a} != ${b}`);
function bounds(m, width, height) {
    [-width/2, -height/2, 0].forEach((v, i) => near(m.lo[i], v));
    [width/2, height/2, 3].forEach((v, i) => near(m.hi[i], v));
}

test('0U rails have no side tabs and retain centered end holes', async () => {
    for (const rackWidthInches of [10, 19, 0]) {
        const custom = rackWidthInches === 0;
        const width = custom ? 12 * 5.08 : rackWidthInches * 25.4;
        const x = custom ? (width - 11)/2 :
            (rackWidthInches === 19 ? 18.312 : 9.312) * 25.4/2;
        const m = mesh(await render({ rackWidthInches, verticalUnits: 0,
            horizontalPitch: 12 }));
        bounds(m, width, 11);
        for (const sign of [-1, 1]) {
            assert.equal(m.inside(sign * x, 0), false);
            assert.equal(m.inside(sign * x, 4), true);
        }
    }
});

test('custom bridges use exact HP/half-U dimensions and MakerPanel side holes', async () => {
    for (const [horizontalPitch, verticalUnits] of [[12, 0.5], [24, 1.5]]) {
        const width = horizontalPitch * 5.08, height = verticalUnits * 44.45;
        const m = mesh(await render({ rackWidthInches: 0,
            horizontalPitch, verticalUnits }));
        bounds(m, width, height);
        const holeY = verticalUnits < 1 ? [0] : [-(height - 11)/2, (height - 11)/2];
        for (const sign of [-1, 1]) {
            const x = sign * (width - 11)/2;
            for (const y of holeY) {
                assert.equal(m.inside(x, y), false);
                assert.equal(m.inside(x - sign * 2.5, y), true);
            }
        }
        if (verticalUnits === 0.5) {
            assert.equal(m.inside(0, (height - 11)/2), false, 'MakerRail slot');
            assert.equal(m.inside(0, 1.2), true, 'Center opening keeps the 2 mm slot margin');
        }
        const profile = await render({ rackWidthInches: 0, horizontalPitch,
            verticalUnits, part: 'rail_panel_2d' }, 'svg');
        assert.equal(profile.status, 0, profile.logs.join('\n'));
        const svg = profile.data.toString();
        const viewBox = svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
        near(viewBox[2], Math.ceil(width/2) * 2);
        near(viewBox[3], Math.ceil(height/2) * 2);
    }
});

test('standard faceplates keep EIA holes and reject heights outside half-U steps', async () => {
    const m = mesh(await render({ rackWidthInches: 10, verticalUnits: 1 }));
    bounds(m, 254, 44.45);
    for (const x of [-118.2624, 118.2624])
        for (const y of [-15.875, 0, 15.875])
            assert.equal(m.inside(x, y), false);
    for (const settings of [
        { rackWidthInches: 10, verticalUnits: 0.25 },
        { rackWidthInches: 0, horizontalPitch: 11 },
        { rackWidthInches: 0, horizontalPitch: 12.5 },
        { rackWidthInches: 0, verticalUnits: 0.25 },
        { verticalUnits: -1 }, { rackWidthInches: 12 },
    ]) {
        const result = await render(settings);
        assert.notEqual(result.status, 0);
        assert.match(result.logs.join('\n'), /ERROR: Assertion/);
    }
});

test('half-U standard faceplates retain complete EIA slots without notching the top edge', async () => {
    for (const [rackWidthInches, verticalUnits, holeC2C] of [[10, 0.5, 236.5248], [19, 2.5, 465.1248]]) {
        const height = verticalUnits * 44.45;
        const m = mesh(await render({ rackWidthInches, verticalUnits }));
        bounds(m, rackWidthInches * 25.4, height);
        for (const x of [-holeC2C/2, holeC2C/2]) {
            for (let u = 0; u < Math.floor(verticalUnits); u++) {
                for (const offset of [6.35, 22.225, 38.1])
                    assert.equal(m.inside(x, -height/2 + u * 44.45 + offset), false);
            }
            assert.equal(m.inside(x, height/2 - 15.875), false, 'first slot of the final half-U');
            assert.equal(m.inside(x, height/2 - 1), true, 'top edge above the last slot is solid');
        }
    }
});

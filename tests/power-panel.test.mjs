// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createOpenSCAD } from 'openscad-wasm-prebuilt';
import { Ray, Triangle, Vector3 } from 'three';

const entry = 'examples/power_panel/PowerPanel.scad';
const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

async function render(settings = {}, preset = null) {
    const logs = [];
    const runtime = (await createOpenSCAD({
        noInitialRun: true,
        print: line => logs.push(line), printErr: line => logs.push(line),
    })).getInstance();
    for (const file of [entry, 'makerpanel/common.scad', 'makerpanel/panel.scad',
        'makerpanel/rails.scad']) {
        runtime.FS.mkdirTree(`/${file.slice(0, file.lastIndexOf('/'))}`);
        runtime.FS.writeFile(`/${file}`, read(file));
    }
    if (preset !== null) {
        runtime.FS.writeFile('/presets.json', read('examples/power_panel/PowerPanel.json'));
    }
    const status = runtime.callMain(['-o', '/panel.stl', '--backend=Manifold',
        '--export-format=binstl',
        ...(preset === null ? [] : ['-p', '/presets.json', '-P', preset]),
        ...Object.entries(settings).flatMap(([key, value]) =>
            ['-D', `${key}=${JSON.stringify(value)}`]), `/${entry}`]);
    return { status, logs, data: status ? null : runtime.FS.readFile('/panel.stl') };
}

function mesh(result) {
    assert.equal(result.status, 0, result.logs.join('\n'));
    assert.ok(!result.logs.some(line => /WARNING:|ERROR:/i.test(line)),
        result.logs.join('\n'));
    const bytes = Buffer.from(result.data);
    const count = bytes.readUInt32LE(80);
    assert.ok(count > 0);
    const triangles = [];
    const lo = [Infinity, Infinity, Infinity], hi = lo.map(v => -v);
    for (let i = 0; i < count; i++) {
        const vertices = [0, 1, 2].map(j => {
            const p = [0, 1, 2].map(k =>
                bytes.readFloatLE(84 + i*50 + 12 + j*12 + k*4));
            p.forEach((v, k) => {
                lo[k] = Math.min(lo[k], v);
                hi[k] = Math.max(hi[k], v);
            });
            return new Vector3(...p);
        });
        triangles.push(new Triangle(...vertices));
    }
    return {
        lo, hi,
        contains(x, y, z) {
            const ray = new Ray(new Vector3(x, y, z), new Vector3(0, 0, 1));
            const heights = triangles.flatMap(t => {
                const p = ray.intersectTriangle(t.a, t.b, t.c, false, new Vector3());
                return p ? [p.z] : [];
            }).sort((a, b) => a - b);
            const unique = heights.filter((v, i) => i === 0 || v - heights[i - 1] > 1e-5);
            return unique.length % 2 === 1;
        },
    };
}

const near = (a, b) => assert.ok(Math.abs(a - b) < 0.00002, `${a} != ${b}`);
const types = ['Neutrik powerCON', 'AC Computer Power cable', 'Anderson Powerpole'];

test('cyberdeck skins preserve source trims, screw datums, boss and channel clearance',
    async () => {
        for (const type of types) {
            const outer = mesh(await render({ style: 'cyberdeck', part: 'outer', type }));
            const inner = mesh(await render({ style: 'cyberdeck', part: 'inner', type }));
            for (const m of [outer, inner]) {
                [-75.2, -13, 0].forEach((v, k) => near(m.lo[k], v));
                near(m.hi[0], 75.2);
                near(m.hi[1], 13.5);
                assert.equal(m.contains(67.2, 0, 0.7), false, 'Right mounting hole');
                assert.equal(m.contains(-67.2, 0, 0.7), false, 'Left mounting hole');
                assert.equal(m.contains(70, 0.3, 0.7), true, 'Solid mounting land');
                assert.equal(m.contains(type === 'Neutrik powerCON' ? 21 : 0.1, 0.1, 0.7),
                    false, 'Connector opening');
            }
            near(outer.hi[2], 2);
            near(inner.hi[2], 15);
            assert.equal(inner.contains(61.2, 0.3, 10), true, 'Boss reaches the opening edge');
            assert.equal(inner.contains(61.5, 0.3, 10), false, 'Per-side boss clearance');
            assert.equal(inner.contains(70, 0.3, 10), false, 'No boss over screw lands');
            assert.equal(inner.contains(50, 8, 8.5), false, 'Pointed channel roof clearance');
            assert.equal(inner.contains(50, 7.7, 8.5), true, 'Material below channel roof');
            assert.equal(inner.contains(50, 10, 3.2), true, 'Material outside channel width');
            if (type === 'Neutrik powerCON') {
                for (const center of [-21, 21])
                    for (const x of [-12, 12])
                        for (const y of [-9.5, 9.5])
                            assert.equal(inner.contains(center + x, y, 0.7), false,
                                'All four flange holes per connector pass through the insert');
                for (const m of [outer, inner]) {
                    assert.equal(m.contains(-21, 0.3, 0.7), false, 'Left connector');
                    assert.equal(m.contains(21, 0.3, 0.7), false, 'Right connector');
                    assert.equal(m.contains(0.1, 0.3, 0.7), true, 'Web between connectors');
                }
            }
        }
    });

test('cyberdeck assembly mates both skins without moving connector and screw datums',
    async () => {
        const m = mesh(await render({ style: 'cyberdeck', part: 'assembly' }));
        near(m.lo[2], 0);
        near(m.hi[2], 17);
        assert.equal(m.contains(50, 0.3, 1), true, 'Outer skin');
        assert.equal(m.contains(50, 0.3, 8), true, 'Inner boss');
        assert.equal(m.contains(70, 0.3, 8), false, 'Frame space between screw lands');
        assert.equal(m.contains(70, 0.3, 16), true, 'Inner flange');
        assert.equal(m.contains(21, 0.1, 1), false, 'Aligned connector opening');
        assert.equal(m.contains(21, 0.1, 16), false, 'Opening through inner flange');
        assert.equal(m.contains(67.2, 0, 1), false, 'Aligned screw opening');
    });

test('default MakerPanel retains paired diagonal powerCON patterns and HP/U sizing',
    async () => {
        const m = mesh(await render({}));
        [-50.8, -22.225, 0].forEach((v, k) => near(m.lo[k], v));
        [50.8, 22.225, 3].forEach((v, k) => near(m.hi[k], v));
        for (const x of [-21, 21])
            assert.equal(m.contains(x, 0, 0.7), false);
        assert.equal(m.contains(0.1, 0.1, 0.7), true);
        assert.equal(m.contains(9, 9.5, 0.7), false);
        assert.equal(m.contains(33, 9.5, 0.7), true);
    });

test('oversized connectors and invalid rear dimensions fail explicitly', async () => {
    for (const settings of [
        { rearPanelWidth: 40 }, { rearPanelHeight: 20 },
        { rearPanelThickness: 0 }, { rearPanelBossDepth: 0 },
        { rearPanelFitClearance: -1 }, { rearPanelFitClearance: 20 },
    ]) {
        const result = await render({ style: 'cyberdeck', part: 'inner', ...settings });
        assert.notEqual(result.status, 0);
        assert.match(result.logs.join('\n'), /ERROR: Assertion/);
    }
});

test('antenna counts produce centered rows through both styles and rear skins', async () => {
    for (const [style, part, depth] of [
        ['makerpanel', 'makerpanel', 3],
        ['cyberdeck', 'outer', 2],
        ['cyberdeck', 'inner', 15],
        ['cyberdeck', 'assembly', 17],
    ]) {
        for (const antennaCount of [0, 1, 4]) {
            const m = mesh(await render({ style, part, type: 'Antenna', antennaCount }));
            near(m.hi[2], depth);
            const centers = Array.from({ length: antennaCount }, (_, i) =>
                (i - (antennaCount - 1)/2)*20);
            for (const x of centers) {
                for (const z of [0.7, depth - 0.3]) {
                    assert.equal(m.contains(x, 0.1, z), false, 'Antenna through-hole');
                    assert.equal(m.contains(x, 3.8, z), false, 'Nominal 8 mm opening');
                    assert.equal(m.contains(x, 4.2, z), true, 'Material outside the hole');
                }
            }
            assert.equal(m.contains(0.1, 0.1, 0.7), antennaCount !== 1,
                'Blank plate or solid web between an even number of holes');
        }
    }
});

test('antenna spacing and finished diameter remain adjustable and independent of connector clearance',
    async () => {
        for (const style of ['makerpanel', 'cyberdeck']) {
            const m = mesh(await render({ style, type: 'Antenna', antennaCount: 3,
                antennaSpacing: 15, antennaHoleDiameter: 10, connectorClearance: 1.5 }));
            for (const x of [-15, 0, 15]) {
                assert.equal(m.contains(x, 4.8, 0.7), false);
                assert.equal(m.contains(x, 5.2, 0.7), true);
            }
            assert.equal(m.contains(7.5, 0.1, 0.7), true);
        }
    });

test('invalid antenna counts, overlapping holes and oversized rows fail explicitly', async () => {
    for (const style of ['makerpanel', 'cyberdeck']) {
        for (const settings of [
            { antennaCount: -1 }, { antennaCount: 1.5 },
            { antennaHoleDiameter: 0 }, { antennaSpacing: 8 },
            { antennaCount: 16 },
        ]) {
            const result = await render({ style, type: 'Antenna', ...settings });
            assert.notEqual(result.status, 0);
            assert.match(result.logs.join('\n'), /ERROR: Assertion/);
        }
    }
});

test('JSON presets load each connector as a cyberdeck assembly and permit single-skin exports',
    async () => {
        for (const [preset, holes, solid] of [
            ['Cyberdeck - powerCON', [-21, 21], 0],
            ['Cyberdeck - IEC C14', [0], 25],
            ['Cyberdeck - Powerpole', [0], 15],
            ['Cyberdeck - Antenna', [-30, -10, 10, 30], 0],
        ]) {
            const m = mesh(await render({}, preset));
            near(m.lo[0], -75.2);
            near(m.hi[0], 75.2);
            near(m.hi[2], 17);
            for (const x of holes)
                for (const z of [0.7, 16.7])
                    assert.equal(m.contains(x, 0.1, z), false, `${preset}: through-hole`);
            assert.equal(m.contains(solid, 0.1, 0.7), true, `${preset}: surrounding material`);
        }
        for (const [part, depth] of [['outer', 2], ['inner', 15]]) {
            const m = mesh(await render({ part }, 'Cyberdeck - Antenna'));
            near(m.hi[2], depth);
            assert.equal(m.contains(10, 0.1, 0.7), false);
        }
    });

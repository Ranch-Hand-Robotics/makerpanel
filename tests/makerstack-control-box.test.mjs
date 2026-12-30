// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

// Actual Manifold meshes plus source/API and gallery contracts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createOpenSCAD } from 'openscad-wasm-prebuilt';
import { Ray, Vector3, Triangle } from 'three';
import { controlBoxExportParts } from '../docs/js/customizer-data.mjs';

const entry = 'examples/makerstack_control_box/MakerStackControlBox.scad';
const missionEntry = 'examples/mission_panel/MissionPanel.scad';
const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const source = read(entry);
async function renderModel(part, settings = {}, input = entry, format = 'stl') {
    const logs = [];
    // callMain is not reentrant after a Manifold render or an assertion.
    const runtime = (await createOpenSCAD({
        noInitialRun: true, print: line => logs.push(line),
        printErr: line => logs.push(line),
    })).getInstance();
    for (const file of [entry, missionEntry, 'examples/mount_panel/mount_panel.scad',
        'makerpanel/common.scad', 'makerpanel/panel.scad',
        'makerpanel/makerstack.scad', 'makerpanel/rails.scad', 'makerpanel/sbc_mounts.scad',
        'makerpanel/joints.scad', 'makerpanel/greebles.scad']) {
        runtime.FS.mkdirTree(`/${file.slice(0, file.lastIndexOf('/'))}`);
        runtime.FS.writeFile(`/${file}`, read(file));
    }
    runtime.FS.chdir('/');
    const output = `/box.${format}`;
    const status = runtime.callMain(['-o', output, '--backend=Manifold',
        ...(format === 'stl' ? ['--export-format=binstl'] : []), '-D', `part="${part}"`,
        ...Object.entries(settings).flatMap(([key, value]) =>
            ['-D', `${key}=${value}`]), `/${input}`]);
    return { status, logs: [...logs], data: status ? null :
        Buffer.from(runtime.FS.readFile(output)) };
}

// Mechanical probes below retain the original fixed millimeter fixture.
function render(part, settings = {}, input = entry, format = 'stl') {
    if (input !== entry) return renderModel(part, settings, input, format);
    const dimensions = { width: 210, length: 150, height: 110, greebles: false, ...settings };
    const baseHeight = dimensions.power_panel ? 39.8 : 18;
    return renderModel(part, {
        horizontalPitch: Math.floor((dimensions.width - 11.6) / 5.08),
        verticalUnits: Math.floor((dimensions.length - 11.6) / 44.45),
        layers: Math.max(2, Math.floor((dimensions.height - baseHeight) / 44.45) + 1),
        ...dimensions,
    }, input, format);
}

function mesh(result) {
    assert.equal(result.status, 0, result.logs.join('\n'));
    assert.ok(!result.logs.some(line => /WARNING:|ERROR:/i.test(line)),
        result.logs.join('\n'));
    const b = result.data;
    assert.ok(b.length > 84);
    const count = b.readUInt32LE(80);
    assert.equal(b.length, 84 + count * 50);
    const triangles = [];
    const edges = new Map();
    const lo = [Infinity, Infinity, Infinity], hi = lo.map(v => -v);
    for (let i = 0; i < count; i++) {
        const vertices = [0, 1, 2].map(j => {
            const p = [0, 1, 2].map(k =>
                b.readFloatLE(84 + i * 50 + 12 + j * 12 + k * 4));
            p.forEach((v, k) => { lo[k] = Math.min(lo[k], v);
                hi[k] = Math.max(hi[k], v); });
            return new Vector3(...p);
        });
        const triangle = new Triangle(...vertices);
        const keys = vertices.map(p => p.toArray()
            .map(v => (Math.abs(v) < 0.000005 ? 0 : v).toFixed(5)).join(','));
        // Binary STL rounds doubles to float32; coincident/zero-area
        // tessellation triangles do not describe a surface or boundary.
        if (new Set(keys).size < 3 || triangle.getArea() < 1e-8) continue;
        triangles.push(triangle);
        for (let j = 0; j < 3; j++) {
            const key = [keys[j], keys[(j + 1) % 3]].sort().join('|');
            edges.set(key, (edges.get(key) ?? 0) + 1);
        }
    }
    // Float32 collapse can turn a zero-area triangle into a T-junction.
    // Split unmatched collinear edges at all their endpoints before checking
    // closure. Do not silently drop an unmatched surface boundary.
    const unmatched = [...edges].filter(([, n]) => n !== 2);
    const points = [...new Set(unmatched.flatMap(([key]) => key.split('|')))]
        .map(key => ({ key, p: new Vector3(...key.split(',').map(Number)) }));
    const segments = new Map();
    for (const [key, n] of unmatched) {
        const [a, b] = key.split('|').map(k =>
            new Vector3(...k.split(',').map(Number)));
        const delta = b.clone().sub(a), length = delta.lengthSq();
        const cuts = points.map(({ key, p }) => ({
            key, t: p.clone().sub(a).dot(delta) / length, p,
        })).filter(({ t, p }) => t >= -1e-8 && t <= 1 + 1e-8
            && p.distanceTo(a.clone().addScaledVector(delta, t)) < 0.00002)
            .sort((a, b) => a.t - b.t);
        for (let i = 1; i < cuts.length; i++) {
            if (cuts[i].t - cuts[i - 1].t < 1e-8) continue;
            const k = [cuts[i - 1].key, cuts[i].key].sort().join('|');
            segments.set(k, (segments.get(k) ?? 0) + n);
        }
    }
    assert.ok([...segments.values()].every(n => n % 2 === 0),
        'Every STL surface boundary must close after float32 edge splitting');
    const inside = point => {
        const ray = new Ray(new Vector3(...point),
            new Vector3(1, 0.0137, 0.0071).normalize());
        const hits = [];
        for (const t of triangles) {
            const hit = ray.intersectTriangle(t.a, t.b, t.c, false, new Vector3());
            if (hit) hits.push(hit.distanceTo(ray.origin));
        }
        const distinct = hits.sort((a, b) => a - b)
            .filter((v, i, all) => i === 0 || v - all[i - 1] > 1e-5);
        return distinct.length % 2 === 1;
    };
    return { lo, hi, inside };
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.0001, `${a} != ${b}`);
const size = m => m.hi.map((v, i) => v - m.lo[i]);

test('35HP hosts place all four mounting axes on the standard panel footprint', async () => {
    for (const [input, part, settings, seat] of [
        [missionEntry, 'assembly', { horizontalPitch: 35, verticalUnits: 4, greebles: false }, 0],
        [entry, 'assembly', { horizontalPitch: 35, verticalUnits: 4, greebles: false }, 18],
        ['makerpanel/makerstack.scad', 'support', { frame_width_hp: 35, panel_height_u: 4 }, 1],
        ...[0.1, 0.4].map(fit_clearance => [
            'makerpanel/makerstack.scad', 'support',
            { frame_width_hp: 35, panel_height_u: 4, fit_clearance }, 1,
        ]),
    ]) {
        const m = mesh(await renderModel(part, settings, input));
        // 35HP and 4U are both 177.8mm outside, with 11mm rails.
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
            const x = sx * 83.4, y = sy * 83.4;
            assert.ok(!m.inside([x, y, seat + 0.2]), `${input}: mounting bore`);
            assert.ok(m.inside([x + 2.5, y, seat + 0.2]), `${input}: screw shoulder`);
            const halfKey = (6.9 - 2 * ((settings.fit_clearance ?? 0.25) + 0.35)) / 2;
            for (const a of [-1, 1]) for (const b of [-1, 1])
                assert.ok(m.inside([x + a * (halfKey - 0.01),
                    y + b * (halfKey - 0.01), seat - 0.5]),
                `${input}: square locating-key corner`);
            for (const sign of [-1, 1]) {
                assert.ok(!m.inside([x + sign * (halfKey + 0.01), y, seat - 0.5]),
                    `${input}: key clears slot in X`);
                assert.ok(!m.inside([x, y + sign * (halfKey + 0.01), seat - 0.5]),
                    `${input}: key clears slot in Y`);
            }
            assert.ok(!m.inside([x, y, seat - 0.5]), `${input}: key screw bore`);
        }
    }
});

test('column bodies stay within the 11mm MakerRail footprint without cavity intrusions', async () => {
    const column = mesh(await renderModel('column', {}, 'makerpanel/makerstack.scad'));
    near(size(column)[0], 11);
    near(size(column)[1], 11);
    for (const [input, settings, part, seat] of [
        [entry, { horizontalPitch: 35, verticalUnits: 3, greebles: false }, 'assembly', 18],
        ['makerpanel/makerstack.scad', { frame_width_hp: 35, panel_height_u: 3 }, 'support', 1],
    ]) {
        const m = mesh(await renderModel(part, settings, input));
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
            const x = sx * 83.4, y = sy * 61.175;
            for (const z of [seat + 0.2, seat + 3.2, seat + 10]) {
                assert.ok(m.inside([x - sx * 5.49, y - sy * 5.49, z]),
                    `${input}: full rail-sized column retained`);
                assert.ok(!m.inside([x - sx * 5.51, y - sy * 5.51, z]),
                    `${input}: no column beyond either inner rail edge`);
            }
        }
    }
});

test('Mission Panel keeps a 1mm channel floor and flush underside screw seats', async () => {
    for (const settings of [{ horizontalPitch: 35, greebles: false },
        { horizontalPitch: 24, verticalUnits: 1, greebles: false },
        { horizontalPitch: 40, verticalUnits: 4, greebles: false }]) {
        const hp = settings.horizontalPitch ?? 36;
        const u = settings.verticalUnits ?? 3;
        const m = mesh(await renderModel('assembly', settings, missionEntry));
        near(m.lo[2], -1);
        size(m).forEach((value, i) =>
            near(value, [hp * 5.08 + 2, u * 44.45 + 2, 3 + 7 + 1 + 3 + 1][i]));
        near(m.hi[2], 14);
        assert.ok(!m.inside([0, 0, 1]), 'no base floor');
        assert.ok(!m.inside([0, 0, 13.8]), 'no lid');
        assert.ok(m.inside([m.hi[0] - 0.25, 0, 0.2]), 'skirt reaches bottom plane');
        if (u === 1)
            for (const sx of [-1, 1])
                assert.ok(m.inside([sx * (hp * 5.08 - 11) / 2, 0, 13]),
                    'short side rail keeps a solid cap when no standard slot fits');
        for (const sx of [-1, 1]) {
            for (const sy of [-1, 1]) {
                const x = sx * (hp * 5.08 - 11) / 2;
                const y = sy * (u * 44.45 - 11) / 2;
                assert.ok(m.inside([x + 2.5, y, 0.2]), 'flush column shoulder');
                assert.ok(m.inside([x + 2.5, y, -0.5]), 'locating nub enters the lower rail');
                assert.ok(!m.inside([x + 4.5, y, -0.5]), 'nub clears lower slot ends');
                assert.ok(m.inside([x + 2.5, y, 2.9]), 'annular screw seat');
                for (const z of [0.2, 2.9, 3.2, 6, 10, 13.8])
                    assert.ok(!m.inside([x, y, z]), `through screw/driver path at ${z}`);
                assert.ok(!m.inside([x + 2.5, y, 3.2]), 'head clearance above seat');
            }
        }
        const y = (u * 44.45 - 11) / 2;
        for (const [z, halfWidth] of [[10, 5], [8, 4.5], [5, 1.5]]) {
            assert.ok(!m.inside([0, y + halfWidth - 0.2, z]),
                `nut-channel clearance at Z=${z}`);
            assert.ok(m.inside([0, y + halfWidth + 0.2, z]),
                `material outside the nut-channel flank at Z=${z}`);
        }
        for (const [px, py] of [[0, -y], [0, y],
            [-(hp * 5.08 - 11) / 2, 0], [(hp * 5.08 - 11) / 2, 0]]) {
            assert.ok(!m.inside([px, py, 2.99]), 'space below the rail support stays open');
            for (const z of [3.01, 3.5, 3.99])
                assert.ok(m.inside([px, py, z]), 'continuous 1mm floor beneath every channel');
            assert.ok(!m.inside([px, py, 4.01]), '7mm cavity starts above the floor');
        }
    }
    const base = mesh(await renderModel('makerpanel', { greebles: false }, missionEntry));
    near(base.lo[2], -1);
    near(base.hi[2], 14);
    assert.ok(base.inside([83.4 + 2.5, 61.175, 0.2]));
    const lower = mesh(await renderModel('base',
        { frame_width_hp: 35, panel_height_u: 3 }, 'makerpanel/makerstack.scad'));
    for (const sx of [-1, 1]) {
        for (const sy of [-1, 1])
            assert.ok(!lower.inside([sx * 83.4, sy * 61.175, 14]),
                'matching lower MakerStack rail clears each mounting axis');
    }
    for (const settings of [{ horizontalPitch: 23 }, { horizontalPitch: 36.5 },
        { verticalUnits: 0 }, { verticalUnits: 1.5 }, { verticalUnits: 2.5 }]) {
        const result = await renderModel('assembly', settings, missionEntry);
        assert.notEqual(result.status, 0);
        assert.match(result.logs.join('\n'), /whole MakerPanel units/);
    }
    for (const part of ['tier', 'unknown']) {
        const unknown = await renderModel(part, {}, missionEntry);
        assert.notEqual(unknown.status, 0);
        assert.match(unknown.logs.join('\n'), /Unknown part selector/);
    }
});

test('1U Mission Panel renders both upright exports with all four joints', async () => {
    for (const part of ['assembly', 'makerpanel']) {
        const m = mesh(await renderModel(part, { verticalUnits: 1 }, missionEntry));
        near(m.lo[2], -1);
        near(m.hi[2], 14);
        assert.ok(size(m)[0] > 179.8 && size(m)[0] <= 182.2 + 0.0001);
        assert.ok(size(m)[1] > 46.45 && size(m)[1] <= 48.85 + 0.0001);
        for (const sx of [-1, 1]) {
            for (const sy of [-1, 1]) {
                const x = sx * 83.4, y = sy * 16.725;
                assert.ok(m.inside([x + 2.5, y, -0.5]), 'locating nub retained');
                for (const z of [0.2, 2.9, 3.2, 10, 13.8])
                    assert.ok(!m.inside([x, y, z]),
                        'mount screw and driver path stays open');
            }
        }
    }
});

test('Mission Panel has 2mm inner walls and 1.5mm outer walls with clear channels', async () => {
    for (const verticalUnits of [1, 3]) {
        const m = mesh(await renderModel('makerpanel',
            { verticalUnits, greebles: false }, missionEntry));
        near(size(m)[0], 179.8);
        near(size(m)[1], verticalUnits * 44.45 + 2);
        near(m.lo[2], -1);
        near(m.hi[2], 14);
        const halfSpacing = (verticalUnits * 44.45 - 11) / 2;
        for (const sign of [-1, 1]) {
            for (const z of [0.2, 3.2, 6, 10, 13.8]) {
                for (const inset of [5.05, 5.5, 6, 6.5, 6.95]) {
                    assert.ok(m.inside([sign * (83.4 - inset), 0, z]),
                        '2mm continuous side inner wall');
                    assert.ok(m.inside([0, sign * (halfSpacing - inset), z]),
                        '2mm continuous front/back inner wall');
                }
                for (const offset of [5.05, 5.5, 6, 6.45]) {
                    assert.ok(m.inside([sign * (83.4 + offset), 0, z]),
                        '1.5mm continuous side outer wall');
                    assert.ok(m.inside([0, sign * (halfSpacing + offset), z]),
                        '1.5mm continuous front/back outer wall');
                }
                assert.ok(!m.inside([sign * (83.4 - 7.05), 0, z]),
                    'side reinforcement stops at the specified cavity boundary');
                assert.ok(!m.inside([0, sign * (halfSpacing - 7.05), z]),
                    'front/back reinforcement stops at the specified cavity boundary');
            }
            assert.ok(!m.inside([sign * (83.4 - 4.9), 0, 10]),
                'side inner wall does not obstruct the nut channel');
            assert.ok(!m.inside([0, sign * (halfSpacing - 4.9), 10]),
                'front/back inner wall does not obstruct the nut channel');
        }
        for (const sx of [-1, 1]) {
            for (const sy of [-1, 1]) {
                const x = sx * 83.4, y = sy * (verticalUnits * 44.45 - 11) / 2;
                for (const z of [3.2, 6, 10, 13.8]) {
                    assert.ok(!m.inside([x, y, z]), 'driver shaft stays clear');
                    for (const offset of [3.15, 3.5, 4, 4.5, 5, 5.5, 6, 6.35]) {
                        assert.ok(m.inside([x + sx * offset, y, z]),
                            'continuous 3.4mm wall between shaft and outer X face');
                        assert.ok(m.inside([x, y + sy * offset, z]),
                            'continuous 3.4mm wall between shaft and outer Y face');
                    }
                }
                for (const z of [0.2, 2.9, 3.2, 10, 13.8]) {
                    assert.ok(m.inside([x - sx * 5.49, y - sy * 5.49, z]),
                        'corner column fills the 11mm rail footprint');
                    assert.ok(!m.inside([x - sx * 7.01, y - sy * 7.01, z]),
                        'corner stays clear beyond the continuous 2mm inner walls');
                }
                assert.ok(!m.inside([x + sx * 6.6, y, 10]),
                    'reinforcement does not enlarge the outer footprint');
                assert.ok(m.inside([x + 2.5, y, -0.5]), 'locating nub retained');
                assert.ok(!m.inside([x, y, 1]), 'mounting screw bore stays clear');
            }
        }
    }
});

test('Mission Panel shared greebles preserve the shallow depth and mount access', async () => {
    const signatures = new Set();
    for (const style of [
        'cyberpunk', 'spaceship', 'aircraft', 'steampunk', 'none',
    ]) {
        const result = await renderModel('assembly',
            { greeble_style: JSON.stringify(style) }, missionEntry);
        const m = mesh(result);
        near(m.lo[2], -1);
        near(m.hi[2], 14);
        assert.ok(size(m)[0] <= 179.8 + 2.4 + 0.0001);
        assert.ok(size(m)[1] <= 135.35 + 2.4 + 0.0001);
        if (style !== 'none') {
            assert.ok(size(m)[0] > 179.8 && size(m)[1] > 135.35,
                'decorations appear on both pairs of faces');
        } else {
            near(size(m)[0], 179.8);
            near(size(m)[1], 135.35);
        }
        assert.ok(!m.inside([83.4, 61.175, 1]), 'mount screw bore remains open');
        assert.ok(!m.inside([83.4, 61.175, 10]), 'driver shaft remains open');
        signatures.add(result.data.readUInt32LE(80));
    }
    assert.equal(signatures.size, 5, 'all shared styles have distinct meshes');
    for (const style of ['invalid', 'airship']) {
        const invalid = await renderModel('assembly',
            { greeble_style: JSON.stringify(style) }, missionEntry);
        assert.notEqual(invalid.status, 0);
        assert.match(invalid.logs.join('\n'), /Unknown greeble style/);
    }
});

test('API, selectors and gallery use the real support and no cloned slots', () => {
    assert.match(source, /use <makerpanel\/makerstack.scad>/);
    assert.match(source, /makerstack_support\(base = base/);
    assert.match(source, /makerstack_rail_total_t\(RACK_RAIL_THICKNESS, 0\)/);
    assert.doesNotMatch(source, /module makerstack_|module maker_rail_|actual_slot/);
    const g = JSON.parse(read('docs/gallery.json')).panels
        .find(p => p.slug === 'makerstack_control_box');
    assert.equal(g.scadFile, entry);
    assert.equal(g.horizontalPitch, 35);
    assert.equal(g.verticalUnits, 3);
    assert.deepEqual(g.scadParts, ['assembly', 'exploded', 'makerpanel', 'tier', 'base_MxN', 'tier_MxN', 'joint']);
    const ui = source.split('/* [Hidden] */')[0];
    assert.doesNotMatch(ui, /(?:internal_tiers|layer_pitch_u|nut_channel_|access_diameter)\s*=/);
    assert.doesNotMatch(ui, /\b(?:bed_size|join_clearance|split_columns|split_rows|tile_x|tile_y)\s*=/);
    assert.match(source, /upper_tiers = layers - 1/);
    assert.doesNotMatch(source, /module box_shell|part == "shell"/);
    assert.doesNotMatch(ui, /\b(?:width|length|height)\s*=/);
    assert.match(ui, /horizontalPitch = 35/);
    assert.match(ui, /verticalUnits = 3/);
    assert.match(ui, /layers = 3/);
});

test('native HP, U and layer controls produce the requested footprint and tier count', async () => {
    for (const [configuration, dimensions, tiers] of [
        [{ greebles: false }, [189.4, 144.95, 106.9], 2],
        [{ horizontalPitch: 40, verticalUnits: 4, layers: 4, greebles: false },
            [214.8, 189.4, 151.35], 3],
        [{ horizontalPitch: 38, power_panel: true, greebles: false }, [204.64, 144.95, 128.7], 2],
        [{ horizontalPitch: 38, verticalUnits: 3, layers: 2,
            power_panel: true, greebles: false }, [204.64, 144.95, 84.25], 1],
    ]) {
        const result = await renderModel('assembly', configuration);
        const m = mesh(result);
        size(m).forEach((value, i) => near(value, dimensions[i]));
        assert.match(result.logs.join('\n'), new RegExp(`upper_tiers = ${tiers}, tier_interval = 44.45`));
        const parts = controlBoxExportParts(['base_MxN', 'tier_MxN']
            .map(token => ({ token, format: 'stl' })), configuration);
        for (const { token } of parts) {
            const piece = mesh(await renderModel(token, configuration));
            near(piece.lo[2], 0);
            assert.ok(size(piece)[0] <= 220 && size(piece)[1] <= 220);
        }
    }
    for (const configuration of [{ horizontalPitch: 23 }, { horizontalPitch: 36.5 },
        { verticalUnits: 1 }, { verticalUnits: 2.5 }, { layers: 1 }, { layers: 2.5 }]) {
        const result = await renderModel('assembly', configuration);
        assert.notEqual(result.status, 0);
        assert.match(result.logs.join('\n'), /whole MakerPanel units/);
    }
    for (const horizontalPitch of [35, 36, 37]) {
        const result = await renderModel('assembly', { horizontalPitch, power_panel: true });
        assert.notEqual(result.status, 0);
        assert.match(result.logs.join('\n'), /at least 38HP.*clear rear pillar span/);
    }
});

test('base and wall-bearing tiers are closed manufacturable meshes on Z=0', async () => {
    const floor = mesh(await render('makerpanel'));
    const tier = mesh(await render('tier'));
    for (const m of [floor, tier]) near(m.lo[2], 0);
    size(floor).forEach((v, i) => near(v, [210, 150, 18][i]));
    size(tier).forEach((v, i) => near(v, [210, 150, 47][i]));
    assert.ok(floor.inside([0, 0, 1.5]), 'solid central floor');
    assert.ok(!floor.inside([0, 0, 8]), 'open equipment bay');
    // 16HP ordinary panel's hole axes: both clear canonical top slots.
    for (const x of [-35.14, 35.14]) {
        assert.ok(!floor.inside([x, 61.175, 17]), 'panel screw slot');
        assert.ok(!floor.inside([x, 61.175, 13]), 'under-slot nut channel');
        assert.ok(!tier.inside([x, 61.175, 1]), 'same slot on every tier rim');
    }
    // The upper tier prints inverted, with the cap at Z=0..3.
    for (const [z, halfWidth] of [[5.25, 5.5], [7, 4], [10, 1]]) {
        assert.ok(!tier.inside([35.14, 61.175 + halfWidth - 0.15, z]),
            `nut clearance inside the channel at Z=${z}`);
        assert.ok(tier.inside([35.14, 61.175 + halfWidth + 0.15, z]),
            `solid wall outside the 45-degree profile at Z=${z}`);
    }
    assert.ok(tier.inside([35.14, 61.175, 11.2]), 'material above the channel peak');
    assert.ok(floor.inside([104, 0, 10]), 'base tier includes its enclosure wall');
    assert.ok(tier.inside([104, 0, 20]), 'upper tier includes its enclosure wall');
    assert.ok(!tier.inside([100, 0, 20]), 'open space inside wall');
    assert.ok(!tier.inside([0, 0, 1]), 'no top lid');
});

test('assembly preserves corner driver, locating key and screw-seat interfaces', async () => {
    const m = mesh(await render('assembly'));
    near(m.lo[2], 0);
    near(m.hi[2], 110);
    assert.ok(m.inside([0, 0, 1]), 'closed bottom');
    assert.ok(!m.inside([0, 0, 109]), 'open top');
    // First upper tier seats on the base rail at Z=18.
    const x = 93.56, y = 61.175;
    assert.ok(m.inside([x + 2.5, y, 17.5]), 'key inside reserved lower slot');
    assert.ok(!m.inside([x + 4.5, y, 17.5]), 'key clears the slot ends');
    assert.ok(!m.inside([x + 3, y + 3.1, 17.5]), 'key clears the slot sides');
    assert.ok(!m.inside([x + 3, y, 16.75]), 'key stops 1 mm below the seating plane');
    assert.ok(m.inside([x + 2.5, y, 20]), 'annular screw seat');
    for (const z of [22, 30, 45, 58, 70, 85, 105, 109])
        assert.ok(!m.inside([x + 2.5, y, z]), `driver/head shaft at ${z}`);
    for (const z of [10, 30, 63.9, 64.1, 85, 109])
        assert.ok(m.inside([104, 0, z]), `tiers close the wall at ${z}`);
    assert.ok(!m.inside([x, y, 19]), 'M3 through bore');
    assert.ok(!m.inside([35.14, 61.175, 105]), 'rim nut access');
    const exploded = mesh(await render('exploded'));
    near(exploded.hi[2], 150);
});

test('standalone screw-down base retains a flat head seat under the tapered channel', async () => {
    const base = mesh(await render('base', { base_stance: '"screw"' }, 'makerpanel/makerstack.scad'));
    const x = (48 * 5.08 - 11) / 2 - 16, y = (3 * 44.45 - 11) / 2;
    assert.ok(!base.inside([x, y, 3.8]), 'through hole stays open');
    for (const offset of [[2.7, 0], [0, 2.7]]) {
        assert.ok(base.inside([x + offset[0], y + offset[1], 3.8]), 'flat bearing surface below the head');
        assert.ok(!base.inside([x + offset[0], y + offset[1], 4.2]), 'head clearance above the seat');
    }
});

test('height derives evenly spaced wall-bearing tiers with at least 1U pitch', async () => {
    for (const [height, count, interval] of [[62.45, 1, 44.45],
        [106.89, 1, 88.89], [106.9, 2, 44.45], [200, 4, 45.5]]) {
        const r = await render('assembly', { height });
        const m = mesh(r);
        near(m.hi[2], height);
        assert.match(r.logs.join('\n'), new RegExp(`upper_tiers = ${count}, tier_interval = ${interval}`));
        assert.ok(!m.inside([0, 0, height - 1]), 'open top at every height');
    }
    const small = mesh(await render('base_0x0', { width: 145, length: 101,
        height: 63, bed_size: 100 }));
    assert.ok(size(small)[0] <= 100 && size(small)[1] <= 100);
});

test('invalid dimensions, bed, index and dovetail fit fail explicitly', async () => {
    for (const settings of [{ height: 62 }, { width: 100 }, { length: 90 },
        { bed_size: 80 }, { tile_x: -1 }, { tile_y: 0.5 },
        { split_columns: 1.5 }, { split_rows: -1 }, { width: 500, split_columns: 1 },
        { join_clearance: -0.1 }, { join_clearance: 1 },
        { corner_radius: -0.1 }, { corner_radius: 3.3 }]) {
        const r = await render('tier_MxN', settings);
        assert.notEqual(r.status, 0, JSON.stringify(settings));
        assert.ok(r.logs.some(line => /Assertion.*failed/i.test(line)),
            r.logs.join('\n'));
    }
});

test('explicit M x N exports match browser filenames, indices and print layout', async () => {
    const options = { horizontalPitch: 54, verticalUnits: 4, layers: 3,
        width: 300, length: 200, height: 110, bed_size: 180,
        split_columns: 2, split_rows: 2 };
    const parts = controlBoxExportParts(['base_MxN', 'tier_MxN']
        .map(token => ({ token, format: 'stl' })),
    { ...options, greebles: false, mounting: 'none' });
    assert.equal(parts.length, 12);
    for (const part of parts) {
        const result = await render(part.token, options);
        const m = mesh(result);
        assert.match(result.logs.join('\n'), /grid = \[2, 2\]/);
        assert.ok(size(m)[0] <= 180 && size(m)[1] <= 180, part.name);
        near(m.lo[2], 0);
    }
    const layout = mesh(await render('makerpanel', options));
    assert.ok(size(layout)[0] > 300 && size(layout)[1] > 200,
        'all four print-oriented pieces occupy separated grid cells');
    assert.ok(!layout.inside([92.5, 0, 1]), 'clear gap between print-layout pieces');
});

test('all large-box base and wall-tier MxN pieces fit the usable bed', async () => {
    const options = { width: 500, length: 320, height: 150, bed_size: 180,
        greebles: true, mounting: '"tabs"' };
    // 4 x 3 grid; rings omit the two empty middle cells.
    for (const [kind, count] of [['base', 12], ['tier', 10]]) {
        let actual = 0;
        for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) {
            if (kind === 'tier' && y === 1 && (x === 1 || x === 2)) continue;
            const part = `${kind}_${x}x${y}`;
            const r = await render(part, options);
            actual++;
            const m = mesh(r);
            near(m.lo[2], 0);
            for (const k of [0, 1]) {
                assert.ok(size(m)[k] <= options.bed_size + 0.0001,
                    `${part} axis ${k} exceeds bed`);
                assert.ok(m.lo[k] >= -options.bed_size / 2
                    && m.hi[k] <= options.bed_size / 2,
                    `${part} is not centered within the usable bed`);
            }
        }
        assert.equal(actual, count);
    }
});

test('adjacent floor tiles have a retaining head, matching socket and positive fit gap', async () => {
    const options = { width: 500, length: 320, height: 150, bed_size: 180,
        mounting: '"tabs"', join_clearance: 0.2 };
    const a = mesh(await render('base_0x0', options));
    const b = mesh(await render('base_1x0', options));
    // First X seam is at -125. Broad floor station is Y=-106.6667.
    // Piece centers are [-187.5,-106.6667] and [-62.5,-106.6667].
    const left = (x, y) => a.inside([x + 62.5, y, 1.5]);
    const right = (x, y) => b.inside([x - 62.5, y, 1.5]);
    assert.ok(left(3, 4.3), 'wide head extends beyond 3mm half-neck');
    assert.ok(!left(0.2, 4.3), 'neck is narrower than head: real dovetail');
    assert.ok(!right(3, 4.3), 'female must clear male head');
    assert.ok(!left(3, 4.6) && !right(3, 4.6), 'positive fitting clearance');
    assert.ok(right(3, 5), 'finite material retained beyond socket');
    for (const x of [0.3, 1.1, 2.2, 3.5])
        for (const y of [-5.5, -4.3, -2, 0.3, 2, 4.3, 5.5])
            assert.ok(!(left(x, y) && right(x, y)), `mating interference ${x},${y}`);
    // The Y seam uses the same profile rotated 90 degrees.
    const north = mesh(await render('base_0x1', options));
    assert.ok(a.inside([-3.4666667, 56.3333333, 1.5]), 'north-facing head');
    assert.ok(!north.inside([-3.4666667, -50.3333333, 1.5]), 'south-facing socket');
    const shellA = mesh(await render('tier_0x0', options));
    const shellB = mesh(await render('tier_1x0', options));
    const wallY = 51.7333333; // Inverted front wall center relative to cell.
    assert.ok(shellA.inside([65.5, wallY + 1, 30]), 'wall retaining head');
    assert.ok(!shellB.inside([-59.5, wallY + 1, 30]), 'wall mating socket');
    assert.ok(shellB.inside([-59.5, wallY + 1.5, 30]), 'wall outside socket intact');
    for (const join_clearance of [0.1, 0.2, 0.35]) {
        const coupon = mesh(await render('joint', { join_clearance }));
        assert.ok(coupon.inside([3, 1, 6]), 'wall-size head');
        assert.ok(!coupon.inside([27, 1, 6]), 'matching wall-size socket');
    }
});

test('default dovetails have zero clearance and automatic exports fit the assumed bed', async () => {
    const coupon = mesh(await render('joint'));
    for (const x of [0.3, 1.1, 2.2, 3.5])
        for (const y of [-1.3, -1.1, -0.8, 0, 0.8, 1.1, 1.3])
            assert.notEqual(coupon.inside([x, y, 6]), coupon.inside([x + 24, y, 6]),
                `male and female profiles meet without a gap at ${x},${y}`);
    const configuration = { horizontalPitch: 93, verticalUnits: 6, layers: 3,
        width: 500, length: 320, height: 150,
        greebles: true, mounting: 'tabs' };
    const parts = controlBoxExportParts(['base_MxN', 'tier_MxN']
        .map(token => ({ token, format: 'stl' })), configuration);
    assert.equal(parts.length, 18, 'automatic 3x2 grid, six pieces per tier/base');
    for (const { token } of parts.slice(0, 6)) {
        const m = mesh(await render(token, {
            ...configuration, mounting: '"tabs"',
        }));
        near(m.lo[2], 0);
        for (const axis of [0, 1])
            assert.ok(m.lo[axis] >= -110 && m.hi[axis] <= 110,
                `${token} fits the assumed 220mm bed`);
    }
});

test('optional greebles and bottom mounts preserve tier walls and rail/driver access', async () => {
    const tabs = mesh(await render('assembly', { mounting: '"tabs"', greebles: true }));
    near(size(tabs)[0], 212.4);
    near(size(tabs)[1], 166);
    near(tabs.lo[2], 0);
    for (const x of [-52.5, 52.5]) for (const y of [-79, 79]) {
        assert.ok(tabs.inside([x + 5, y, 1.5]), 'bottom tab bearing material');
        assert.ok(!tabs.inside([x, y, 1.5]), 'vertical tab screw bore');
        assert.ok(!tabs.inside([x + 5, y, 9]), 'no side mounting lug');
    }
    assert.ok(tabs.inside([105.3, -63, 41]), 'beveled armor frame');
    assert.ok(tabs.inside([105.8, 0, 41]), 'single raised inset armor plate');
    assert.ok(!tabs.inside([105.3, 41, 41]), 'diagonal cosmetic louver');
    assert.ok(tabs.inside([104, 41, 41]), 'louver does not pierce the wall');
    assert.ok(tabs.inside([0, 75.8, 41]), 'rear face has an armor plate');
    assert.ok(!tabs.inside([93.94, 61.175, 105]), 'driver still clear');
    const keys = mesh(await render('assembly', { mounting: '"keyslots"' }));
    for (const x of [-52.5, 52.5]) for (const y of [-25, 25]) {
        assert.ok(!keys.inside([x, y, 1.5]), 'bottom keyhole head entry');
        assert.ok(!keys.inside([x, y + 8, 1.5]), 'bottom keyhole stem');
        assert.ok(keys.inside([x + 3, y + 8, 1.5]), 'stem retains screw head');
        assert.ok(keys.inside([x + 5, y, 1.5]), 'floor beside keyhole remains');
    }
    assert.ok(keys.inside([52.5, 73.4, 83]), 'rear tier wall has no keyholes');
    const tierTabs = mesh(await render('tier', { mounting: '"tabs"' }));
    near(size(tierTabs)[1], 150);
    const short = mesh(await render('assembly', { height: 63, mounting: '"keyslots"' }));
    assert.ok(!short.inside([52.5, 25, 1.5]), 'short box also mounts through its floor');
    const compact = mesh(await render('assembly', {
        width: 145, length: 101, height: 63, mounting: '"keyslots"',
    }));
    for (const x of [-36.25, 36.25]) for (const y of [-101 / 6, 101 / 6]) {
        assert.ok(!compact.inside([x, y + 8, 1.5]), 'compact stem remains open');
        for (const dy of [-3, 0, 3])
            assert.ok(!compact.inside([x, y + 8 + dy, 6]),
                'screw head clears base rail at the locked position');
    }
});

test('one armor panel spans each face and follows the full tier height', async () => {
    const m = mesh(await render('assembly', { height: 106.89, greebles: true }));
    // One tall tier: the old 30mm-high repeated band left both heights bare.
    for (const z of [30, 95]) {
        for (const y of [-30, -10, 0])
            assert.ok(m.inside([105.8, y, z]), `continuous side plate at ${y},${z}`);
        for (const x of [-60, 0, 40])
            assert.ok(m.inside([x, -75.8, z]), 'continuous full-height front plate');
        assert.ok(m.inside([0, 75.8, z]), 'rear plate follows full tier height');
    }
    for (const z of [19, 105.5])
        assert.ok(!m.inside([105.3, 0, z]), 'tier seam remains free of relief');
    assert.ok(!m.inside([105.3, 41, 62.445]), 'one louver group near the panel end');
});

test('base greebles cover all four walls without obstructing the floor or rear panel seats', async () => {
    const base = mesh(await render('makerpanel', { greebles: true, bed_size: 240 }));
    near(base.lo[2], 0);
    near(base.hi[2], 18);
    for (const sign of [-1, 1]) {
        assert.ok(base.inside([sign * 105.8, 0, 10.5]), 'base side armor');
        assert.ok(base.inside([0, sign * 75.8, 10.5]), 'base front/rear armor');
        assert.ok(!base.inside([sign * 105.3, 0, 1.5]), 'floor footprint unchanged');
    }
    const rear = mesh(await render('assembly', { power_panel: true, greebles: true }));
    assert.ok(rear.inside([0, 75.8, 74.9]), 'rear upper tier is decorated');
    assert.ok(rear.inside([105.8, 0, 21.4]), 'taller power-panel base is decorated');
    assert.ok(rear.inside([-93, 75.3, 21.4]), 'rear base armor beside panel keepout');
    for (const x of [-80.1, -72, 0, 72, 80.1])
        for (const y of [74, 75.3, 75.8])
            assert.ok(!rear.inside([x, y, 21.4]), 'recess and exterior seating access clear');
    assert.ok(rear.inside([72, 66.5, 21.4]), 'opposing pilot web preserved');
    assert.ok(!rear.inside([91.44, 61.175, 70]), 'driver path remains clear');
});

test('greeble themes render distinct relief within the existing print and rear-panel envelopes', async () => {
    const signatures = new Set();
    for (const style of ['cyberpunk', 'spaceship', 'aircraft', 'steampunk']) {
        const m = mesh(await render('assembly', {
            greebles: true, greeble_style: JSON.stringify(style), power_panel: true,
        }));
        near(m.lo[2], 0);
        near(m.hi[2], 110);
        assert.ok(size(m)[0] <= 212.401 && size(m)[1] <= 152.401, style);
        const signature = [21.4, 74.9].map(center => [75.45, 75.9].flatMap(y =>
            [-7, -3, 0, 3, 7].flatMap(dz =>
                [-48, -31, -18, -7, 0, 7, 18, 31, 48].map(x => m.inside([x, -y, center + dz])))));
        assert.ok(signature.every(face => face.includes(true)), `${style} decorates both base and tier`);
        signatures.add(JSON.stringify(signature));
        for (const x of [-80, 0, 80])
            assert.ok(!m.inside([x, 75.45, 21.4]), `${style} preserves rear-panel seating`);
    }
    assert.equal(signatures.size, 4,
        'Each theme produces a different relief pattern');
    const plain = mesh(await render('assembly', {
        greeble_style: '"spaceship"', greebles: false,
    }));
    size(plain).forEach((v, i) => near(v, [210, 150, 110][i]));
});

test('None leaves smooth walls and removes the relief allowance from both tile planners', async () => {
    const config = { width: 210, bed_size: 221, greebles: true, greeble_style: 'none' };
    const part = { token: 'base_MxN', format: 'stl' };
    const tiles = controlBoxExportParts([part], config);
    assert.deepEqual(tiles.map(tile => tile.token), ['base_0x0']);
    assert.deepEqual(controlBoxExportParts([part], { ...config,
        greeble_style: 'cyberpunk' })
        .map(tile => tile.token), ['base_0x0', 'base_1x0']);
    const tile = mesh(await render('base_0x0', { ...config, greeble_style: '"none"' }));
    size(tile).forEach((v, i) => near(v, [210, 150, 18][i]));
});

test('subtle corner rounding is continuous through the floor, walls and collars', async () => {
    const rounded = mesh(await render('assembly'));
    const square = mesh(await render('assembly', { corner_radius: 0 }));
    for (const z of [1.5, 10, 17, 30, 63, 85, 109]) {
        assert.ok(!rounded.inside([104.8, 74.8, z]), `rounded outer corner at ${z}`);
        assert.ok(square.inside([104.8, 74.8, z]), `square option at ${z}`);
        assert.ok(rounded.inside([104, 74, z]), `corner wall retained at ${z}`);
    }
    size(rounded).forEach((value, i) => near(value, size(square)[i]));
    const compact = mesh(await render('assembly', {
        width: 145, length: 101, height: 63, corner_radius: 3, greebles: true,
    }));
    near(compact.hi[2], 63);
    assert.ok(compact.inside([71.5, 0, 25]), 'compact decorated wall remains solid');
});

test('MxN templates match concrete tokens and host probes terminate with empty geometry', async () => {
    const options = { width: 300, length: 200, bed_size: 180 };
    const template = mesh(await render('tier_MxN', { ...options, tile_x: 1, tile_y: 1 }));
    const concrete = mesh(await render('tier_1x1', options));
    for (const k of [0, 1, 2]) {
        near(template.lo[k], concrete.lo[k]);
        near(template.hi[k], concrete.hi[k]);
    }
    for (const part of ['base_2x0', 'tier_0x2', 'tier_1x1']) {
        const result = await render(part, {
            width: 500, length: 320, bed_size: 180,
            split_columns: part === 'base_2x0' ? 0 : 4, split_rows: 3,
            ...(part === 'base_2x0' ? { width: 190, length: 150, split_rows: 0 } : {}),
            ...(part === 'tier_0x2' ? { split_rows: 2 } : {}),
        });

        assert.notEqual(result.status, 0, part);
        assert.match(result.logs.join('\n'), /top level object is empty/i);
        assert.doesNotMatch(result.logs.join('\n'), /Assertion.*failed/i);
    }
    const invalid = await render('tier_1xbad');
    assert.notEqual(invalid.status, 0);
    assert.match(invalid.logs.join('\n'), /Unknown part selector/);
});

test('shared SBC templates drill the box floor and mount panel at the cyberdeck hole centers', async () => {
    const mountEntry = 'examples/mount_panel/mount_panel.scad';
    const patterns = [
        { key: 'nano', xs: [-45, 45], ys: [-35, 35], diameter: 2.8 },
        { key: 'pi', xs: [-4, 54], ys: [-24.5, 24.5], diameter: 2.8 },
        { key: 'latte', xs: [-54, 54], ys: [-37, 37], diameter: 3.3 },
    ];
    for (const input of [entry, mountEntry]) {
        const all = mesh(await render('makerpanel',
            { sbc: '"all"', ...(input === mountEntry ? { mountType: '"sbc"' } : {}) }, input));
        near(all.lo[2], 0);
        for (const { xs, ys, diameter } of patterns)
            for (const x of xs) for (const y of ys) {
                for (const z of [0.2, 1.5, 2.8]) {
                    assert.ok(!all.inside([x, y, z]), `${input}: hole through plate`);
                    assert.ok(!all.inside([x + diameter * 0.4, y, z]), 'clearance diameter');
                }
                assert.ok(all.inside([x + diameter / 2 + 0.3, y, 1.5]),
                    'solid bearing material beside each hole');
            }
    }
    const pi = mesh(await render('makerpanel', { sbc: '"pi"' }));
    assert.ok(!pi.inside([54, 24.5, 1.5]), 'Pi common-edge alignment');
    assert.ok(pi.inside([45, 35, 1.5]), 'unselected Nano pattern stays solid');
    const plain = mesh(await render('makerpanel'));
    assert.ok(plain.inside([54, 24.5, 1.5]), 'box default remains unperforated');
    const tier = mesh(await render('tier', { sbc: '"all"' }));
    near(size(tier)[2], 47);
    const svg = await render('panel_2d', { mountType: '"sbc"', sbc: '"all"' }, mountEntry, 'svg');
    assert.equal(svg.status, 0, svg.logs.join('\n'));
    const paths = [...svg.data.toString().matchAll(/<path\b[^>]*\bd="([^"]+)"/g)];
    assert.equal(paths.flatMap(([, d]) => d.match(/\bM\b/g) || []).length, 17,
        'one outside perimeter, four rail bores and twelve SBC holes');
});

test('SBC patterns survive base MxN tiling and do not cut upper-tier walls', async () => {
    const options = { sbc: '"all"', split_columns: 2, split_rows: 1 };
    const right = mesh(await render('base_1x0', options));
    // Right cell center is X=52.5 in the assembled box.
    assert.ok(!right.inside([54 - 52.5, 24.5, 1.5]), 'Pi hole in its tile coordinates');
    assert.ok(!right.inside([45 - 52.5, 35, 1.5]), 'Nano hole in its tile coordinates');
    assert.ok(right.inside([54 - 52.5 + 2.5, 24.5, 1.5]), 'floor surrounding hole retained');
    assert.ok(size(right)[0] <= 220 && size(right)[1] <= 220);
    const tabs = mesh(await render('makerpanel', { sbc: '"all"', mounting: '"tabs"' }));
    assert.ok(!tabs.inside([52.5, 79, 1.5]), 'external tab screw remains open');
    assert.ok(!tabs.inside([54, 24.5, 1.5]), 'independent internal board mount');
});

test('invalid SBC keys, undersized bays, and bottom-keyslot conflicts fail explicitly', async () => {
    for (const [input, overrides, message] of [
        [entry, { sbc: '"missing"' }, /Unknown SBC pattern/],
        [entry, { sbc: '"all"', width: 145, length: 101 }, /does not fit the SBC bay/],
        [entry, { sbc: '"all"', mounting: '"keyslots"' }, /conflicts with a bottom keyslot/],
        ['examples/mount_panel/mount_panel.scad',
            { mountType: '"sbc"', sbc: '"pi"', sbc_hole_clearance: -0.1 }, /clearance/],
        ['examples/mount_panel/mount_panel.scad',
            { mountType: '"sbc"', sbc: '"latte"', horizontalPitch: 12, verticalUnits: 2 },
            /does not fit the SBC bay/],
    ]) {
        const result = await render('makerpanel', overrides, input);
        assert.notEqual(result.status, 0,
            `${input} must reject ${JSON.stringify(overrides)}\n${result.logs.join('\n')}`);
        assert.match(result.logs.join('\n'), message);
    }
});

test('cyberdeck rear interface has the universal opening, asymmetric twin recesses and opposing blind pilots', async () => {
    const result = await render('makerpanel', { power_panel: true });
    const base = mesh(result);
    near(base.hi[2], 39.8);
    near(base.lo[2], 0);
    assert.match(result.logs.join('\n'), /upper_tiers = 1, tier_interval = 70.2/);
    // Cyberdeck 160x30 frame: 132.75x26 opening, hardware center at Z=21.4.
    for (const x of [-60, 0, 60]) for (const z of [8.5, 21.4, 34.3])
        for (const y of [58.1, 66.5, 74.9])
            assert.ok(!base.inside([x, y, z]), 'open passage, no panel or connector inserts');
    for (const y of [58.5, 74]) {
        assert.ok(!base.inside([80.1, y, 21.4]), '0.2 mm per-side rebate clearance');
        assert.ok(base.inside([80.4, y, 21.4]), 'outer wall beside the rebate');
        assert.ok(!base.inside([72, y, 8.3]), 'asymmetric bottom trim plus fit');
        assert.ok(base.inside([72, y, 8.1]), 'bottom edge outside recess');
        assert.ok(!base.inside([72, y, 35]), 'asymmetric top trim plus fit');
        assert.ok(base.inside([72, y, 35.2]), 'top edge outside recess');
    }
    assert.ok(base.inside([81, 58.2, 25]), 'wall thickens inward to 17 mm');
    assert.ok(!base.inside([81, 57.8, 25]), 'no reinforcement beyond its intended thickness');
    for (const x of [-72, 72]) {
        for (const y of [60.2, 63, 65.9, 67.1, 70, 72.8])
            assert.ok(!base.inside([x, y, 21.4]), 'opposing 6 mm blind pilots');
        assert.ok(base.inside([x, 66.5, 21.4]), '1 mm web between opposing pilots');
        assert.ok(base.inside([x + 1.5, 66.5, 21.4]), 'screw land beside pilot');
    }
    assert.ok(base.inside([66.5, 66.5, 21.4]), 'passthrough half-width is 66.375');
    for (const x of [-60, 0, 60])
        assert.ok(!base.inside([x, 56, 38.8]), 'rear rail removed inward of the reinforced wall');
    for (const x of [-91.44, 91.44])
        assert.ok(base.inside([x, 67.5, 38.8]), 'rear corner joint pad retained');
    assert.ok(base.inside([20, -67.5, 38.8]), 'front rail remains');
    const assembly = mesh(await render('assembly', { power_panel: true }));
    near(assembly.hi[2], 110);
    assert.ok(assembly.inside([20, 67.5, 109]), 'upper-tier rear rail is unchanged');
    assert.ok(!assembly.inside([91.44, 61.175, 70]), 'rear column driver path remains open');
});

test('PowerPanel base and derived tier copies survive MxN export within the print bed', async () => {
    const options = { horizontalPitch: 38, verticalUnits: 3, layers: 2,
        power_panel: true, width: 210, length: 150, height: 110,
        bed_size: 120, split_columns: 0, split_rows: 0 };
    const parts = controlBoxExportParts(['base_MxN', 'tier_MxN']
        .map(token => ({ token, format: 'stl' })), {
        ...options, greebles: false, mounting: 'none',
    });
    assert.equal(parts.length, 8, 'four base pieces and four pieces for the one upper tier');
    for (const part of parts) {
        const m = mesh(await render(part.token, options));
        near(m.lo[2], 0);
        assert.ok(size(m)[0] <= 120 && size(m)[1] <= 120, part.name);
    }
    const backLeft = mesh(await render('base_0x1', options));
    assert.ok(!backLeft.inside([-19.5, 32.5, 21.4]), 'mounting pilot on the rear-left piece');
    assert.ok(backLeft.inside([-19.5, 29, 21.4]), 'pilot web on the same piece');
    const withSbc = mesh(await render('makerpanel',
        { power_panel: true, width: 210, sbc: '"all"', mounting: '"tabs"' }));
    assert.ok(!withSbc.inside([54, 24.5, 1.5]), 'SBC floor holes still work');
    assert.ok(!withSbc.inside([52.5, 79, 1.5]), 'external base tab hole still works');
});

test('PowerPanel enforces a wider clear pillar span and room for the taller base', async () => {
    for (const [options, message] of [
        [{ width: 190 }, /clear rear pillar span must exceed the 160mm cyberdeck rear panel/],
        [{ width: 210, height: 84.24 }, /base plus one full 1U tier/],
    ]) {
        const result = await render('makerpanel', { power_panel: true, ...options });
        assert.notEqual(result.status, 0);
        assert.match(result.logs.join('\n'), message);
    }
    const minimum = mesh(await render('assembly',
        { power_panel: true, width: 206, length: 101, height: 84.25 }));
    near(minimum.hi[2], 84.25);
    const plain = mesh(await render('makerpanel'));
    near(plain.hi[2], 18);
    assert.ok(plain.inside([0, 74, 10]), 'disabled option retains the original rear wall');
});

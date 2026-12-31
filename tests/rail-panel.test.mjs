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
    const components = () => {
        const parents = triangles.map((_, i) => i);
        const root = i => {
            while (parents[i] !== i) {
                parents[i] = parents[parents[i]];
                i = parents[i];
            }
            return i;
        };
        const vertices = new Map();
        triangles.forEach((triangle, i) => {
            for (const p of [triangle.a, triangle.b, triangle.c]) {
                const key = p.toArray().join(',');
                if (vertices.has(key)) parents[root(i)] = root(vertices.get(key));
                else vertices.set(key, i);
            }
        });
        return new Set(parents.map((_, i) => root(i))).size;
    };
    return { lo, hi, inside, components };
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
        { rackWidthInches: 0, horizontalPitch: 3 },
        { rackWidthInches: 0, horizontalPitch: 12.5 },
        { rackWidthInches: 0, horizontalPitch: 0, verticalUnits: 0 },
        { rackWidthInches: 0, verticalUnits: 0.25 },
        { verticalUnits: -1 }, { rackWidthInches: 12 },
    ]) {
        const result = await render(settings);
        assert.notEqual(result.status, 0);
        assert.match(result.logs.join('\n'), /ERROR: Assertion/);
    }
});

test('stock presets export only 11 mm-wide vertical adapter rails from 2U through 6U', async () => {
    const presets = JSON.parse(read('examples/rail_panel/RailPanel.json'));
    assert.equal(presets.fileFormatVersion, '1');
    assert.deepEqual(Object.keys(presets.parameterSets), ['2U', '3U', '4U', '5U', '6U']);
    for (const u of [2, 3, 4, 5, 6]) {
        const name = `${u}U`;
        const settings = presets.parameterSets[name];
        assert.deepEqual(settings, { rackWidthInches: 0,
            horizontalPitch: 0, verticalUnits: u, panelThickness: 3,
            part: 'rail_panel_2d' });
        const result = await render(settings, 'svg');
        assert.equal(result.status, 0, `${name}: ${result.logs.join('\n')}`);
        assert.ok(!result.logs.some(line => /WARNING:|ERROR:/i.test(line)),
            `${name}: ${result.logs.join('\n')}`);
        const viewBox = result.data.toString().match(/viewBox="([^"]+)"/)[1]
            .split(/\s+/).map(Number);
        near(viewBox[2], 12);
        near(viewBox[3], 2 * Math.ceil(u * 44.45 / 2));
    }
});

test('vertical single rails retain U length, end holes and standard slots', async () => {
    for (const verticalUnits of [1, 2, 3, 4, 5, 6]) {
        const height = verticalUnits * 44.45;
        const m = mesh(await render({ rackWidthInches: 0,
            horizontalPitch: 0, verticalUnits }));
        bounds(m, 11, height);
        for (const sign of [-1, 1]) {
            const y = sign * (height - 11)/2;
            assert.equal(m.inside(0, y), false, 'centered M3 end hole');
            assert.equal(m.inside(4, y), true, 'material beside end hole');
        }
        assert.equal(m.inside(0, 10), verticalUnits === 1,
            '1U is solid; longer rails have a standard slot at this point');
    }
});

test('narrow frames preserve four M3 holes and solid unslotted crossbars', async () => {
    for (const horizontalPitch of [4, 6, 8, 9]) {
        const width = horizontalPitch * 5.08, height = 2 * 44.45;
        const m = mesh(await render({ rackWidthInches: 0,
            horizontalPitch, verticalUnits: 2 }));
        bounds(m, width, height);
        for (const x of [-(width - 11)/2, (width - 11)/2])
            for (const y of [-(height - 11)/2, (height - 11)/2]) {
                assert.equal(m.inside(x, y), false, 'outer M3 hole');
                assert.equal(m.inside(x, y + 2.5), true, 'hole wall');
            }
        assert.equal(m.inside(0, (height - 11)/2), true, 'solid top bar');
        assert.equal(m.inside(0, -(height - 11)/2), true, 'solid bottom bar');
        assert.equal(m.inside(0, 0), horizontalPitch === 4,
            '4HP supports overlap; wider frames have an open center');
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

test('laser flanges have bend perforations, end reliefs and connected 1U breakaway bridges', async () => {
    for (const [rackWidthInches, verticalUnits, flangeDepth] of [
        [10, 1, 3], [19, 3, 5], [0, 1.5, 4], [0, 1, 5],
    ]) {
        const horizontalPitch = 12;
        const width = rackWidthInches ? rackWidthInches * 25.4 : horizontalPitch * 5.08;
        const height = verticalUnits * 44.45;
        const holeC2C = (rackWidthInches === 19 ? 18.312 : 9.312) * 25.4;
        const openingWidth = rackWidthInches ? holeC2C - 8 - 2 * 2.5 : width - 22;
        const rootY = (height - 11 - 6.9 - 2 * 2) / 2;
        const flangeWidth = openingWidth - 2;
        const span = 2 * (rootY - flangeDepth);
        const bridgeCount = Math.floor((flangeWidth - 6) / 44.45) + 1;
        const firstBridgeX = -(bridgeCount - 1) * 44.45 / 2;
        const m = mesh(await render({ rackWidthInches, verticalUnits,
            horizontalPitch, flangeDepth }));
        bounds(m, width, height);
        assert.equal(m.components(), 1, 'flanges and bridges must remain attached to the frame');
        for (let i = 0; i < bridgeCount; i++) {
            const x = firstBridgeX + i * 44.45;
            assert.equal(m.inside(x + 1, 0), true, '3 mm bridge body');
            assert.equal(m.inside(x + 1.6, 0), false);
            for (const side of [-1, 1]) {
                const y = side * (span / 2 - 0.5);
                assert.equal(m.inside(x + 0.25, y), true, 'neck connects to flange');
                assert.equal(m.inside(x + 0.7, y), false, 'neck is narrower than body');
                assert.equal(m.inside(x + 1.3, side * (span / 2 - 1.6)),
                    false, 'rounded bridge shoulder');
            }
            if (i + 1 < bridgeCount)
                assert.equal(m.inside(x + 44.45 / 2, 0), false, 'open space between bridges');
        }
        for (const side of [-1, 1]) {
            const x = firstBridgeX + 6;
            assert.equal(m.inside(x, side * (rootY - flangeDepth + 0.1)), true);
            assert.equal(m.inside(x, side * (rootY - flangeDepth - 0.3)), false);
            assert.equal(m.inside(openingWidth / 2 - 0.5, side * (rootY - 1)),
                false, 'end relief frees flange from side wall');
            const slotCount = Math.floor((flangeWidth - 1.5) / 6.5);
            const slotX = -(slotCount - 1) * 6.5 / 2;
            assert.equal(m.inside(slotX, side * (rootY + 0.1)), false,
                'bend slot cuts rail side');
            assert.equal(m.inside(slotX, side * (rootY - 0.1)), false,
                'bend slot cuts flange side');
            assert.equal(m.inside(slotX + 3.25, side * rootY), true,
                'uncut web retains flange');
        }
        const profile = await render({ rackWidthInches, verticalUnits,
            horizontalPitch, flangeDepth, part: 'rail_panel_2d' }, 'svg');
        assert.equal(profile.status, 0, profile.logs.join('\n'));
        assert.ok(!profile.logs.some(line => /WARNING:|ERROR:/i.test(line)));
        assert.match(profile.data.toString(), /<path\b/);
    }
});

test('fabrication aids can be disabled and never affect sub-1U rails', async () => {
    for (const verticalUnits of [0, 0.5]) {
        const enabled = await render({ verticalUnits });
        const disabled = await render({ verticalUnits, innerFlanges: false,
            breakawayTabs: false });
        mesh(enabled);
        mesh(disabled);
        assert.deepEqual(enabled.data, disabled.data);
    }
    const noBridges = mesh(await render({ breakawayTabs: false }));
    assert.equal(noBridges.inside(0, 8), true, 'flange retained');
    assert.equal(noBridges.inside(0, 0), false, 'bridge removed');
    assert.equal(noBridges.components(), 1);
    const plain = mesh(await render({ innerFlanges: false, breakawayTabs: false }));
    assert.equal(plain.inside(0, 8), false, 'original opening restored');
    assert.equal(plain.inside(0, 11.375), true, 'no bend slots in original rail');
    for (const flangeDepth of [2.9, 5.1]) {
        const result = await render({ flangeDepth });
        assert.notEqual(result.status, 0);
        assert.match(result.logs.join('\n'), /Flange depth must be between 3 and 5 mm/);
    }
});

test('breakaway bridges connect directly to rails when inner flanges are disabled', async () => {
    for (const [rackWidthInches, verticalUnits] of [[10, 1], [19, 2], [0, 1.5]]) {
        const horizontalPitch = 12;
        const width = rackWidthInches ? rackWidthInches * 25.4 : horizontalPitch * 5.08;
        const height = verticalUnits * 44.45;
        const openingWidth = rackWidthInches
            ? (rackWidthInches === 19 ? 18.312 : 9.312) * 25.4 - 13
            : width - 22;
        const rootY = (height - 11 - 6.9 - 4) / 2;
        const bridgeCount = Math.floor((openingWidth - 2 - 6) / 44.45) + 1;
        const firstBridgeX = -(bridgeCount - 1) * 44.45 / 2;
        const settings = { rackWidthInches, verticalUnits, horizontalPitch,
            innerFlanges: false, breakawayTabs: true, flangeDepth: 0 };
        const m = mesh(await render(settings));
        bounds(m, width, height);
        assert.equal(m.components(), 1, 'bridges attach to both rails without flanges');
        for (let i = 0; i < bridgeCount; i++) {
            const x = firstBridgeX + i * 44.45;
            assert.equal(m.inside(x + 1, 0), true);
            for (const side of [-1, 1]) {
                assert.equal(m.inside(x + 0.25, side * (rootY - 0.5)), true,
                    'neck extends to rail edge rather than stopping at former flange');
                assert.equal(m.inside(x + 0.7, side * (rootY - 0.5)), false,
                    'neck remains narrow');
                assert.equal(m.inside(x + 6, side * (rootY - 1)), false,
                    'no flange material between bridges');
                assert.equal(m.inside(x + 6, side * (rootY + 0.1)), true,
                    'rail has no bend perforations');
            }
        }
        const profile = await render({ ...settings, part: 'rail_panel_2d' }, 'svg');
        assert.equal(profile.status, 0, profile.logs.join('\n'));
        assert.ok(!profile.logs.some(line => /WARNING:|ERROR:/i.test(line)));
        assert.match(profile.data.toString(), /<path\b/);
    }
});

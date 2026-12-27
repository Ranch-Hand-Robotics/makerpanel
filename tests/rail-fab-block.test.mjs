import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createOpenSCAD } from 'openscad-wasm-prebuilt';
import { Ray, Triangle, Vector3 } from 'three';

const entry = 'tools/rail_fab_block/RailFabBlock.scad';
const files = [entry, 'makerpanel/common.scad', 'makerpanel/rack.scad',
    'makerpanel/rails.scad', 'makerpanel/joints.scad'];
const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

async function render(settings = {}, geometry) {
    const logs = [];
    const rt = (await createOpenSCAD({ noInitialRun: true,
        print: s => logs.push(s), printErr: s => logs.push(s) })).getInstance();
    for (const file of files) {
        rt.FS.mkdirTree(`/${file.slice(0, file.lastIndexOf('/'))}`);
        const source = read(file);
        rt.FS.writeFile(`/${file}`, file === entry && geometry
            ? source.replace('fab_validate() fab_dispatch();',
                `fab_validate() { ${geometry} }`) : source);
    }
    rt.FS.chdir('/');
    const status = rt.callMain(['-o', '/fab.stl', '--backend=Manifold',
        '--export-format=binstl', ...Object.entries(settings).flatMap(([k, v]) =>
            ['-D', `${k}=${JSON.stringify(v)}`]), `/${entry}`]);
    return { status, logs, data: status ? null : Buffer.from(rt.FS.readFile('/fab.stl')) };
}

function mesh(result) {
    assert.equal(result.status, 0, result.logs.join('\n'));
    assert.ok(!result.logs.some(s => /WARNING:|ERROR:/i.test(s)), result.logs.join('\n'));
    const b = result.data;
    const count = b.readUInt32LE(80);
    assert.ok(count > 0);
    assert.equal(b.length, 84 + 50 * count);
    const lo = [Infinity, Infinity, Infinity], hi = lo.map(x => -x);
    const triangles = Array.from({ length: count }, (_, i) =>
        new Triangle(...[0, 1, 2].map(j => {
            const p = [0, 1, 2].map(k => b.readFloatLE(84 + 50 * i + 12 + j * 12 + k * 4));
            p.forEach((v, k) => {
                lo[k] = Math.min(lo[k], v);
                hi[k] = Math.max(hi[k], v);
            });
            return new Vector3(...p);
        })));
    const inside = p => {
        const ray = new Ray(new Vector3(...p), new Vector3(0.0013, 0.0021, 1).normalize());
        const hits = triangles.flatMap(t => {
            const hit = ray.intersectTriangle(t.a, t.b, t.c, false, new Vector3());
            return hit ? [hit.distanceTo(ray.origin)] : [];
        }).sort((a, b) => a - b);
        return hits.filter((v, i) => i === 0 || v - hits[i - 1] > 1e-5).length % 2 === 1;
    };
    const parents = triangles.map((_, i) => i);
    const root = i => {
        while (parents[i] !== i) {
            parents[i] = parents[parents[i]];
            i = parents[i];
        }
        return i;
    };
    const vertices = new Map();
    triangles.forEach((t, i) => {
        for (const p of [t.a, t.b, t.c]) {
            const key = p.toArray().join(',');
            if (vertices.has(key)) parents[root(i)] = root(vertices.get(key));
            else vertices.set(key, i);
        }
    });
    return { lo, hi, inside, components: new Set(parents.map((_, i) => root(i))).size };
}

const near = (a, b) => assert.ok(Math.abs(a - b) < 0.001, `${a} != ${b}`);
function empty(result) {
    assert.notEqual(result.status, 0, 'expected no geometry');
    assert.match(result.logs.join('\n'), /Current top level object is empty/);
    assert.ok(!result.logs.some(s => /WARNING:|ERROR:/i.test(s)), result.logs.join('\n'));
}

test('die shoulder, clamp relief and punch land fit both rack widths and sheet gauges', async () => {
    for (const [rackWidthInches, sheetThickness, verticalUnits, flangeDepth] of [
        [10, 3, 1, 4], [19, 1.5, 1.5, 4], [10, 1, 1, 3], [19, 3, 1, 5],
    ]) {
        const settings = { rackWidthInches, sheetThickness, verticalUnits, flangeDepth };
        const width = rackWidthInches * 25.4, height = verticalUnits * 44.45;
        const b = (height - 11 - 6.9 - 4) / 2;
        const row = (height - 11) / 2;
        const holeC2C = (rackWidthInches === 19 ? 18.312 : 9.312) * 25.4;
        const openingWidth = holeC2C - 13;
        const slotCount = Math.floor((openingWidth - 3) / (29.21 + 3));
        const slotWidth = (openingWidth - 6 - (slotCount - 1) * 3) / slotCount;
        const pinX = -openingWidth / 2 + 3 + slotWidth / 2;
        const base = mesh(await render(settings, 'fab_base();'));
        near(base.hi[0] - base.lo[0], width);
        near(base.hi[1] - base.lo[1], height);
        assert.equal(base.components, 1);
        for (const side of [-1, 1]) {
            assert.equal(base.inside([0, side * (b - 0.5 - 0.05), 8]), false);
            assert.equal(base.inside([0, side * (b - 0.5 + 0.05), 8]), true);
            assert.equal(base.inside([0, side * (b - 0.05), 15.999]), false,
                'shoulder rounds away at the bend-line tangent');
            assert.equal(base.inside([0, side * (b + 0.05), 15.999]), true);
            assert.equal(base.inside([pinX, side * row, 15]), false, 'blind receiver');
            assert.equal(base.inside([pinX, side * row, 9.3]), true, 'receiver has a floor');
        }
        const upper = mesh(await render(settings, 'fab_upper();'));
        near(upper.lo[2], -sheetThickness - 6);
        assert.equal(upper.components, 1, 'pointed dowels connect to upper frame');
        for (const side of [-1, 1]) {
            assert.equal(upper.inside([0, side * (b - 0.2), 0.4]), false,
                'relief leaves flat flange free');
            assert.equal(upper.inside([0, side * (b - 0.2), 1]), true,
                'upper lip provides punch guidance above relief');
            assert.equal(upper.inside([0, side * (b + 0.1), 0.4]), true, 'rail is clamped');
            assert.equal(upper.inside([pinX, side * row, -sheetThickness / 2]), true);
        }
        const center = mesh(await render(settings, 'fab_center();'));
        const half = b - 0.5 - sheetThickness - 0.15;
        assert.equal(center.components, 1);
        assert.equal(center.inside([0, half - 0.2, 0.1]), false, 'narrow taper entry');
        assert.equal(center.inside([0, half - 0.05, 2.1]), true, 'parallel finishing land');
        assert.equal(center.inside([0, half + 0.05, 2.1]), false);
        near((b - 0.5) - half, sheetThickness + 0.15);
        for (const x of [-holeC2C / 2, holeC2C / 2])
            assert.equal(base.inside([x, -height / 2 + 6.35, 8]), false, 'matching EIA slot');
    }
});

test('dowels clear actual rail slots and receivers; punch clears both frames through its stroke', async () => {
    for (const rackWidthInches of [10, 19]) {
        empty(await render({ rackWidthInches }, `
            union() {
                intersection() {
                    fab_base();
                    translate([0, 0, baseThickness + sheetThickness]) fab_upper();
                }
                intersection() {
                    translate([0, 0, baseThickness + sheetThickness]) fab_upper();
                    translate([0, 0, baseThickness])
                        linear_extrude(sheetThickness)
                            rack_faceplate_2d(verticalUnits, fab_width(),
                                rack_mount_c2c_mm(rackWidthInches),
                                rack_center_clearance_mm(rackWidthInches));
                }
                for (p = [0, 0.25, 0.5, 0.75, 1])
                    intersection() {
                        translate([0, 0, baseThickness + sheetThickness + upperThickness
                            - fab_stem_height() + (1 - p) * (fab_stem_height() + 1)])
                            fab_center();
                        union() {
                            fab_base();
                            translate([0, 0, baseThickness + sheetThickness]) fab_upper();
                        }
                    }
            }`));
    }
});

test('MxN probing exports every connected Z=0 piece and terminates each row and array', async () => {
    for (const [rackWidthInches, sections, frameRows] of [
        [19, 0, [1, 2, 1]], [10, 2, [1, 1]], [10, 0, [1]],
    ]) {
        for (const kind of ['base', 'upper', 'center']) {
            const rows = kind === 'center' ? frameRows.map(() => 1) : frameRows;
            const exported = [];
            const bed = frameRows.length === 1 ? 256 : 220;
            for (let m = 0; m <= 3; m++) {
                let count = 0;
                for (let n = 0; n <= 2; n++) {
                    const part = `${kind}_${m}x${n}`;
                    const result = await render({ rackWidthInches, sections,
                        printBedLength: bed, part });
                    if (result.status !== 0) {
                        empty(result);
                        break;
                    }
                    assert.ok(m < rows.length && n < rows[m], `unexpected export: ${part}`);
                    const piece = mesh(result);
                    near(piece.lo[2], 0);
                    assert.equal(piece.components, 1, part);
                    const maxLength = rackWidthInches === 19 ? 166.867
                        : frameRows.length === 1 ? 254 : 133;
                    assert.ok(piece.hi[0] - piece.lo[0] <= maxLength + 0.001);
                    assert.ok(piece.hi[1] - piece.lo[1] <= bed);
                    if (kind !== 'center' && m < rows.length - 1)
                        near(piece.hi[0], rackWidthInches * 25.4 / rows.length / 2 + 6);
                    exported.push(part);
                    count++;
                }
                if (count === 0) break;
            }
            assert.deepEqual(exported, rows.flatMap((bars, m) =>
                Array.from({ length: bars }, (_, n) => `${kind}_${m}x${n}`)));
        }
    }
    for (const part of ['base', 'upper', 'center']) {
        const m = mesh(await render({ part }));
        near(m.lo[2], 0);
        assert.equal(m.components, 1);
    }
});

test('MxN templates show all print pieces while distant concrete probes stay empty', async () => {
    for (const kind of ['base', 'upper', 'center']) {
        const layout = mesh(await render({ rackWidthInches: 19, part: `${kind}_MxN` }));
        near(layout.lo[2], 0);
        assert.equal(layout.components, kind === 'center' ? 3 : 4);
        empty(await render({ rackWidthInches: 19, part: `${kind}_10x0` }));
        empty(await render({ rackWidthInches: 19, part: `${kind}_0x10` }));
    }
});

test('adjacent dovetails do not collide and the stop sends the straight land below the flange', async () => {
    empty(await render({ rackWidthInches: 19 }, `
        union() {
            for (kind = ["base", "upper", "center"], i = [0:1])
                intersection() {
                    union() {
                        fab_section(kind, i);
                        if (kind != "center" && fab_middle(i)) fab_section(kind, i, 1);
                    }
                    union() {
                        fab_section(kind, i + 1);
                        if (kind != "center" && fab_middle(i + 1)) fab_section(kind, i + 1, 1);
                    }
                }
        }`));
    const m = mesh(await render({ pressPosition: 1 }, `
        translate([0, 0, baseThickness + sheetThickness + upperThickness
            - fab_stem_height()]) fab_center();`));
    assert.ok(m.lo[2] + 2 < 16 - 4, 'parallel land passes below the flange, not just its taper');
    assert.ok(m.lo[2] > 2, 'punch stays above the supported underside');
    near(m.hi[2], 16 + 3 + 14 + 5);
});

test('nonfunctional fits, undersized beds and invalid piece selections fail explicitly', async () => {
    for (const [settings, message] of [
        [{ rackWidthInches: 12 }, /10-inch or 19-inch/],
        [{ verticalUnits: 0.5 }, /1U to 4U/],
        [{ flangeDepth: 3 }, /Punch would miss the flange/],
        [{ bendRadius: 1 }, /Punch would miss the flange/],
        [{ sheetThickness: 0 }, /Measure sheet thickness/],
        [{ printBedLength: 220 }, /Section exceeds the print bed/],
        [{ dovetailClearance: 0 }, /Dovetail clearance/],
        ...['base_1xbad', 'base_-1x0', 'upper_1xx0', 'center_0x', 'base_piece']
            .map(part => [{ part }, /Unknown part selector/]),
    ]) {
        const result = await render(settings);
        assert.notEqual(result.status, 0);
        assert.match(result.logs.join('\n'), message);
        assert.match(result.logs.join('\n'), /ERROR: Assertion/);
    }
});

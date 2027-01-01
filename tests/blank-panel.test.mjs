// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createOpenSCAD } from 'openscad-wasm-prebuilt';
import { Ray, Triangle, Vector3 } from 'three';

const entry = 'examples/blank_panel/blank_panel.scad';
const presets = 'examples/blank_panel/blank_panel.json';
const read = file => readFileSync(new URL(`../${file}`, import.meta.url));

async function render(preset, part = 'makerpanel') {
    const logs = [];
    const runtime = (await createOpenSCAD({
        noInitialRun: true,
        print: line => logs.push(line),
        printErr: line => logs.push(line),
    })).getInstance();
    for (const file of [entry, presets, 'makerpanel/common.scad',
        'makerpanel/panel.scad', 'makerpanel/rails.scad']) {
        runtime.FS.mkdirTree(`/${file.slice(0, file.lastIndexOf('/'))}`);
        runtime.FS.writeFile(`/${file}`, read(file));
    }
    runtime.FS.chdir('/');
    const format = part === 'panel_2d' ? 'svg' : 'stl';
    const output = `/blank.${format}`;
    const status = runtime.callMain([
        '-o', output, '--backend=Manifold',
        ...(format === 'stl' ? ['--export-format=binstl'] : []),
        '-p', `/${presets}`, '-P', preset, '-D', `part="${part}"`,
        `/${entry}`,
    ]);
    assert.equal(status, 0, logs.join('\n'));
    assert.doesNotMatch(logs.join('\n'), /WARNING:|ERROR:/i);
    return Buffer.from(runtime.FS.readFile(output));
}

function mesh(bytes) {
    const count = bytes.readUInt32LE(80);
    assert.ok(count > 0);
    assert.equal(bytes.length, 84 + count * 50);
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    const triangles = [];
    for (let i = 0; i < count; i++) {
        const vertices = [0, 1, 2].map(j => {
            const point = [0, 1, 2].map(k =>
                bytes.readFloatLE(84 + i * 50 + 12 + j * 12 + k * 4));
            point.forEach((value, k) => {
                lo[k] = Math.min(lo[k], value);
                hi[k] = Math.max(hi[k], value);
            });
            return new Vector3(...point);
        });
        triangles.push(new Triangle(...vertices));
    }
    return {
        lo, hi,
        solidAt(x, y) {
            const ray = new Ray(new Vector3(x, y, -1), new Vector3(0, 0, 1));
            return triangles.some(triangle => ray.intersectTriangle(
                triangle.a, triangle.b, triangle.c, false, new Vector3()));
        },
    };
}

const near = (actual, expected) =>
    assert.ok(Math.abs(actual - expected) < 0.0001,
        `${actual} != ${expected}`);

for (const [preset, width, height] of [
    ['1Ux9HP', 45.72, 44.45],
    ['2Ux18HP', 91.44, 88.9],
    ['3Ux27HP', 137.16, 133.35],
    ['4Ux36HP', 182.88, 177.8],
]) {
    test(`${preset} renders the requested size with open mounting holes`,
        async () => {
            const panel = mesh(await render(preset));
            [width, height, 3].forEach((size, axis) => {
                near(panel.hi[axis] - panel.lo[axis], size);
                near(panel.lo[axis], axis === 2 ? 0 : -size / 2);
            });
            assert.ok(panel.solidAt(0, 0), 'blank center stays solid');
            for (const sx of [-1, 1]) {
                for (const sy of [-1, 1]) {
                    const x = sx * (width - 11) / 2;
                    const y = sy * (height - 11) / 2;
                    assert.ok(!panel.solidAt(x, y), 'mount stays open');
                    assert.ok(panel.solidAt(x - sx * 2.5, y),
                        'material remains beside each mount');
                }
            }
        });
}

test('panel_2d exports a blank SVG with only the four mounting holes',
    async () => {
        const svg = (await render('1Ux9HP', 'panel_2d')).toString('utf8');
        assert.match(svg, /<svg\b/);
        const profile = svg.match(/<path\b[^>]*\bd="([^"]+)"/);
        assert.ok(profile, 'laser profile exists');
        assert.equal((profile[1].match(/M/g) || []).length, 5);
    });

test('cutting SVGs contain only full-size outside and mounting contours',
    async () => {
        const { default: sharp } = await import('sharp');
        const profiles = JSON.parse(read(presets)).parameterSets;
        const attributes = tag => Object.fromEntries(
            [...tag.matchAll(/([\w-]+)="([^"]*)"/g)]
                .map(([, key, value]) => [key, value]));
        for (const [name, profile] of Object.entries(profiles)) {
            const bytes = read(`examples/blank_panel/${name}_cut.svg`);
            const svg = bytes.toString('utf8');
            const width = profile.horizontalPitch * 5.08;
            const height = profile.verticalUnits * 44.45;
            const root = attributes(svg.match(/<svg\b[^>]*>/)[0]);
            near(Number(root.width.replace('mm', '')), width);
            near(Number(root.height.replace('mm', '')), height);
            const viewBox = root.viewBox.split(/\s+/).map(Number);
            [0, 0, width, height].forEach((value, i) =>
                near(viewBox[i], value));
            const tags = [...svg.matchAll(/<([a-z][\w-]*)\b/g)]
                .map(match => match[1]);
            assert.deepEqual(tags, [
                'svg', 'title', 'desc', 'g', 'rect',
                'circle', 'circle', 'circle', 'circle',
            ], `${name}: five closed cutting contours, no artwork`);
            const outside = attributes(svg.match(/<rect\b[^>]*>/)[0]);
            near(Number(outside.x), 0);
            near(Number(outside.y), 0);
            near(Number(outside.width), width);
            near(Number(outside.height), height);
            const holes = [...svg.matchAll(/<circle\b[^>]*>/g)];
            const centers = [5.5, width - 5.5].flatMap(x =>
                [5.5, height - 5.5].map(y => [x, y]));
            for (const [i, hole] of holes.entries()) {
                const circle = attributes(hole[0]);
                near(Number(circle.cx), centers[i][0]);
                near(Number(circle.cy), centers[i][1]);
                near(Number(circle.r), 1.75);
            }
            const cut = attributes(svg.match(/<g\b[^>]*>/)[0]);
            assert.equal(cut.fill, 'none', `${name}: vector-only cut layer`);
            const { data, info } = await sharp(bytes, { density: 254 })
                .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
            assert.ok(data.some((value, i) => i % 4 === 3 && value > 0),
                `${name}: cutting contours render`);
            const center = (Math.floor(info.height / 2) * info.width +
                Math.floor(info.width / 2)) * 4 + 3;
            assert.equal(data[center], 0, `${name}: unfilled panel center`);
        }
    });

test('demonstration SVGs match presets and mark actual mounting holes',
    async () => {
        const { default: sharp } = await import('sharp');
        const profiles = JSON.parse(read(presets)).parameterSets;
        for (const [name, profile] of Object.entries(profiles)) {
            const bytes = read(`examples/blank_panel/${name}.svg`);
            const svg = bytes.toString('utf8');
            const width = profile.horizontalPitch * 5.08;
            const height = profile.verticalUnits * 44.45;
            const dimensions = svg.match(
                /width="([\d.]+)mm"\s+height="([\d.]+)mm"/);
            assert.ok(dimensions, `${name}: physical canvas dimensions`);
            near(Number(dimensions[1]), width);
            near(Number(dimensions[2]), height);
            const rules = [...svg.matchAll(/stroke-width="([\d.]+)"/g)];
            assert.ok(rules.length > 0, `${name}: visible linework`);
            for (const rule of rules) {
                assert.ok(Number(rule[1]) * width / 180 >= 0.45,
                    `${name}: rules must print at least 0.45 mm wide`);
            }
            const axisValues = [
                ['width', width, `${profile.horizontalPitch} HP`],
                ['height', height, `${profile.verticalUnits} U`],
            ];
            const outline = svg.match(/<rect\b[^>]*id="panel-outline"[^>]*>/);
            assert.ok(outline, `${name}: proportional panel diagram`);
            const attribute = (tag, key) => {
                const match = tag.match(new RegExp(
                    `(?:^|\\s)${key}="([^"]+)"`));
                assert.ok(match, `${name}: missing ${key}`);
                return Number(match[1]);
            };
            const diagramWidth = attribute(outline[0], 'width');
            const diagramHeight = attribute(outline[0], 'height');
            near(diagramWidth / diagramHeight, width / height);
            const targets = svg.match(
                /<g\s+id="mounting-targets"[\s\S]*?<\/g>/);
            assert.ok(targets, `${name}: actual mounting targets`);
            near(attribute(targets[0], 'stroke-width') * width / 180, 0.5);
            const holes = [...targets[0].matchAll(/<circle\b[^>]*>/g)];
            const crossPattern = new RegExp(
                'M([\\d.]+)\\s+([\\d.]+)H([\\d.]+)\\s+' +
                'M([\\d.]+)\\s+([\\d.]+)V([\\d.]+)', 'g');
            const crosses = [...targets[0].matchAll(crossPattern)];
            assert.equal(holes.length, 4, `${name}: four actual holes`);
            assert.equal(crosses.length, 4, `${name}: four crosshairs`);
            const centers = [5.5, width - 5.5].flatMap(x =>
                [5.5, height - 5.5].map(y => [x, y]));
            for (const [i, hole] of holes.entries()) {
                const cx = attribute(hole[0], 'cx') * width / 180;
                const cy = attribute(hole[0], 'cy') * height / 175;
                near(cx, centers[i][0]);
                near(cy, centers[i][1]);
                near(attribute(hole[0], 'r') * width / 180, 1.75);
                const [x1, y, x2, x, y1, y2] = crosses[i].slice(1)
                    .map(value => Number(value) * width / 180);
                near((x1 + x2) / 2, cx);
                near(x, cx);
                near((y1 + y2) / 2, cy);
                near(y, cy);
                near(x2 - x1, 5.5);
                near(y2 - y1, 5.5);
            }
            const cut = svg.match(/<path\s+id="cut-outline"[^>]*\/>/);
            assert.ok(cut, `${name}: full-size cutting guide`);
            assert.match(cut[0], /d="M0 0H180V175H0Z"/);
            near(attribute(cut[0], 'stroke-width') * width / 180 / 2, 0.5);
            const targetInk = targets[0].match(/\bstroke="(#[\da-f]+)"/i)[1];
            assert.ok(cut[0].includes(`stroke="${targetInk}"`));
            assert.match(svg, new RegExp(
                `id="dimension-width"[^>]*stroke="${targetInk}"`));
            for (const [axis, size, units] of axisValues) {
                const label = `${units} / ${size.toFixed(2)} mm / ` +
                    `${(size / 25.4).toFixed(3)} in`;
                const dimension = svg.match(new RegExp(
                    `<g\\s+id="dimension-${axis}"[\\s\\S]*?</g>`));
                assert.ok(dimension, `${name}: ${axis} dimension`);
                assert.ok(dimension[0].includes(`aria-label="${
                    axis === 'width' ? 'Width' : 'Height'}: ${label}"`));
                const line = dimension[0].match(/<line\b[^>]*>/);
                assert.ok(line, `${name}: ${axis} dimension line`);
                const x1 = attribute(line[0], 'x1');
                const x2 = attribute(line[0], 'x2');
                const y1 = attribute(line[0], 'y1');
                const y2 = attribute(line[0], 'y2');
                if (axis === 'width') {
                    near(y1, y2);
                    near(x1, attribute(outline[0], 'x'));
                    near(x2 - x1, diagramWidth);
                } else {
                    near(x1, x2);
                    near(y1, attribute(outline[0], 'y'));
                    near(y2 - y1, diagramHeight);
                }
                const arrows = [...dimension[0].matchAll(
                    /<polygon\b[^>]*points="([^"]+)"[^>]*>/g)];
                assert.equal(arrows.length, 2,
                    `${name}: two ${axis} arrowheads`);
                for (const [i, arrow] of arrows.entries()) {
                    const [x, y] = arrow[1].split(/[,\s]+/).map(Number);
                    near(x, i === 0 ? x1 : x2);
                    near(y, i === 0 ? y1 : y2);
                }
            }
            const inks = svg.matchAll(/(?:fill|stroke)="#([\da-f]+)"/gi);
            for (const color of inks) {
                const rgb = color[1].match(/../g).map(channel => {
                    const value = parseInt(channel, 16) / 255;
                    return value <= 0.04045 ? value / 12.92 :
                        ((value + 0.055) / 1.055) ** 2.4;
                });
                const luminance = rgb[0] * 0.2126 + rgb[1] * 0.7152 +
                    rgb[2] * 0.0722;
                assert.ok((luminance + 0.05) / 0.05 >= 7,
                    `${name}: ink needs strong contrast on black`);
            }
            assert.ok(svg.includes(`aria-label="${profile.verticalUnits}U"`));
            assert.ok(svg.includes(
                `aria-label="${profile.horizontalPitch}HP"`));
            assert.doesNotMatch(svg, /<text\b|<image\b|<foreignObject\b/);
            const ticks = [...svg.matchAll(/M([\d.]+)\s+7[46]\s*V8[12]/g)]
                .map(match => Number(match[1]) * width / 180);
            assert.equal(ticks.length, profile.verticalUnits * 7 + 1);
            for (let i = 1; i < ticks.length; i++) {
                near(ticks[i] - ticks[i - 1], 5.08);
            }
            const full = await sharp(bytes, { density: 254 })
                .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
            const alphaAt = (x, y) => full.data[
                (y * full.info.width + x) * 4 + 3];
            for (const [cx, cy] of centers) {
                const x = Math.floor(cx / width * full.info.width);
                const y = Math.floor(cy / height * full.info.height);
                assert.equal(alphaAt(x, y), 255,
                    `${name}: crosshair renders at actual hole center`);
            }
            const midX = Math.floor(full.info.width / 2);
            const midY = Math.floor(full.info.height / 2);
            for (const [x, y] of [[midX, 0], [midX, full.info.height - 1],
                [0, midY], [full.info.width - 1, midY]]) {
                assert.equal(alphaAt(x, y), 255,
                    `${name}: cutting guide reaches the panel boundary`);
            }
            const body = svg.replace(targets[0], '').replace(cut[0], '');
            const { data, info } = await sharp(Buffer.from(body), {
                density: 254,
            })
                .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
            let ink = 0;
            for (let y = 0; y < info.height; y++) {
                for (let x = 0; x < info.width; x++) {
                    if (!data[(y * info.width + x) * 4 + 3]) continue;
                    ink++;
                    const px = (x + 0.5) * width / info.width;
                    const py = (y + 0.5) * height / info.height;
                    assert.ok(Math.min(px, py, width - px, height - py)
                        >= 1.8, `${name}: ink on edge chamfer`);
                    for (const hx of [5.5, width - 5.5]) {
                        for (const hy of [5.5, height - 5.5]) {
                            assert.ok(Math.hypot(px - hx, py - hy) >= 4,
                                `${name}: ink in mounting keepout`);
                        }
                    }
                }
            }
            assert.ok(ink > 0, `${name}: artwork renders visibly`);
        }
    });

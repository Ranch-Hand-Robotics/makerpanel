// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createOpenSCAD } from 'openscad-wasm-prebuilt';
import { Ray, Triangle, Vector3 } from 'three';
import { createPhotoProject, photoProjectBundle, photoSourceFiles } from '../docs/js/photo-fit-project.mjs';
import { photoExportParts, planPrint } from '../docs/js/photo-fit-scad.mjs';
import { overrideArgs, validateOutput } from '../docs/js/customizer-data.mjs';

const rectangle = (width, height) =>
  [[-width/2, -height/2], [width/2, -height/2], [width/2, height/2], [-width/2, height/2]];
const configuration = {
  horizontalPitch: 70, verticalUnits: 8, object_thickness: 8, fit_clearance: 0.6,
  upper_lip: 2.5, tilt_angle: 0, top_mount_only: false, rotation: 0, mirror_outline: false,
  print_bed_width: 300, print_bed_depth: 300, splice_clearance: 0.15,
};

async function render(outline, values, part, { savedDefaults = false } = {}) {
  const bundle = await photoProjectBundle(createPhotoProject(outline), async name => {
    const file = name === 'photo-fit-clamshell.scad'
      ? 'features/photo-fit/clamshell.scad'
      : name === 'photo-fit-tiles.scad' ? 'features/photo-fit/tiles.scad' : name;
    return readFile(new URL(`../${file}`, import.meta.url), 'utf8');
  });
  const logs = [];
  const runtime = (await createOpenSCAD({
    noInitialRun: true, print: line => logs.push(String(line)), printErr: line => logs.push(String(line)),
  })).getInstance();
  for (const [file, text] of Object.entries(bundle.files)) {
    runtime.FS.mkdirTree(file.slice(0, file.lastIndexOf('/')));
    runtime.FS.writeFile(file, Uint8Array.from(atob(text), char => char.charCodeAt(0)));
  }
  if (savedDefaults) {
    runtime.FS.writeFile(bundle.input, photoSourceFiles(bundle, { ...values, part })['photo-fit.scad']);
  }
  runtime.FS.chdir('/workspace');
  const code = runtime.callMain(['-o', '/part.stl', '--backend=Manifold', '--export-format=binstl',
    ...(savedDefaults ? [] : overrideArgs({ ...values, part })), bundle.input]);
  assert.ok(!logs.some(line => /ERROR:|WARNING:/i.test(line)), logs.join('\n'));
  return { code, logs, bytes: code ? null : Buffer.from(runtime.FS.readFile('/part.stl')) };
}

test('editable photo SCAD reproduces the configured mesh without presets or command-line overrides', async () => {
  const outline = [[-75,30], [65,30], [65,10], [75,10], [75,-30], [-75,-30]];
  const values = { ...configuration, horizontalPitch: 40, verticalUnits: 5,
    object_thickness: 11.2, upper_lip: 3.1, lip_thickness: 1.8, fit_clearance: 0.8,
    rotation: 90, mirror_outline: true, show_object: true, top_mount_only: true,
    tilt_angle: 5, assembly_gap: 4, print_bed_width: 320, print_bed_depth: 280, splice_clearance: 0.2 };
  const configured = await render(outline, values, 'bottom');
  const saved = await render(outline, values, 'bottom', { savedDefaults: true });
  const originalMesh = mesh(configured), savedMesh = mesh(saved), nearest = new Vector3();
  // Equivalent OpenSCAD evaluations can triangulate coplanar faces differently.
  for (const [actual, expected] of [[savedMesh, originalMesh], [originalMesh, savedMesh]]) {
    for (const triangle of actual.triangles) {
      for (const point of [triangle.a, triangle.b, triangle.c, triangle.getMidpoint(new Vector3())]) {
        assert.ok(expected.triangles.some(other =>
          other.closestPointToPoint(point, nearest).distanceToSquared(point) < 0.0001**2),
        `Opening the saved SCAD must reproduce the exported surface within 0.0001 mm at ${point.toArray()}`);
      }
    }
  }
});

function mesh(result, bed) {
  assert.equal(result.code, 0, result.logs.join('\n'));
  const bytes = result.bytes;
  validateOutput(bytes, 'stl', bed);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], triangles = [];
  for (let offset = 84; offset < bytes.length; offset += 50) {
    const vertices = [0, 1, 2].map(vertex => {
      const point = [0, 1, 2].map(axis => bytes.readFloatLE(offset + 12 + vertex*12 + axis*4));
      point.forEach((value, axis) => {
        min[axis] = Math.min(min[axis], value);
        max[axis] = Math.max(max[axis], value);
      });
      return new Vector3(...point);
    });
    triangles.push(new Triangle(...vertices));
  }
  const contains = point => {
    const ray = new Ray(new Vector3(...point), new Vector3(1, 0.0137, 0.0071).normalize()), hits = [];
    for (const triangle of triangles) {
      const hit = ray.intersectTriangle(triangle.a, triangle.b, triangle.c, false, new Vector3());
      if (hit && !hits.some(distance => Math.abs(distance - hit.distanceTo(ray.origin)) < 0.00001)) {
        hits.push(hit.distanceTo(ray.origin));
      }
    }
    return hits.length % 2 === 1;
  };
  return { min, max, contains, triangles };
}

test('photo lips are thinner with a rounded inside edge while the contact ledge and cavity stay intact', async () => {
  const outline = rectangle(150, 60);
  const values = { ...configuration, horizontalPitch: 35, verticalUnits: 2 };
  const rounded = mesh(await render(outline, values, 'makerpanel'));
  assert.ok(Math.abs(rounded.max[2] - 5) < 0.0001, 'Default 2 mm lip sits above the unchanged 3 mm base');
  assert.equal(rounded.contains([-72.8, 0, 4]), true, 'Keep a full-height straight section below the roundover');
  assert.equal(rounded.contains([-72.8, 0, 4.6]), true);
  assert.equal(rounded.contains([-72.8, 0, 4.95]), false, 'The upper inside edge must roll away, not remain square');
  assert.equal(rounded.contains([-73.5, 0, 4.95]), true, 'The lip root must remain solid');
  assert.equal(rounded.contains([-74, 0, 3.1]), true, 'Retain the original object-contact overlap');
  assert.equal(rounded.contains([-74, 0, 2.9]), false, 'Do not intrude into the measured cavity');
  const thicker = mesh(await render(outline, { ...values, lip_thickness: 3 }, 'makerpanel'));
  assert.ok(Math.abs(thicker.max[2] - 6) < 0.0001);
  assert.equal(thicker.contains([-72.8, 0, 4.95]), true, 'Thickness must remain adjustable for heavier devices');
  const narrow = mesh(await render(outline, { ...values, lip_thickness: 1.2, upper_lip: 0.5 }, 'makerpanel'));
  assert.ok(Math.abs(narrow.max[2] - 4.2) < 0.0001, 'Small overlap and thin lips must safely limit their rounding radius');
});

test('long unsplit retainers gain aligned midpoint screws on both axes with closed above-only roofs', async () => {
  const outline = rectangle(330, 210);
  const values = { ...configuration, horizontalPitch: 74, verticalUnits: 6,
    print_bed_width: 1000, print_bed_depth: 1000 };
  for (const above of [false, true]) {
    const settings = { ...values, top_mount_only: above };
    const front = mesh(await render(outline, settings, 'makerpanel'));
    const back = mesh(await render(outline, settings, 'bottom'));
    for (const [x, y] of [[0, -110.1], [0, 110.1], [-172.1, 0], [172.1, 0]]) {
      assert.equal(front.contains([x, y, above ? 6 : 1]), false, 'Each long edge needs a midpoint screw');
      assert.equal(front.contains([x + 2.2, y, above ? 6 : 1]), true, 'Keep solid material around the screw');
      assert.equal(back.contains([x, y, above ? 3.1 : -1.5]), false, 'Retainer clearance holes must align');
      assert.equal(back.contains([x + 2.2, y, above ? 3.1 : -1.5]), true, 'Extra pads must remain attached');
      if (above) {
        assert.equal(front.contains([x + 1.4, y, 6]), true, 'Retain the smaller 2.5 mm pilot diameter');
        for (const dx of [-1.2, 0, 1.2]) {
          assert.equal(front.contains([x + dx, y, 10.11]), true, 'The pilot must close at 10.1 mm');
          assert.equal(front.contains([x + dx, y, 11.29]), true, 'Preserve the complete 1.2 mm roof');
        }
        assert.equal(back.contains([x + 3, y, 1]), false, 'New screws need underside head recesses');
        assert.equal(back.contains([x + 3.6, y, 1]), true, 'Head recesses must retain a surrounding wall');
      }
    }
  }
});

test('300 mm bed splits both large parts and produces mating dovetails within exact bed bounds', async () => {
  const outline = rectangle(330, 310);
  const plan = planPrint(outline, configuration);
  assert.deepEqual([plan.makerpanel.columns, plan.makerpanel.rows, plan.bottom.columns, plan.bottom.rows], [2, 2, 2, 2]);
  const parts = photoExportParts(['makerpanel', 'bottom'].map(token => ({ token, format: 'stl' })), outline, configuration);
  assert.equal(parts.length, 8);
  const meshes = new Map();
  for (const part of parts) {
    meshes.set(part.token, mesh(await render(outline, configuration, part.token), [300, 300]));
  }
  const frontLeft = meshes.get('makerpanel_0x0'), frontRight = meshes.get('makerpanel_1x0');
  const y = -8*44.45/2 + 5.5;
  assert.equal(frontLeft.contains([2, y, 0.6]), true, 'West tile must carry an east-facing tongue');
  assert.equal(frontRight.contains([2, y, 0.6]), false, 'East tile must have a matching socket');
  assert.equal(frontLeft.contains([0.2, y + 2.6, 0.6]), false, 'Dovetail neck must be narrower than the head');
  assert.equal(frontLeft.contains([3.8, y + 2.6, 0.6]), true);
  assert.equal(frontRight.contains([3.8, y + 3.4, 0.6]), true, 'The socket must preserve surrounding material');
  assert.equal(frontLeft.contains([-70*5.08/2 + 1.5, 2, 0.6]), true, 'South tile must carry a north-facing tongue');
  assert.equal(meshes.get('makerpanel_0x1').contains([-70*5.08/2 + 1.5, 2, 0.6]), false);
  const rearLeft = meshes.get('bottom_0x0'), rearRight = meshes.get('bottom_1x0');
  assert.equal(rearLeft.contains([2, -153.5, -6.7]), true, 'Rear bearing rim must also have a tongue');
  assert.equal(rearRight.contains([2, -153.5, -6.7]), false);
  assert.equal(rearLeft.contains([-163.5, 2, -6.7]), true);
  assert.equal(meshes.get('bottom_0x1').contains([-163.5, 2, -6.7]), false);
  assert.equal(frontLeft.contains([0, 0, 1]), false, 'Tiling must not fill the traced opening');
  for (const x of [0, 1]) for (const y of [0, 1]) {
    const front = meshes.get(`makerpanel_${x}x${y}`), back = meshes.get(`bottom_${x}x${y}`);
    for (const [sx, sy] of [[x ? 12 : -12, y ? 160.1 : -160.1],
      [x ? 172.1 : -172.1, y ? 12 : -12]]) {
      assert.equal(front.contains([sx, sy, 1]), false, 'Each side of each seam needs a shell bore');
      assert.equal(back.contains([sx, sy, -1.5]), false, 'Each seam screw needs a matching retainer bore');
      assert.equal(front.contains([sx + 2.2, sy, 1]), true);
      assert.equal(back.contains([sx + 2.2, sy, -1.5]), true, 'Seam holes must have a connected pad, not empty space');
    }
  }
});

test('cells inside large openings intentionally emit no geometry rather than invalid printable tiles', async () => {
  const outline = rectangle(700, 600);
  const values = { ...configuration, horizontalPitch: 144, verticalUnits: 15 };
  const plan = planPrint(outline, values);
  assert.deepEqual([plan.makerpanel.columns, plan.makerpanel.rows], [3, 3]);
  for (const part of ['makerpanel_1x1', 'bottom_1x1', 'makerpanel_3x0']) {
    const result = await render(outline, values, part);
    assert.equal(result.code, 1);
    assert.ok(result.logs.some(line => /Current top level object is empty/.test(line)), result.logs.join('\n'));
  }
});

test('rectangular beds, rotation and above-only tilted mounts keep every actual tile inside the bed', async () => {
  const outline = rectangle(153.25, 60);
  const values = { ...configuration, horizontalPitch: 40, verticalUnits: 3, object_thickness: 1,
    tilt_angle: 25, top_mount_only: true, print_bed_width: 100, print_bed_depth: 80 };
  const parts = photoExportParts(['makerpanel', 'bottom'].map(token => ({ token, format: 'stl' })), outline, values);
  for (const part of parts) {
    const tile = mesh(await render(outline, values, part.token), [100, 80]);
    assert.ok(tile.min[2] >= -0.0001, 'Above-only parts must remain above the mounting plane after splitting');
  }
  const rotated = { ...values, horizontalPitch: 20, verticalUnits: 5, rotation: 90, tilt_angle: 0 };
  const plan = planPrint(outline, rotated);
  assert.equal(plan.makerpanel.columns, 2);
  assert.equal(plan.makerpanel.rows, 3);
});

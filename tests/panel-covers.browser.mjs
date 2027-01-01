// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createPhotoProject, photoProjectBundle, photoSourceFiles } from '../docs/js/photo-fit-project.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = promisify(execFile);

test('submission covers render bundled SCAD and photo exports, not their reference traces', { timeout: 240000 }, async () => {
  const cache = path.join(root, '.cache');
  await mkdir(cache, { recursive: true });
  const temporary = await mkdtemp(path.join(cache, 'panel-covers-'));
  try {
    const source = path.join(temporary, 'source');
    const output = path.join(temporary, 'output');
    await mkdir(source);
    await writeFile(path.join(source, 'main.scad'), 'include <parts.scad>\ncover_part();\n');
    await writeFile(path.join(source, 'parts.scad'),
      'module cover_part() { difference() { cube([60, 35, 4], center=true); cylinder(d=12, h=10, center=true); } }\n');
    const project = createPhotoProject([[-24,15], [20,15], [20,5], [24,5], [24,-15], [-24,-15]]);
    const bundle = await photoProjectBundle(project, name => {
      const location = name === 'photo-fit-clamshell.scad' ? 'features/photo-fit/clamshell.scad'
        : name === 'photo-fit-tiles.scad' ? 'features/photo-fit/tiles.scad' : name;
      return readFile(path.join(root, location), 'utf8');
    });
    const photo = path.join(source, 'photo');
    for (const [name, content] of Object.entries(photoSourceFiles(bundle, { part: 'bottom', show_object: true }))) {
      const destination = path.join(photo, name);
      await mkdir(path.dirname(destination), { recursive: true });
      await writeFile(destination, content);
    }
    const localPath = file => path.relative(root, file).split(path.sep).join('/');
    const catalog = path.join(temporary, 'catalog.json');
    const uploaded = path.join(temporary, 'uploaded.png');
    await sharp({ create: { width: 400, height: 400, channels: 3, background: '#70b030' } }).png().toFile(uploaded);
    const imagePath = file => path.relative(path.join(root, 'docs'), file).split(path.sep).join('/');
    await writeFile(catalog, JSON.stringify({ panels: [
      { slug: 'test-submission', scadFile: localPath(path.join(source, 'main.scad')) },
      { slug: 'test-photo', scadFile: localPath(path.join(photo, 'photo-fit.scad')),
        thumbnailParameters: { part: 'assembly', show_object: false } },
      { slug: 'test-uploaded', thumbnail: imagePath(uploaded) },
    ] }));
    await run(process.execPath, [path.join(root, 'scripts/thumbnails/generate.mjs'),
      '--catalog', catalog, '--input-dir', source, '--output-dir', output], { cwd: root, timeout: 210000 });
    const manifest = JSON.parse(await readFile(path.join(output, 'manifest.json')));
    const report = JSON.parse(await readFile(path.join(output, 'report.json')));
    assert.equal(manifest.panels['test-uploaded'].type, 'image');
    for (const slug of ['test-submission', 'test-photo']) {
      assert.equal(manifest.panels[slug].type, 'scad');
      assert.ok(report.find(item => item.slug === slug).triangles > 20);
      const file = path.resolve(root, 'docs', manifest.panels[slug].light);
      assert.ok(file.startsWith(output + path.sep), 'Test output must stay outside the real gallery.');
      const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      assert.deepEqual([info.width, info.height], [800, 520]);
      let geometryPixels = 0;
      for (let index = 0; index < data.length; index += info.channels) {
        const [red, green, blue] = data.subarray(index, index + 3);
        if (green - red > 8 && green - blue > 25) geometryPixels++;
      }
      assert.ok(geometryPixels > 5000, `${slug} must contain visible rendered geometry, not an empty PNG.`);
      assert.ok(geometryPixels < info.width * info.height * 0.8, 'Geometry must fit within the image.');
    }

    await writeFile(path.join(source, 'empty.scad'), 'module unused() { cube(10); }\n');
    await writeFile(path.join(source, 'missing.scad'), 'include <missing-dependency.scad>\ncube(10);\n');
    const invalidImage = path.join(temporary, 'invalid.png');
    await writeFile(invalidImage, 'not a decodable image');
    await writeFile(catalog, JSON.stringify({ panels: [
      { slug: 'test-empty', scadFile: localPath(path.join(source, 'empty.scad')) },
      { slug: 'test-missing', scadFile: localPath(path.join(source, 'missing.scad')) },
      { slug: 'test-bad-cover', thumbnail: imagePath(invalidImage) },
    ] }));
    await assert.rejects(run(process.execPath, [path.join(root, 'scripts/thumbnails/generate.mjs'),
      '--catalog', catalog, '--input-dir', source, '--output-dir', output], { cwd: root, timeout: 210000 }),
    error => error.code === 1 && /FAILED test-empty/.test(error.stderr) && /FAILED test-missing/.test(error.stderr));
    const failed = JSON.parse(await readFile(path.join(output, 'manifest.json')));
    assert.deepEqual(failed.panels, {}, 'Failed or stale renders must never be advertised as valid covers.');
    const failures = JSON.parse(await readFile(path.join(output, 'report.json')));
    assert.equal(failures.length, 3);
    assert.ok(failures.every(item => item.status === 'failed' && item.submissionError === true));
    assert.deepEqual(Object.fromEntries(failures.map(item => [item.slug, item.submissionReason])), {
      'test-empty': 'cad-empty', 'test-missing': 'cad-dependencies', 'test-bad-cover': 'image-decode',
    });

    await writeFile(catalog, JSON.stringify({ panels: [
      { slug: 'test-runtime', scadFile: localPath(path.join(source, 'main.scad')) },
    ] }));
    await assert.rejects(run(process.execPath, [path.join(root, 'scripts/thumbnails/generate.mjs'),
      '--catalog', catalog, '--input-dir', source, '--output-dir', output,
      '--wasm-dir', path.join(temporary, 'unavailable-runtime')], { cwd: root, timeout: 30000 }));
    const unavailable = JSON.parse(await readFile(path.join(output, 'report.json')));
    assert.equal(unavailable[0].status, 'failed');
    assert.equal(unavailable[0].submissionError, false, 'A missing renderer runtime is not a contributor error.');
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

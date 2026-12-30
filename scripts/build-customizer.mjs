// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { filamentPalette, modelFiles, modelNotices } from './customizer-assets.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, 'docs/generated/customizer');
await mkdir(output, { recursive: true });
async function copy(source, destination) {
  await copyFile(path.join(root, 'node_modules', source), path.join(output, destination));
}
await copy('babylonjs/babylon.js', 'babylon.js');
await copy('babylonjs-loaders/babylonjs.loaders.min.js', 'babylonjs.loaders.js');
await copy('@ranchhandrobotics/babylon_ros/dist/ros.js', 'ros.js');
await copy('@ranchhandrobotics/babylon_ros/dist/ros.js.LICENSE.txt', 'ros.js.LICENSE.txt');
await copy('jszip/dist/jszip.min.js', 'jszip.js');
await copy('openscad-wasm-prebuilt/dist/openscad.js', 'openscad.js');
await copy('openscad-wasm-prebuilt/COPYING', 'OpenSCAD-COPYING.txt');
await copy('@ranchhandrobotics/babylon_ros/dist/openscad-wasm-build/dist/openscad.fonts.js', 'openscad.fonts.js');

const photoFit = path.join(root, 'docs/generated/photo-fit');
await mkdir(path.join(photoFit, 'makerpanel'), { recursive: true });
for (const name of ['cv.js', 'aruco.js']) {
  await copyFile(path.join(root, 'node_modules/js-aruco2/src', name), path.join(photoFit, name));
}
await copyFile(path.join(root, 'node_modules/js-aruco2/LICENSE.txt'), path.join(photoFit, 'ArUco-LICENSE.txt'));
await copyFile(path.join(root, 'LICENSE'), path.join(photoFit, 'LICENSE'));
await rm(path.join(photoFit, 'fixed-monitor-template.scad'), { force: true });
for (const [source, filename] of [['clamshell.scad', 'photo-fit-clamshell.scad'], ['tiles.scad', 'photo-fit-tiles.scad']]) {
  await copyFile(path.join(root, 'features/photo-fit', source), path.join(photoFit, filename));
}
for (const name of ['common.scad', 'panel.scad', 'rails.scad', 'joints.scad']) {
  await copyFile(path.join(root, 'makerpanel', name), path.join(photoFit, 'makerpanel', name));
}

const inputs = new Map();
const documents = new Map([['LICENSE', await readFile(path.join(root, 'LICENSE'), 'utf8')]]);
const extensions = new Set(['.scad', '.svg', '.dxf', '.off', '.dat', '.stl']);
async function collect(directory) {
  for (const entry of await readdir(path.join(root, directory), { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
    const relative = path.posix.join(directory, entry.name);
    if (entry.isDirectory()) await collect(relative);
    else if (entry.isFile()) {
      if (extensions.has(path.extname(entry.name).toLowerCase())) {
        inputs.set(relative, await readFile(path.join(root, relative)));
      } else if (/^(?:readme|licen[cs]e|copying)(?:\.[\w-]+)?$/i.test(entry.name)) {
        documents.set(relative, await readFile(path.join(root, relative), 'utf8'));
      }
    }
  }
}
for (const directory of ['makerpanel', 'examples', 'features/photo-fit']) await collect(directory);
for (const directory of ['docs/panels', 'docs/contrib']) {
  try {
    await collect(directory);
  } catch (error) {
    if (error.code !== 'ENOENT' || error.path !== path.join(root, directory)) throw error;
  }
}
const catalog = JSON.parse(await readFile(path.join(root, 'docs/gallery.json'), 'utf8'));
const models = {};
const filamentColors = filamentPalette(inputs.get('makerpanel/common.scad').toString('utf8'));
for (const panel of catalog.panels) {
  if (!panel.scadFile || /^https?:/i.test(panel.scadFile)) continue;
  if (!/^[\p{L}\p{N}_-]+$/u.test(panel.slug)) throw new Error(`Invalid model slug: ${panel.slug}`);
  const bundle = modelFiles(panel.scadFile, inputs);
  bundle.filamentColors = filamentColors;
  bundle.notices = modelNotices(panel, bundle, documents);
  const filename = `${panel.slug}.json`;
  await writeFile(path.join(output, filename), JSON.stringify(bundle));
  models[panel.slug] = filename;
}
await writeFile(path.join(output, 'models.json'), JSON.stringify(models));
console.log(`Prepared browser runtime and ${Object.keys(models).length} OpenSCAD models.`);

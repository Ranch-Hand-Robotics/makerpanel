// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { chromium } from 'playwright';
import JSZip from 'jszip';
import sharp from 'sharp';

const site = fileURLToPath(new URL('../site', import.meta.url));
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };
const base = '/makerpanel/';

async function serveSite(t) {
  const server = createServer(async (request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const file = resolve(site, pathname.slice(base.length));
    if (!pathname.startsWith(base) || !file.startsWith(site + sep)) return response.writeHead(404).end();
    try {
      response.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream' }).end(await readFile(file));
    } catch (error) {
      if (!response.headersSent) response.writeHead(error.code === 'ENOENT' ? 404 : 500);
      response.end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

function stlBounds(bytes) {
  assert.ok(bytes.length > 84);
  const triangles = bytes.readUInt32LE(80);
  assert.equal(bytes.length, 84 + triangles * 50);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let offset = 84; offset < bytes.length; offset += 50) {
    for (let vertex = 0; vertex < 3; vertex++) {
      for (let axis = 0; axis < 3; axis++) {
        const value = bytes.readFloatLE(offset + 12 + vertex*12 + axis*4);
        min[axis] = Math.min(min[axis], value);
        max[axis] = Math.max(max[axis], value);
      }
    }
  }
  return { min, max };
}

function stlSize(bytes) {
  const { min, max } = stlBounds(bytes);
  return min.map((v, i) => Math.round((max[i]-v)*100) / 100);
}

function combinedStl(parts) {
  const header = Buffer.alloc(84);
  header.writeUInt32LE(parts.reduce((sum, bytes) => sum + bytes.readUInt32LE(80), 0), 80);
  return Buffer.concat([header, ...parts.map(bytes => bytes.subarray(84))]);
}

function verticalIntersections(bytes, x, y) {
  const hits = [];
  for (let offset = 84; offset < bytes.length; offset += 50) {
    const [a, b, c] = [0, 1, 2].map(vertex =>
      [0, 1, 2].map(axis => bytes.readFloatLE(offset + 12 + vertex * 12 + axis * 4)));
    const denominator = (b[1]-c[1]) * (a[0]-c[0]) + (c[0]-b[0]) * (a[1]-c[1]);
    if (Math.abs(denominator) < 1e-8) continue;
    const u = ((b[1]-c[1]) * (x-c[0]) + (c[0]-b[0]) * (y-c[1])) / denominator;
    const v = ((c[1]-a[1]) * (x-c[0]) + (a[0]-c[0]) * (y-c[1])) / denominator;
    const w = 1-u-v;
    if (Math.min(u, v, w) < -1e-7) continue;
    const hit = u*a[2] + v*b[2] + w*c[2];
    if (!hits.some(value => Math.abs(value-hit) < 1e-5)) hits.push(hit);
  }
  return hits.sort((a, b) => a - b);
}

function containsPoint(bytes, [x, y, z]) {
  return verticalIntersections(bytes, x, y).filter(hit => hit > z + 1e-6).length % 2 === 1;
}

test('photo-fit stage actions match in size and styling while retaining disabled states', async t => {
  const [markdown, siteCss, photoCss] = await Promise.all([
    readFile(new URL('../docs/photo-fit.md', import.meta.url), 'utf8'),
    readFile(new URL('../docs/css/site.css', import.meta.url), 'utf8'),
    readFile(new URL('../docs/css/photo-fit.css', import.meta.url), 'utf8'),
  ]);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent(`<style>${siteCss}\n${photoCss}</style>
    ${markdown.slice(markdown.indexOf('<div'), markdown.indexOf('<script'))}`);
  for (const stage of [1, 2]) {
    await page.evaluate(stage => {
      for (const number of [1, 2]) document.querySelector(`#photo-phase-${number}`).hidden = number !== stage;
    }, stage);
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ['light', 'dark']) {
        await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
        const [back, next] = await page.locator(`#photo-phase-${stage} .photo-fit-stage-actions button`)
          .evaluateAll(nodes => nodes.map(node => {
            const bounds = node.getBoundingClientRect(), style = getComputedStyle(node);
            return {
              appearance: { width: bounds.width, height: bounds.height, background: style.backgroundColor, color: style.color },
              opacity: style.opacity, disabled: node.disabled,
            };
          }));
        assert.deepEqual(back.appearance, next.appearance, `Stage ${stage} actions must match at ${width}px in ${theme} mode`);
        assert.ok(back.appearance.height >= 52);
        assert.equal(back.disabled, false);
        assert.equal(back.opacity, '1', 'Back and Print must look active');
        assert.equal(next.disabled, stage === 2);
        assert.equal(next.opacity, stage === 2 ? '0.55' : '1', 'Only disabled Next should look inactive');
        if (stage === 1) {
          await page.locator('#photo-target-dialog').evaluate(dialog => dialog.showModal());
          const done = await page.getByRole('button', { name: 'Done', exact: true }).evaluate(node => {
            const style = getComputedStyle(node);
            return {
              height: node.getBoundingClientRect().height, background: style.backgroundColor,
              color: style.color, opacity: style.opacity, disabled: node.disabled,
            };
          });
          assert.equal(done.background, back.appearance.background);
          assert.equal(done.color, back.appearance.color);
          assert.ok(done.height >= 52, 'Done must use the standard button touch target');
          assert.equal(done.opacity, '1', 'Done must look active');
          assert.equal(done.disabled, false);
          await page.locator('#photo-target-dialog').evaluate(dialog => dialog.close());
        }
      }
    }
  }
});

test('calibration plates download directly while paper targets open the joining dialog', { timeout: 60000 }, async t => {
  const origin = await serveSite(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ acceptDownloads: true });
  await page.goto(`${origin}${base}photo-fit.html`);
  await page.waitForFunction(() => window.AR && !document.querySelector('#photo-print').disabled);
  for (const [paper, dialogOpen, width, height] of [
    ['letter', true, '279.4mm', '215.9mm'],
    ['xtool-omni-o1-large', false, '419.1mm', '330.2mm'],
    ['xtool-omni-o1-mini', false, '330.2mm', '121.92mm'],
    ['a4', true, '297mm', '210mm'],
  ]) {
    await page.locator('#photo-paper').selectOption(paper);
    const pending = page.waitForEvent('download');
    await page.locator('#photo-open-target').click();
    const download = await pending;
    assert.equal(download.suggestedFilename(), `makerpanel-target-${paper}.svg`);
    const source = await readFile(await download.path(), 'utf8');
    assert.ok(source.includes(`width="${width}" height="${height}"`));
    assert.equal(await page.locator('#photo-target-dialog').evaluate(dialog => dialog.open), dialogOpen, paper);
    if (dialogOpen) await page.locator('#photo-close-target').click();
    assert.equal(await page.locator('#photo-next-1').isVisible(), true);
  }
});

test('calibration SVG downloads preserve plate dimensions, black-only holes and tiled sheets', { timeout: 60000 }, async t => {
  const origin = await serveSite(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ acceptDownloads: true });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${origin}${base}photo-fit.html`);
  await page.waitForFunction(() => window.AR && !document.querySelector('#photo-print').disabled);
  const download = async (selector, extension) => {
    const pending = page.waitForEvent('download');
    await page.locator(selector).click();
    const file = await pending;
    assert.ok(file.suggestedFilename().endsWith(extension));
    return readFile(await file.path());
  };
  const standard = await download('#photo-open-target', '.svg');
  const sparse = await download('#photo-download-sparse', '.svg');
  const inspect = async bytes => page.evaluate(source => {
    const document = new DOMParser().parseFromString(source, 'image/svg+xml');
    return {
      errors: document.querySelectorAll('parsererror').length,
      width: document.documentElement.getAttribute('width'),
      height: document.documentElement.getAttribute('height'),
      fills: [...document.querySelectorAll('[fill]')].map(node => node.getAttribute('fill')),
      strokes: [...document.querySelectorAll('[stroke]')].map(node => node.getAttribute('stroke')),
      paths: document.querySelectorAll('path[fill-rule="evenodd"]').length,
    };
  }, bytes.toString());
  const full = await inspect(standard), black = await inspect(sparse);
  assert.equal(full.errors, 0);
  assert.equal(black.errors, 0);
  assert.deepEqual([full.width, full.height], ['279.4mm', '215.9mm']);
  assert.ok(full.fills.includes('#fff') && full.fills.includes('black') && full.fills.includes('white'));
  assert.ok(black.fills.every(fill => fill === '#000'));
  assert.ok(black.strokes.every(stroke => stroke === '#000'));
  assert.equal(black.paths, 8);
  const raster = bytes => sharp(bytes, { density: 144 }).flatten({ background: 'white' }).raw().toBuffer();
  assert.ok((await raster(sparse)).equals(await raster(standard)),
    'Removing white fills must leave identical black pixels, including every marker hole');
  const { data, info } = await sharp(sparse).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(data[3], 0, 'Sparse SVG background must be transparent');
  let transparent = 0, opaque = 0;
  for (let i = 3; i < data.length; i += info.channels) {
    if (data[i] === 0) transparent++;
    if (data[i] === 255) opaque++;
  }
  assert.ok(transparent > opaque && opaque > 0);
  await page.locator('#photo-close-target').click();
  await page.locator('#photo-width').fill('2000');
  await page.locator('#photo-height').fill('0');
  await page.locator('#photo-paper').selectOption({ label: 'xTool Omni O1 Large Plate (13" x 16.5")' });
  assert.equal(await page.locator('#photo-width').isDisabled(), true);
  assert.equal(await page.locator('#photo-height').isDisabled(), true);
  assert.equal(await page.locator('#photo-width').isVisible(), false);
  assert.equal(await page.locator('#photo-height').isVisible(), false);
  assert.equal(await page.locator('#photo-open-target').textContent(), 'Download Calibration Plate');
  assert.equal(await page.locator('#photo-target-title').textContent(), 'Download Calibration Plate');
  assert.match(await page.locator('#photo-stage-1').textContent(), /Download Calibration Plate/);
  assert.match(await page.locator('#photo-target-help').textContent(), /object size does not change/);
  const large = await inspect(await download('#photo-open-target', '.svg'));
  assert.deepEqual([large.width, large.height], ['419.1mm', '330.2mm']);
  assert.match(await page.locator('#photo-target-summary').textContent(), /419.1 × 330.2 mm plate/);
  await page.locator('#photo-paper').selectOption({ label: 'xTool Omni O1 Mini Plate (13" x 4.8")' });
  for (const [selector, sparse] of [['#photo-open-target', false], ['#photo-download-sparse', true]]) {
    if (sparse) await page.locator('#photo-target-dialog').evaluate(dialog => dialog.showModal());
    const svg = await inspect(await download(selector, '.svg'));
    assert.equal(svg.errors, 0);
    assert.deepEqual([svg.width, svg.height], ['330.2mm', '121.92mm']);
    if (sparse) assert.ok(svg.fills.every(fill => fill === '#000'));
  }
  const printed = await page.evaluate(() => {
    window.print = () => {};
    document.querySelector('#photo-print').click();
    const sheet = document.querySelector('.photo-fit-print svg');
    return [sheet.getAttribute('width'), sheet.getAttribute('height')];
  });
  assert.deepEqual(printed, ['330.2mm', '121.92mm']);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await page.locator('#photo-close-target').click();
  await page.locator('#photo-paper').selectOption('letter');
  assert.equal(await page.locator('#photo-width').isDisabled(), false);
  assert.equal(await page.locator('#photo-height').isDisabled(), false);
  assert.equal(await page.locator('#photo-width').isVisible(), true);
  assert.equal(await page.locator('#photo-height').isVisible(), true);
  assert.equal(await page.locator('#photo-open-target').textContent(), 'Print Calibration Target');
  await page.locator('#photo-width').fill('300');
  await page.locator('#photo-height').fill('60');
  const zip = await JSZip.loadAsync(await download('#photo-open-target', '.zip'));
  const sheets = Object.values(zip.files).filter(file => !file.dir);
  assert.equal(sheets.length, 2);
  for (const sheet of sheets) {
    const svg = await inspect(await sheet.async('nodebuffer'));
    assert.equal(svg.errors, 0);
    assert.deepEqual([svg.width, svg.height], ['279.4mm', '215.9mm']);
  }
  await page.locator('#photo-close-target').click();
  await page.locator('#photo-width').fill('0');
  await page.locator('#photo-open-target').click();
  assert.equal(await page.locator('#photo-download-target').isDisabled(), true);
  assert.equal(await page.locator('#photo-download-sparse').isDisabled(), true);
  assert.match(await page.locator('#photo-download-status').textContent(), /Could not download.*valid object size/);
  assert.deepEqual(errors, []);
});

test('xTool SVGs are transparent outside markers while preserving white cells and quiet borders', { timeout: 60000 }, async t => {
  const origin = await serveSite(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ acceptDownloads: true });
  await page.goto(`${origin}${base}photo-fit.html`);
  await page.waitForFunction(() => window.AR && !document.querySelector('#photo-print').disabled);
  for (const paper of ['xtool-omni-o1-mini', 'xtool-omni-o1-large']) {
    await page.locator('#photo-paper').selectOption(paper);
    const pending = page.waitForEvent('download');
    await page.locator('#photo-open-target').click();
    const file = await pending;
    const source = await readFile(await file.path());
    const target = await page.evaluate(source => {
      const document = new DOMParser().parseFromString(source, 'image/svg+xml');
      const sheet = document.documentElement;
      return {
        width: parseFloat(sheet.getAttribute('width')),
        height: parseFloat(sheet.getAttribute('height')),
        backgrounds: sheet.querySelectorAll(':scope > rect').length,
        markers: [...sheet.querySelectorAll('svg')].map(marker => ({
          x: Number(marker.getAttribute('x')), y: Number(marker.getAttribute('y')),
          size: Number(marker.getAttribute('width')),
          whites: [...marker.querySelectorAll('rect[fill="white"]')].slice(1).map(cell => ({
            x: Number(cell.getAttribute('x')), y: Number(cell.getAttribute('y')),
          })),
        })),
      };
    }, source.toString());
    assert.equal(target.backgrounds, 0, 'Plates must not contain a full-sheet background');
    assert.equal(target.markers.length, 8);
    const { data, info } = await sharp(source, { density: 72 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const pixel = (x, y) => {
      const offset = (Math.floor(y * info.height / target.height) * info.width +
        Math.floor(x * info.width / target.width)) * info.channels;
      return [...data.subarray(offset, offset + 4)];
    };
    assert.equal(pixel(1, 1)[3], 0, 'Plate corners must be transparent');
    assert.equal(pixel(target.width / 2, target.height / 2)[3], 0, 'Scan area must be transparent');
    for (const marker of target.markers) {
      const cell = marker.size / 10;
      for (const [x, y] of [[0.5, 0.5], [9.5, 0.5], [0.5, 9.5], [9.5, 9.5]]) {
        assert.deepEqual(pixel(marker.x + x * cell, marker.y + y * cell), [255, 255, 255, 255],
          'Keep the white quiet border on every side of each marker');
      }
      assert.deepEqual(pixel(marker.x + 1.5 * cell, marker.y + 1.5 * cell), [0, 0, 0, 255],
        'Keep the black marker border');
      assert.ok(marker.whites.length > 0);
      for (const white of marker.whites) {
        assert.deepEqual(pixel(marker.x + (white.x + 0.5) * cell, marker.y + (white.y + 0.5) * cell),
          [255, 255, 255, 255], 'Keep white cells inside the marker opaque');
      }
    }
    const edgeTolerance = Math.max(target.width / info.width, target.height / info.height);
    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width; x++) {
        const offset = (y * info.width + x) * info.channels;
        if (data[offset] !== 255 || data[offset + 1] !== 255 || data[offset + 2] !== 255 || !data[offset + 3]) continue;
        const mmX = (x + 0.5) * target.width / info.width, mmY = (y + 0.5) * target.height / info.height;
        assert.ok(target.markers.some(marker =>
          mmX >= marker.x - edgeTolerance && mmX <= marker.x + marker.size + edgeTolerance &&
          mmY >= marker.y - edgeTolerance && mmY <= marker.y + marker.size + edgeTolerance),
        `White ink at ${mmX}, ${mmY} must be confined to markers and their quiet borders`);
      }
    }
  }
});

test('photo-fit edits points, simplifies outlines and excludes attached shadows', { timeout: 60000 }, async t => {
  const origin = await serveSite(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(`${origin}${base}photo-fit.html`);
  await page.waitForFunction(() => window.AR && !document.querySelector('#photo-print').disabled);
  const photo = await page.evaluate(async () => {
    const { makeBoard } = await import('./js/photo-fit-geometry.mjs');
    const board = makeBoard('letter', 150, 60), scale = 3, padding = 45;
    const detections = board.markers.map(({ id, x, y }) => ({
      id, corners: [[-12,-12], [12,-12], [12,12], [-12,12]].map(([dx, dy]) =>
        ({ x: padding+(x+dx)*scale-0.5, y: padding+(y+dy)*scale-0.5 })),
    }));
    // Keep this editor test independent of marker decoding and expensive CAD rendering.
    window.AR.Detector = class { detect() { return detections; } };
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(board.tileWidth*scale+2*padding);
    canvas.height = Math.ceil(board.tileHeight*scale+2*padding);
    const context = canvas.getContext('2d');
    context.fillStyle = '#eee';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const x = padding+(board.scan.x+12)*scale, y = padding+(board.scan.y+12)*scale;
    context.fillStyle = '#777';
    context.fillRect(x, y, 96*scale, 40*scale);
    context.fillStyle = '#222';
    context.fillRect(x, y, 80*scale, 40*scale);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.locator('#photo-next-1').click();
  assert.equal(await page.locator('#photo-threshold').isVisible(), true);
  assert.equal(await page.locator('#photo-tolerance').count(), 0);
  assert.deepEqual(await page.locator('#photo-trace-tools .photo-fit-actions button').allTextContents(),
    ['Add point', 'Delete point', 'Simplify outline', 'Undo outline change']);
  const shadows = page.getByRole('checkbox', { name: 'Reduce shadows', exact: true });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 720 });
    const layout = await shadows.evaluate(input => {
      const box = input.getBoundingClientRect();
      const text = input.closest('label').querySelector('span').getBoundingClientRect();
      const threshold = document.querySelector('#photo-threshold').closest('label').getBoundingClientRect();
      return {
        width: box.width, height: box.height,
        besideText: box.right < text.left && Math.abs(box.top-text.top) < 8,
        belowThreshold: box.top > threshold.bottom,
      };
    });
    assert.ok(layout.width > 0 && layout.width <= 24 && layout.height > 0 && layout.height <= 24,
      'Shadow correction must use a normal-size checkbox, not the full-width field styling');
    assert.equal(layout.besideText, true, 'Keep the checkbox beside its label on desktop and mobile');
    assert.equal(layout.belowThreshold, true, 'Keep shadow correction in its own row below Threshold');
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.locator('#photo-image').setInputFiles({ name: 'shadow.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64') });
  await page.waitForFunction(() => !document.querySelector('#photo-capture-status').textContent.startsWith('Reading'));
  const dimensions = async () => {
    const text = await page.locator('#photo-outline-status').textContent();
    const match = text.match(/width (\d+\.\d+) mm × height (\d+\.\d+) mm/);
    assert.ok(match, text);
    return match.slice(1).map(Number);
  };
  assert.ok(Math.abs((await dimensions())[0]-96) < 0.5, 'The fixture must initially trace the attached shadow');
  await shadows.check();
  const [width, height] = await dimensions();
  assert.ok(Math.abs(width-80) < 0.5 && Math.abs(height-40) < 0.5);
  const handles = page.locator('#photo-overlay circle');
  const outline = () => handles.evaluateAll(nodes => nodes.map(node =>
    [Number(node.getAttribute('cx')), Number(node.getAttribute('cy'))]));
  assert.equal(await handles.count(), 4);
  await page.locator('#photo-confirm').check();
  await handles.first().focus();
  await handles.first().press('ArrowDown');
  await handles.first().press('ArrowDown');
  assert.equal(await page.locator('#photo-confirm').isChecked(), false);
  assert.equal(await page.locator('#photo-next-2').isDisabled(), true);
  const beforeDrag = await outline();
  await handles.first().scrollIntoViewIfNeeded();
  const handleBox = await handles.first().boundingBox();
  await page.mouse.move(handleBox.x+handleBox.width/2, handleBox.y+handleBox.height/2);
  await page.mouse.down();
  await page.mouse.move(handleBox.x+handleBox.width/2+8, handleBox.y+handleBox.height/2+8, { steps: 4 });
  await page.mouse.up();
  assert.notDeepEqual(await outline(), beforeDrag);
  await page.locator('#photo-undo').click();
  assert.deepEqual(await outline(), beforeDrag, 'A complete drag must undo in one operation');

  await page.locator('#photo-confirm').check();
  await page.locator('#photo-add-point').click();
  const midpoint = await page.locator('#photo-overlay').evaluate(node => {
    const [first, last] = [node.querySelector('circle'), [...node.querySelectorAll('circle')].at(-1)];
    const x = (Number(first.getAttribute('cx'))+Number(last.getAttribute('cx')))/2;
    const y = (Number(first.getAttribute('cy'))+Number(last.getAttribute('cy')))/2;
    const point = new DOMPoint(x, y).matrixTransform(node.getScreenCTM());
    return { x: point.x, y: point.y };
  });
  await page.mouse.click(midpoint.x, midpoint.y);
  assert.equal(await handles.count(), 5, 'Adding on the closing edge must insert, not retrace');
  assert.equal(await page.locator('#photo-add-point').getAttribute('aria-pressed'), 'false');
  assert.equal(await page.locator('#photo-confirm').isChecked(), false);
  const artifacts = process.env.MAKERPANEL_TEST_ARTIFACTS;
  if (artifacts) {
    await mkdir(artifacts, { recursive: true });
    await page.locator('#photo-phase-2').screenshot({ path: resolve(artifacts, 'photo-fit-outline-editor.png') });
  }
  await page.locator('#photo-add-point').click();
  await page.locator('#photo-add-point').press('Escape');
  assert.equal(await page.locator('#photo-add-point').getAttribute('aria-pressed'), 'false');
  await page.locator('#photo-delete-point').click();
  assert.equal(await handles.count(), 4);
  await page.locator('#photo-undo').click();
  assert.equal(await handles.count(), 5);
  await page.locator('#photo-simplify').click();
  assert.equal(await handles.count(), 4, 'Simplification must remove the collinear inserted point');
  await page.locator('#photo-undo').click();
  assert.equal(await handles.count(), 5);
  await handles.last().press('Delete');
  assert.equal(await handles.count(), 4);
  await page.locator('#photo-confirm').check();
  await handles.first().press('Backspace');
  assert.equal(await handles.count(), 3);
  assert.equal(await page.locator('#photo-confirm').isChecked(), false);
  assert.equal(await page.locator('#photo-delete-point').isDisabled(), true);
  await page.locator('#photo-overlay circle[aria-pressed="true"]').press('Delete');
  assert.equal(await handles.count(), 3);
  assert.match(await page.locator('#photo-edit-status').textContent(), /at least three points/);
  await page.locator('#photo-overlay circle[aria-pressed="true"]').press('Insert');
  assert.equal(await handles.count(), 4);
  assert.equal(await page.locator('#photo-delete-point').isDisabled(), false);

  const beforeFailure = await outline();
  await page.locator('#photo-threshold').evaluate(input => {
    input.value = '25';
    input.dispatchEvent(new Event('input'));
  });
  assert.match(await page.locator('#photo-outline-status').textContent(), /No complete object/);
  assert.equal(await handles.count(), 0);
  await page.locator('#photo-undo').click();
  assert.deepEqual(await outline(), beforeFailure, 'A failed retrace must not permanently lose manual edits');
});

test('photo-fit detects existing targets without matching print settings and preserves a trace when settings change', { timeout: 60000 }, async t => {
  const origin = await serveSite(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  for (const [index, target] of [
    { paper: 'a4', width: 60, height: 300, orientation: 'portrait', cols: 1, rows: 2 },
    { paper: 'letter', width: 300, height: 60, orientation: 'landscape', cols: 2, rows: 1 },
  ].entries()) {
    await page.goto(`${origin}${base}photo-fit.html`);
    await page.waitForFunction(() => window.AR && !document.querySelector('#photo-print').disabled);
    const photo = await page.evaluate(async ({ paper, width, height, rotate }) => {
      const { makeBoard, dictionaryName } = await import('./js/photo-fit-geometry.mjs');
      const board = makeBoard(paper, width, height), scale = 3, padding = 45;
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(board.cols*board.tileWidth*scale+2*padding);
      canvas.height = Math.ceil(board.rows*board.tileHeight*scale+2*padding);
      const context = canvas.getContext('2d');
      context.fillStyle = 'white';
      context.fillRect(0, 0, canvas.width, canvas.height);
      const dictionary = new window.AR.Dictionary(dictionaryName);
      for (const marker of board.markers) {
        const url = URL.createObjectURL(new Blob([dictionary.generateSVG(marker.id)], { type: 'image/svg+xml' }));
        try {
          const image = new Image();
          image.src = url;
          await image.decode();
          const size = board.tagSize*10/8;
          context.drawImage(image, padding+(marker.x-size/2)*scale, padding+(marker.y-size/2)*scale, size*scale, size*scale);
        } finally {
          URL.revokeObjectURL(url);
        }
      }
      context.fillStyle = '#222';
      context.fillRect(padding+(board.scan.x+12)*scale, padding+(board.scan.y+12)*scale, 80*scale, 40*scale);
      if (!rotate) return canvas.toDataURL('image/png').split(',')[1];
      const rotated = document.createElement('canvas');
      rotated.width = canvas.height;
      rotated.height = canvas.width;
      const rotatedContext = rotated.getContext('2d');
      rotatedContext.translate(rotated.width, 0);
      rotatedContext.rotate(Math.PI/2);
      rotatedContext.drawImage(canvas, 0, 0);
      return rotated.toDataURL('image/png').split(',')[1];
    }, { ...target, rotate: index === 1 });
    if (index === 1) {
      await page.locator('#photo-paper').selectOption('a4');
      await page.locator('#photo-width').fill('0');
      assert.equal(await page.locator('#photo-print').isDisabled(), true);
    }
    assert.equal(await page.locator('#photo-stage-2').isDisabled(), false);
    await page.locator('#photo-next-1').click();
    assert.equal(await page.locator('#photo-choose').isDisabled(), false);
    await page.locator('#photo-image').setInputFiles({ name: 'existing-target.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64') });
    await page.waitForFunction(() => !document.querySelector('#photo-capture-status').textContent.startsWith('Reading'));
    assert.match(await page.locator('#photo-capture-status').textContent(), /12 markers\. Worst held-out marker check:/);
    assert.equal(await page.locator('#photo-matching-target').textContent(),
      `Detected target: ${target.paper.toUpperCase()}, ${target.orientation}, ${target.cols} across by ${target.rows} down.`);
    const outline = await page.locator('#photo-outline-status').textContent();
    const dimensions = outline.match(/width (\d+\.\d+) mm × height (\d+\.\d+) mm/);
    assert.ok(dimensions, outline);
    assert.ok(Math.abs(Number(dimensions[1])-80) < 0.5 && Math.abs(Number(dimensions[2])-40) < 0.5, outline);
    await page.locator('#photo-confirm').check();
    await page.locator('#photo-stage-1').click();
    await page.locator('#photo-width').fill('2000');
    await page.locator('#photo-height').fill('2000');
    await page.locator('#photo-stage-2').click();
    assert.equal(await page.locator('#photo-outline-status').textContent(), outline);
    assert.equal(await page.locator('#photo-filename').textContent(), 'existing-target.png');
    assert.equal(await page.locator('#photo-confirm').isChecked(), true);
    assert.equal(await page.locator('#photo-stage-3').isDisabled(), false);
    if (process.env.MAKERPANEL_TEST_ARTIFACTS) {
      await mkdir(process.env.MAKERPANEL_TEST_ARTIFACTS, { recursive: true });
      await page.screenshot({ path: resolve(process.env.MAKERPANEL_TEST_ARTIFACTS, `photo-fit-detected-${target.paper}.png`), fullPage: true });
    }
  }
});

test('photo-fit detects softly focused targets across photo resolutions without changing measured dimensions', { timeout: 120000 }, async t => {
  const origin = await serveSite(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(`${origin}${base}photo-fit.html`);
  await page.waitForFunction(() => window.AR && !document.querySelector('#photo-print').disabled);
  await page.locator('#photo-next-1').click();
  const photos = await page.evaluate(async () => {
    const { makeBoard, dictionaryName, detectBoard } = await import('./js/photo-fit-geometry.mjs');
    const board = makeBoard('letter', 150, 60), dictionary = new AR.Dictionary(dictionaryName);
    const original = document.createElement('canvas');
    original.width = 1100;
    original.height = 768;
    const context = original.getContext('2d');
    context.fillStyle = '#dedbd6';
    context.fillRect(0, 0, original.width, original.height);
    const scale = 1010 / board.tileWidth, left = 45, top = (original.height - board.tileHeight * scale) / 2;
    for (const marker of board.markers) {
      const image = new Image();
      const svg = dictionary.generateSVG(marker.id).replaceAll('white', '#dedbd6').replaceAll('black', '#20221f');
      image.src = `data:image/svg+xml;base64,${btoa(svg)}`;
      await image.decode();
      const size = board.tagSize * 10 / 8;
      context.drawImage(image, left + (marker.x-size/2)*scale, top + (marker.y-size/2)*scale, size*scale, size*scale);
    }
    context.fillStyle = '#222';
    context.fillRect(left + (board.scan.x+12)*scale, top + (board.scan.y+12)*scale, 80*scale, 40*scale);
    const softened = document.createElement('canvas');
    softened.width = original.width;
    softened.height = original.height;
    const softenedContext = softened.getContext('2d');
    softenedContext.filter = 'blur(1.7px)';
    softenedContext.drawImage(original, 0, 0);
    const photos = [];
    for (const [width, rotated] of [[800, false], [1100, false], [1800, false], [2200, true], [4400, true]]) {
      const height = Math.round(original.height * width / original.width);
      const canvas = document.createElement('canvas');
      canvas.width = rotated ? height : width;
      canvas.height = rotated ? width : height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (rotated) { context.translate(canvas.width, 0); context.rotate(Math.PI/2); }
      context.drawImage(softened, 0, 0, width, height);
      let singlePassFailure = '';
      if (width === 1800) {
        try {
          detectBoard(new AR.Detector({ dictionaryName, maxHammingDistance: 2 })
            .detect(context.getImageData(0, 0, canvas.width, canvas.height)));
        } catch (error) { singlePassFailure = error.message; }
      }
      photos.push({ width, singlePassFailure, png: canvas.toDataURL('image/png').split(',')[1] });
    }
    return photos;
  });
  assert.match(photos.find(photo => photo.width === 1800).singlePassFailure, /Could not identify a MakerPanel target/,
    'The fixture must reproduce the real detector failure, not just simulate a failed detector.');
  for (const { width, png } of photos) {
    await page.locator('#photo-image').setInputFiles({
      name: `soft-target-${width}.png`, mimeType: 'image/png', buffer: Buffer.from(png, 'base64'),
    });
    await page.waitForFunction(() => !document.querySelector('#photo-capture-status').textContent.startsWith('Reading'));
    const status = await page.locator('#photo-capture-status').textContent();
    assert.match(status, /8 markers\. Worst held-out marker check:/, `${width}px: ${status}`);
    assert.doesNotMatch(status, /Warning:/, 'A change in upload resolution must not degrade this target calibration.');
    assert.equal(await page.locator('#photo-matching-target').textContent(),
      'Detected target: LETTER, landscape, 1 across by 1 down.');
    const outline = await page.locator('#photo-outline-status').textContent();
    const dimensions = outline.match(/width (\d+\.\d+) mm × height (\d+\.\d+) mm/);
    assert.ok(dimensions, `${width}px: ${outline}`);
    assert.ok(Math.abs(Number(dimensions[1])-80) < 0.75 && Math.abs(Number(dimensions[2])-40) < 0.75,
      `${width}px: ${outline}`);
    await page.locator('#photo-confirm').check();
    assert.equal(await page.locator('#photo-stage-3').isDisabled(), false);
  }

  const blank = await sharp({ create: { width: 2200, height: 1536, channels: 3, background: 'white' } }).png().toBuffer();
  await page.evaluate(() => {
    const detect = AR.Detector.prototype.detect;
    window.detectionAttempts = 0;
    AR.Detector.prototype.detect = function (...args) { window.detectionAttempts++; return detect.apply(this, args); };
  });
  await page.locator('#photo-image').setInputFiles({ name: 'no-target.png', mimeType: 'image/png', buffer: blank });
  await page.waitForFunction(() => !document.querySelector('#photo-capture-status').textContent.startsWith('Reading'));
  assert.match(await page.locator('#photo-capture-status').textContent(), /No ArUco markers detected/);
  const attempts = await page.evaluate(() => window.detectionAttempts);
  assert.ok(attempts > 1 && attempts <= 3, 'Missing targets must exhaust a bounded number of detection attempts.');
  assert.equal(await page.locator('#photo-trace-tools').isVisible(), false);
  assert.equal(await page.locator('#photo-stage-3').isDisabled(), true);

  for (const problem of ['geometry', 'duplicate']) {
    await page.evaluate(async problem => {
      const { makeBoard } = await import('./js/photo-fit-geometry.mjs');
      const board = makeBoard('letter', 150, 60);
      window.detectionAttempts = 0;
      AR.Detector.prototype.detect = function () {
        window.detectionAttempts++;
        const detections = board.markers.map(({ id, x, y }) => ({
          id, corners: [[-12,-12], [12,-12], [12,12], [-12,12]]
            .map(([dx, dy]) => ({ x: 4*(x+dx)+40, y: 4*(y+dy)+40 })),
        }));
        if (window.detectionAttempts === 1) {
          if (problem === 'geometry') detections[1].corners.forEach(point => { point.x += 40; });
          else detections.push({
            id: detections[0].id, corners: detections[0].corners.map(({ x, y }) => ({ x: x+600, y })),
          });
        }
        return detections;
      };
    }, problem);
    await page.locator('#photo-image').setInputFiles({
      name: `${problem}-error.png`, mimeType: 'image/png', buffer: blank,
    });
    await page.waitForFunction(() => !document.querySelector('#photo-capture-status').textContent.startsWith('Reading'));
    assert.match(await page.locator('#photo-capture-status').textContent(),
      problem === 'geometry' ? /Marker check failed/ : /Duplicate target markers/);
    assert.equal(await page.evaluate(() => window.detectionAttempts), 1,
      'A smaller image must not bypass a known invalid target.');
    assert.equal(await page.locator('#photo-stage-3').isDisabled(), true);
  }

  await page.evaluate(() => {
    window.detectionAttempts = 0;
    AR.Detector.prototype.detect = function () {
      window.detectionAttempts++;
      throw new Error('Detector unavailable');
    };
  });
  await page.locator('#photo-image').setInputFiles({ name: 'detector-error.png', mimeType: 'image/png', buffer: blank });
  await page.waitForFunction(() => !document.querySelector('#photo-capture-status').textContent.startsWith('Reading'));
  assert.equal(await page.locator('#photo-capture-status').textContent(), 'Detector unavailable');
  assert.equal(await page.evaluate(() => window.detectionAttempts), 1, 'Unexpected detector errors must not be hidden by retries.');
});

test('photo-fit stages print, trace to SVG, customize, export and prepare sharing on-device', { timeout: 900000 }, async t => {
  const origin = await serveSite(t);
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ acceptDownloads: true });
  const errors = [], external = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    const url = new URL(request.url());
    if (['http:', 'https:'].includes(url.protocol) && url.origin !== origin) external.push(url.href);
  });
  await page.addInitScript(() => { window.print = () => {}; });
  await page.goto(`${origin}${base}create-panel.html`);
  await page.getByRole('link', { name: 'Start with a photo' }).click();
  assert.equal(await page.locator('#photo-width').isVisible(), true);
  await page.locator('#photo-target-status').filter({ hasText: 'landscape' }).waitFor();
  assert.match(await page.locator('#photo-target-status').textContent(), /1 sheet\(s\), 1 across by 1 down, landscape/);
  assert.equal(await page.locator('#photo-stage-3').isDisabled(), true);
  const firstTab = page.getByRole('tab', { name: /1\. Print Calibration Target/ });
  const secondTab = page.getByRole('tab', { name: /2\. Photograph and trace/ });
  await firstTab.press('End');
  assert.equal(await secondTab.getAttribute('aria-selected'), 'true');
  assert.equal(await page.getByRole('tabpanel', { name: /2\. Photograph and trace/ }).isVisible(), true);
  await secondTab.press('ArrowRight');
  assert.equal(await firstTab.getAttribute('aria-selected'), 'true', 'Keyboard navigation must skip the disabled third tab');
  await firstTab.press('ArrowLeft');
  await secondTab.press('Home');
  assert.equal(await firstTab.getAttribute('tabindex'), '0');
  assert.equal(await secondTab.getAttribute('tabindex'), '-1');
  await page.locator('#photo-width').fill('0');
  assert.equal(await page.locator('#photo-next-1').isDisabled(), false);
  assert.equal(await page.locator('#photo-stage-2').isDisabled(), false);
  await page.locator('#photo-width').fill('150');
  await page.locator('#photo-height').fill('60');
  assert.match(await page.locator('#photo-target-status').textContent(), /1 sheet\(s\), 1 across by 1 down, landscape/);
  await page.locator('#photo-open-target').click();
  assert.match(await page.locator('#photo-target-summary').textContent(), /150 × 60 mm object/);
  await page.getByRole('button', { name: 'Print or save target PDF' }).click();
  assert.equal(await page.locator('.photo-fit-sheet').count(), 1);
  const singlePage = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  assert.equal((singlePage.match(/\/Type \/Page\b/g) || []).length, 1);
  const mediaBox = singlePage.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);
  assert.ok(mediaBox, 'PDF must declare a page size');
  assert.ok(Math.abs(Number(mediaBox[1]) - 792) < 1 && Math.abs(Number(mediaBox[2]) - 612) < 1,
    'PDF must use landscape Letter at actual size');
  await page.locator('#photo-close-target').click();
  await page.locator('#photo-width').fill('245');
  await page.locator('#photo-height').fill('270');
  await page.locator('#photo-open-target').click();
  await page.getByRole('button', { name: 'Print or save target PDF' }).click();
  assert.equal(await page.locator('.photo-fit-sheet').count(), 4);
  const photo = await page.evaluate(async () => {
    const { makeBoard } = await import('./js/photo-fit-geometry.mjs');
    const board = makeBoard('letter', 245, 270);
    const canvas = document.createElement('canvas');
    const scale = 3;
    canvas.width = Math.ceil(board.cols * board.tileWidth * scale + 90);
    canvas.height = Math.ceil(board.rows * board.tileHeight * scale + 90);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const [index, sheet] of [...document.querySelectorAll('.photo-fit-sheet')].entries()) {
      const { col, row } = board.tiles[index];
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(sheet)], { type: 'image/svg+xml' }));
      try {
        const image = new Image();
        image.src = url;
        await image.decode();
        const sx = image.naturalWidth / (board.pageWidth - 1);
        const sy = image.naturalHeight / (board.pageHeight - 1);
        ctx.drawImage(image, sx*board.margin, sy*board.margin, sx*board.tileWidth, sy*board.tileHeight,
          45+col*board.tileWidth*scale, 45+row*board.tileHeight*scale, board.tileWidth*scale, board.tileHeight*scale);
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    ctx.fillStyle = '#222';
    ctx.fillRect(250, 200, 660, 780); // 220 × 260 mm, spanning both joins.
    ctx.fillStyle = 'white';
    ctx.fillRect(790, 200, 120, 150); // An asymmetric notch.
    const flat = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const warped = ctx.createImageData(canvas.width, canvas.height);
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const z = 1 + .000015*x - .000035*y;
        const u = Math.round((x - .017*y - 10) / z), v = Math.round((y + .02*x - 15) / z);
        const i = 4*(y*canvas.width+x);
        const value = u >= 0 && u < canvas.width && v >= 0 && v < canvas.height ? flat.data[4*(v*canvas.width+u)] : 255;
        warped.data.set([value,value,value,255], i);
      }
    }
    ctx.putImageData(warped, 0, 0);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  const pdf = await page.pdf({ preferCSSPageSize: true });
  assert.equal((pdf.toString('latin1').match(/\/Type \/Page\b/g) || []).length, 4);
  await page.locator('#photo-close-target').click();
  await page.locator('#photo-next-1').click();
  assert.equal(await page.locator('#photo-stage-2').getAttribute('aria-current'), 'step');
  assert.equal(await page.locator('#photo-camera').isVisible(), false);
  assert.equal(await page.locator('input[type="file"]').count(), 1);
  assert.equal(await page.locator('#photo-filename').textContent(), 'No file chosen');
  await page.locator('#photo-image').setInputFiles({ name: 'device.heic', mimeType: 'image/heic', buffer: Buffer.from('unsupported') });
  assert.match(await page.locator('#photo-capture-status').textContent(), /PNG or JPG.*HEIC is not supported/);
  assert.equal(await page.locator('#photo-stage-3').isDisabled(), true);
  await page.locator('#photo-image').setInputFiles({ name: 'target.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64') });
  await page.waitForFunction(() => !document.querySelector('#photo-capture-status').textContent.startsWith('Reading'));
  const captureStatus = await page.locator('#photo-capture-status').textContent();
  assert.match(captureStatus, /16 markers\. Worst held-out marker check:/);
  const outline = await page.locator('#photo-outline-status').textContent();
  const dimensions = outline.match(/width (\d+\.\d+) mm × height (\d+\.\d+) mm/);
  assert.ok(dimensions, outline);
  assert.ok(Math.abs(Number(dimensions[1])-220) < 1 && Math.abs(Number(dimensions[2])-260) < 1, outline);
  assert.equal(await page.locator('#photo-rectified').isVisible(), true);
  assert.equal(await page.locator('#photo-filename').textContent(), 'target.png');
  const pendingHelp = page.waitForEvent('popup');
  await page.getByRole('link', { name: 'Troubleshooting and how it works (opens in a new tab)', exact: true }).click();
  const help = await pendingHelp;
  await help.waitForLoadState();
  assert.equal(await help.getByRole('heading', { name: /^Photo to panel: troubleshooting/ }).isVisible(), true);
  assert.equal(await help.getByRole('heading', { name: /^How it works/ }).isVisible(), true);
  await help.close();
  assert.equal(await page.locator('#photo-stage-2').getAttribute('aria-selected'), 'true');
  assert.equal(await page.locator('#photo-filename').textContent(), 'target.png');
  assert.equal(await page.locator('#photo-outline-status').textContent(), outline,
    'Opening troubleshooting must preserve the uploaded photo and traced outline');
  const confirm = page.locator('#photo-confirm');
  await confirm.check();
  assert.equal(await page.locator('#photo-stage-3').isDisabled(), false);
  await page.locator('#photo-threshold').evaluate(input => {
    input.value = '25';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  assert.equal(await confirm.isChecked(), false);
  assert.equal(await page.locator('#photo-next-2').isDisabled(), true);
  await page.locator('#photo-threshold').evaluate(input => {
    input.value = '135';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await confirm.check();
  await page.locator('#photo-overlay circle').first().press('ArrowDown');
  assert.equal(await confirm.isChecked(), false);
  await page.getByRole('button', { name: 'Reset to automatic trace' }).click();
  await confirm.check();
  const artifacts = process.env.MAKERPANEL_TEST_ARTIFACTS;
  if (artifacts) {
    await mkdir(artifacts, { recursive: true });
    await page.screenshot({ path: resolve(artifacts, 'photo-fit-trace.png'), fullPage: true });
  }
  await page.locator('#photo-next-2').click();
  assert.equal(await page.locator('#photo-stage-3').getAttribute('aria-current'), 'step');
  assert.equal((await page.locator('#photo-phase-3').innerText()).trim(), '',
    'Stage three must show the customizer without introductory text or a Back button');
  const frame = await (await page.locator('#photo-customizer').elementHandle()).contentFrame();
  const ready = async (customizer = frame) => {
    await customizer.waitForFunction(() => {
      const status = document.querySelector('#customizer-status');
      return status && (status.dataset.error === 'true' ||
        !document.querySelector('#customizer-workspace').hidden &&
        !document.querySelector('#customizer-fields').disabled &&
        document.querySelector('#preview-viewport').getAttribute('aria-busy') === 'false');
    }, undefined, { timeout: 110000 });
    assert.notEqual(await customizer.locator('#customizer-status').getAttribute('data-error'), 'true',
      await customizer.locator('#customizer-status').textContent());
  };
  await ready();
  const fitsFrame = async () => {
    await page.waitForFunction(() => {
      const frame = document.querySelector('#photo-customizer'), root = frame.contentDocument?.documentElement;
      return root && root.scrollHeight <= root.clientHeight + 1 &&
        root.scrollWidth <= root.clientWidth + 1 &&
        Math.abs(frame.clientHeight - frame.contentDocument.body.getBoundingClientRect().height) <= 1;
    }, undefined, { timeout: 10000 });
  };
  await fitsFrame();
  const wideHeight = await page.locator('#photo-customizer').evaluate(node => node.clientHeight);
  await page.setViewportSize({ width: 390, height: 844 });
  await fitsFrame();
  const narrowHeight = await page.locator('#photo-customizer').evaluate(node => node.clientHeight);
  assert.ok(narrowHeight > wideHeight, 'The iframe must expand for the stacked mobile layout');
  await page.setViewportSize({ width: 1280, height: 720 });
  await fitsFrame();
  assert.ok(await page.locator('#photo-customizer').evaluate(node => node.clientHeight) < narrowHeight,
    'The iframe must shrink again when the side-by-side layout returns');
  assert.equal(await frame.locator('#renderCanvas').isVisible(), true);
  assert.equal(await frame.locator('#svg-preview').isVisible(), false);
  assert.equal(await frame.getByRole('button', { name: 'Download your design', exact: true }).isEnabled(), true);
  assert.equal(await frame.getByRole('button', { name: 'Download STL', exact: true }).count(), 0);
  assert.equal(await frame.locator('[name="part"] option:checked').textContent(), 'assembly');
  assert.equal(await frame.getByRole('spinbutton', { name: 'Object thickness (mm)', exact: true }).inputValue(), '8');
  assert.equal(await frame.getByRole('spinbutton', { name: 'Upper lip overlap (mm)', exact: true }).inputValue(), '2.5');
  assert.equal(await frame.getByRole('spinbutton', { name: 'Lip thickness (mm)', exact: true }).inputValue(), '2');
  assert.equal(await frame.getByRole('spinbutton', { name: 'Print bed width (mm)', exact: true }).inputValue(), '300');
  assert.equal(await frame.getByRole('spinbutton', { name: 'Print bed depth (mm)', exact: true }).inputValue(), '300');
  assert.equal(await frame.locator('[name="horizontalPitch"]').inputValue(), '48');
  const height = frame.locator('[name="verticalUnits"]');
  assert.equal(await height.inputValue(), '7');
  assert.equal(await height.getAttribute('step'), '0.5');
  const canvas = frame.locator('#renderCanvas');
  await canvas.scrollIntoViewIfNeeded();
  const canvasBox = await canvas.boundingBox();
  await page.mouse.move(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2);
  const pageView = () => page.evaluate(() => ({
    width: innerWidth, height: innerHeight, pixelRatio: devicePixelRatio,
    scale: visualViewport.scale, top: window.scrollY,
  }));
  const fittedRadius = await frame.evaluate(() => window.BABYLON.Engine.Instances[0].scenes[0].activeCamera.radius);
  for (const scale of [0.25, 1, 4]) {
    await frame.evaluate(radius => {
      window.BABYLON.Engine.Instances[0].scenes[0].activeCamera.radius = radius;
    }, fittedRadius * scale);
    for (const deltaY of [-20, 20, -120, 120]) {
      const beforeView = await pageView();
      const beforeRadius = await frame.evaluate(() => window.BABYLON.Engine.Instances[0].scenes[0].activeCamera.radius);
      await canvas.evaluate(node => {
        delete node.dataset.wheelPrevented;
        node.addEventListener('wheel', event => {
          node.dataset.wheelPrevented = String(event.defaultPrevented);
        }, { once: true });
      });
      await page.keyboard.down('Control');
      try {
        await page.mouse.wheel(0, deltaY);
      } finally {
        await page.keyboard.up('Control');
      }
      await frame.waitForFunction(({ beforeRadius, deltaY }) => {
        const camera = window.BABYLON.Engine.Instances[0].scenes[0].activeCamera;
        return (deltaY < 0 ? camera.radius < beforeRadius : camera.radius > beforeRadius) &&
          Math.abs(camera.inertialRadiusOffset) < 0.001;
      }, { beforeRadius, deltaY });
      const afterRadius = await frame.evaluate(() => window.BABYLON.Engine.Instances[0].scenes[0].activeCamera.radius);
      const fraction = Math.abs(afterRadius - beforeRadius) / beforeRadius;
      const [minimum, maximum] = Math.abs(deltaY) === 20 ? [0.02, 0.08] : [0.1, 0.35];
      assert.ok(fraction >= minimum && fraction <= maximum,
        `Pinch delta ${deltaY} must produce responsive, controlled zoom at radius ${beforeRadius}; changed by ${fraction}`);
      assert.equal(await canvas.getAttribute('data-wheel-prevented'), 'true',
        'Trackpad-style Ctrl+wheel gestures must cancel browser page zoom over the model');
      assert.deepEqual(await pageView(), beforeView, 'Pinching the model must not zoom or scroll the containing page');
    }
  }
  const outsideCancelled = await frame.locator('.customizer-preview-tools p').first().evaluate(node => {
    const event = new WheelEvent('wheel', { deltaY: -120, ctrlKey: true, bubbles: true, cancelable: true });
    node.dispatchEvent(event);
    return event.defaultPrevented;
  });
  assert.equal(outsideCancelled, false, 'Browser zoom gestures outside the model must remain available');
  await frame.getByRole('button', { name: 'Reset view', exact: true }).click();
  if (artifacts) {
    await frame.locator('#customizer-workspace').screenshot({ path: resolve(artifacts, 'photo-fit-clamshell.png') });
  }
  const renderParts = async (customizer, tokens) => {
    const result = customizer.page().waitForEvent('download', { timeout: 110000 });
    await customizer.getByRole('button', { name: 'Download your design', exact: true }).click();
    const download = await result;
    await ready(customizer);
    const zip = await JSZip.loadAsync(await readFile(await download.path()));
    const { configuration } = JSON.parse(await zip.file('settings.json').async('string'));
    const libraryFiles = Object.fromEntries(await Promise.all(Object.keys(zip.files)
      .filter(name => /\.(scad|svg)$/.test(name)).map(async name => [`/workspace/${name}`, await zip.file(name).async('base64')])));
    const files = new Map();
    for (const token of tokens) {
      const bytes = Buffer.from(await customizer.evaluate(async ({ configuration, libraryFiles, token }) => {
        const result = await window.babylon_ros.convertOpenSCAD({
          scadContent: '', filename: 'photo-fit.scad', input: '/workspace/photo-fit.scad', libraryFiles,
          exportFormat: 'stl', timeout: 110000, parameterOverrides: { ...configuration, part: token },
          openscadScriptUrl: window.__BABYLON_ROS_OPENSCAD_URL,
        });
        if (!result.success || !result.outputData) throw new Error(result.error || `Could not render ${token}`);
        return Array.from(new Uint8Array(result.outputData));
      }, { configuration, libraryFiles, token }));
      const size = stlSize(bytes);
      assert.ok(size[0] <= configuration.print_bed_width + 0.0001 &&
        size[1] <= configuration.print_bed_depth + 0.0001, `${token} must fit the configured print bed`);
      files.set(token, bytes);
    }
    return { files, svg: await zip.file('traced-object.svg').async('string') };
  };
  const archives = new Map();
  const saveSTL = async (customizer = frame) => {
    const configuration = await customizer.locator('#customizer-form [name]').evaluateAll(inputs =>
      Object.fromEntries(inputs.map(input => [input.name, input.type === 'checkbox' ? input.checked : input.value])));
    const { part, ...shape } = configuration;
    const key = JSON.stringify(shape);
    let cached = archives.get(customizer);
    if (cached?.key !== key) {
      const expected = Number(configuration.verticalUnits) === 7
        ? ['makerpanel_0x0', 'makerpanel_0x1', 'bottom'] : ['makerpanel', 'bottom'];
      const { svg, files } = await renderParts(customizer, expected);
      assert.equal(await customizer.locator('[name="part"]').inputValue(), part,
        'Downloading the design must not change the preview selection');
      cached = { key, svg, files: ['makerpanel', 'bottom'].map(name => [
        name, combinedStl([...files].filter(([token]) => token === name || token.startsWith(`${name}_`)).map(([, bytes]) => bytes)),
      ]) };
      archives.set(customizer, cached);
    }
    const selected = await customizer.locator('[name="part"] option:checked').textContent();
    return selected === 'assembly' ? combinedStl(cached.files.map(([, bytes]) => bytes))
      : cached.files.find(([name]) => name === selected)[1];
  };
  const captureGeometry = async filename => {
    await frame.getByRole('button', { name: 'Reset view', exact: true }).click();
    await page.evaluate(() => {
      const top = document.querySelector('#photo-customizer').getBoundingClientRect().top + window.scrollY;
      window.scrollTo({ top: top - 110, behavior: 'instant' });
    });
    await frame.locator('#renderCanvas').screenshot({ path: resolve(artifacts, filename) });
  };
  const previewTop = () => frame.locator('#preview-viewport').evaluate(node => node.getBoundingClientRect().top + window.scrollY);
  const beforeRenderTop = await previewTop();
  await frame.locator('[name="object_thickness"]').fill('12');
  await frame.locator('#preview-progress').waitFor({ state: 'visible' });
  assert.equal(await frame.locator('#customizer-status').isHidden(), true,
    'Preview rendering feedback must not create a header above the display');
  assert.equal(await previewTop(), beforeRenderTop, 'Starting a preview must not shift the display');
  await ready();
  assert.equal(await previewTop(), beforeRenderTop, 'Finishing a preview must not shift the display');
  const solid = stlSize(await saveSTL());
  const flatSvg = archives.get(frame).svg;
  assert.match(flatSvg, /<svg\b/);
  const flatDimensions = await frame.evaluate(text => {
    const svg = document.importNode(new DOMParser().parseFromString(text, 'image/svg+xml').documentElement, true);
    svg.style.position = 'absolute';
    svg.style.visibility = 'hidden';
    document.body.append(svg);
    try {
      const box = svg.getBBox(), view = svg.viewBox.baseVal;
      return [box.width * parseFloat(svg.getAttribute('width')) / view.width,
        box.height * parseFloat(svg.getAttribute('height')) / view.height];
    } finally {
      svg.remove();
    }
  }, flatSvg);
  assert.ok(Math.abs(flatDimensions[0] - 220) < 1 && Math.abs(flatDimensions[1] - 260) < 1,
    `SVG geometry must remain 220 × 260 mm: ${flatDimensions}`);
  assert.ok(Math.abs(solid[0]-48*5.08) < 0.01 && Math.abs(solid[1]-7*44.45) < 0.01);
  assert.ok(Math.abs(solid[2]-17.2) < 0.01);
  if (artifacts) {
    await frame.locator('#customizer-workspace').screenshot({ path: resolve(artifacts, 'photo-fit-solid-customizer.png') });
  }
  await frame.locator('[name="show_object"]').check();
  await frame.locator('#preview-progress').waitFor({ state: 'visible' });
  await ready();
  assert.equal(await frame.evaluate(() => {
    const meshes = window.BABYLON.Engine.Instances[0].scenes[0].meshes;
    return meshes.some(mesh => mesh.material?.name === 'traced-object-debug' &&
      mesh.material.alpha === 0.3 && !mesh.isPickable && mesh.getTotalVertices() > 0);
  }), true, 'Traced object must be a translucent, separate debug layer');
  const debugExport = await saveSTL();
  assert.equal(containsPoint(debugExport, [0, 0, 1]), false, 'Debug reference must not fill the exported cavity');
  if (artifacts) {
    await captureGeometry('photo-fit-debug.png');
  }
  const selectPart = async (part, customizer = frame) => {
    await customizer.locator('[name="part"]').selectOption({ label: part });
    await customizer.locator('#preview-progress').waitFor({ state: 'visible' });
    await ready(customizer);
  };
  await selectPart('makerpanel');
  assert.equal(await frame.evaluate(() => window.BABYLON.Engine.Instances[0].scenes[0].meshes
    .some(mesh => mesh.material?.name === 'traced-object-debug')), false, 'Debug layer belongs to the assembly only');
  const frontBytes = await saveSTL();
  const front = stlSize(frontBytes);
  assert.equal(front[2], 5);
  assert.equal(containsPoint(frontBytes, [0, 0, 1]), false, 'Traced object must be removed from the panel');
  assert.equal(containsPoint(frontBytes, [90, 105, 1]), true, 'An asymmetric notch must retain material, not use a rectangular cavity');
  const lipProbe = [-Number(dimensions[1])/2 + 3.5, 0, 4.5];
  assert.equal(containsPoint(frontBytes, lipProbe), false, 'Default 2.5 mm lip must leave this point open');
  await frame.locator('[name="upper_lip"]').fill('4.5');
  await frame.locator('#preview-progress').waitFor({ state: 'visible' });
  await ready();
  const widerLip = await saveSTL();
  assert.equal(containsPoint(widerLip, lipProbe), true, 'Increasing Upper lip must add retaining material over the object');
  if (artifacts) {
    await frame.locator('#customizer-workspace').screenshot({ path: resolve(artifacts, 'photo-fit-upper-lip.png') });
  }
  await selectPart('bottom');
  const back = stlSize(await saveSTL());
  await frame.locator('[name="object_thickness"]').fill('18');
  await frame.locator('#preview-progress').waitFor({ state: 'visible' });
  await ready();
  const deeperBack = stlSize(await saveSTL());
  assert.ok(Math.abs(deeperBack[2] - back[2] - 6) < 0.01, 'Object thickness must deepen the retainer by the requested amount');
  await selectPart('assembly');
  await frame.getByRole('checkbox', { name: 'Above MakerPanel only', exact: true }).check();
  await frame.getByRole('button', { name: 'Update preview', exact: true }).click();
  await frame.locator('#customizer-status[data-error="true"]')
    .filter({ hasText: 'Use at least 50 HP and 6.5 U' }).waitFor();
  await frame.locator('[name="horizontalPitch"]').fill('50');
  await frame.locator('#preview-progress').waitFor({ state: 'visible' });
  await ready();
  const aboveBytes = await saveSTL();
  assert.ok(stlBounds(aboveBytes).min[2] >= -0.00001, 'Above-only assembly must have no geometry below Z=0');
  assert.ok(Math.abs(stlSize(aboveBytes)[2] - 23.2) < 0.01);
  assert.equal(containsPoint(aboveBytes, [0, 0, 10]), false, 'Above-only mode must preserve the object cavity');
  await frame.locator('[name="tilt_angle"]').fill('5');
  await frame.locator('#preview-progress').waitFor({ state: 'visible' });
  await ready();
  const tiltedAbove = await saveSTL();
  assert.ok(stlBounds(tiltedAbove).min[2] >= -0.00001, 'Tilted above-only assembly must also stay above Z=0');
  assert.ok(stlSize(tiltedAbove)[2] <= 60);
  await fitsFrame();
  if (artifacts) {
    await captureGeometry('photo-fit-above-only.png');
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await frame.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({ path: resolve(artifacts, 'photo-fit-dark-tabs.png'), fullPage: true });
  }
  assert.equal(await frame.getByRole('textbox', { name: 'Device Name', exact: true }).count(), 0);
  assert.equal(await frame.getByRole('textbox', { name: 'Purchase Url', exact: true }).count(), 0);
  assert.match(await frame.locator('#photo-share-help').textContent(), /Design attachments.*wait for the upload/);
  await page.context().route('https://github.com/ranch-hand-robotics/makerpanel_contrib/issues/new?*',
    route => route.fulfill({ contentType: 'text/html', body: '<title>Share panel issue</title>' }));
  const pendingIssue = page.waitForEvent('popup');
  await frame.getByRole('link', { name: 'Share your design', exact: true }).click();
  const issuePage = await pendingIssue;
  await issuePage.waitForLoadState();
  const issue = new URL(issuePage.url());
  await issuePage.close();
  assert.equal(issue.pathname, '/ranch-hand-robotics/makerpanel_contrib/issues/new');
  assert.equal(issue.searchParams.get('template'), 'submit-panel.yml');
  assert.equal(issue.searchParams.has('device_name'), false);
  assert.equal(issue.searchParams.has('purchase_url'), false);
  const settings = JSON.parse(issue.searchParams.get('settings'));
  assert.equal(settings.object_thickness, 18);
  assert.equal(settings.upper_lip, 4.5);
  assert.equal(settings.part, 'assembly');
  assert.equal(settings.top_mount_only, true);
  assert.equal(settings.show_object, true);
  const pendingBundle = page.waitForEvent('download');
  await frame.getByRole('button', { name: 'Download your design', exact: true }).click();
  const zip = await JSZip.loadAsync(await readFile(await (await pendingBundle).path()));
  await ready();
  assert.ok(zip.file('traced-object.svg'));
  assert.ok(zip.file('makerpanel/panel.scad'));
  assert.ok(zip.file('makerpanel/joints.scad'));
  assert.ok(zip.file('photo-fit-tiles.scad'));
  assert.match(await zip.file('photo-fit.scad').async('string'), /include <photo-fit-clamshell.scad>/);
  assert.match(await zip.file('photo-fit-clamshell.scad').async('string'), /import\(outline_file, center=true\)/);
  assert.equal(zip.file('fixed-monitor-template.scad'), null, 'Photo projects must not depend on a gallery example');
  assert.deepEqual(JSON.parse(await zip.file('settings.json').async('string')),
    { configuration: settings });
  assert.equal(JSON.parse(await zip.file('customizer-preset.json').async('string')).parameterSets['Shared panel'].object_thickness, '18');
  assert.deepEqual(Object.keys(zip.files).filter(name => /\.(png|jpe?g)$/i.test(name)), ['svg-preview.png'],
    'Share only the generated SVG preview, never the source photograph');
  const preview = await zip.file('svg-preview.png').async('nodebuffer');
  const { data: pixels, info } = await sharp(preview).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height], [800, 800]);
  const pixel = (x, y) => [...pixels.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)];
  assert.deepEqual(pixel(400, 400), [0, 0, 0, 255], 'Preview must show the traced silhouette');
  assert.deepEqual(pixel(675, 80), [255, 255, 255, 255], 'Preview must preserve the asymmetric SVG notch');
  assert.deepEqual(pixel(150, 80), [0, 0, 0, 255]);
  const libraryFiles = Object.fromEntries(await Promise.all(Object.keys(zip.files)
    .filter(name => /\.(scad|svg)$/.test(name)).map(async name => [`/workspace/${name}`, await zip.file(name).async('base64')])));
  const sharedDefaults = await frame.evaluate(source => Object.fromEntries(
    window.babylon_ros.parseOpenSCADCustomizer(source).variables.map(variable => [variable.name, variable.defaultValue])),
  await zip.file('photo-fit.scad').async('string'));
  assert.deepEqual(sharedDefaults, settings, 'Sharing must also include source with its settings already applied');
  const empty = await frame.evaluate(async ({ libraryFiles, settings }) => window.babylon_ros.convertOpenSCAD({
    scadContent: '', filename: 'photo-fit.scad', input: '/workspace/photo-fit.scad', libraryFiles,
    exportFormat: 'stl', allowEmpty: true, timeout: 110000,
    parameterOverrides: { ...settings, part: 'makerpanel_1x1', print_bed_width: 100, print_bed_depth: 100 },
    openscadScriptUrl: window.__BABYLON_ROS_OPENSCAD_URL,
  }), { libraryFiles, settings });
  assert.equal(empty.success, true);
  assert.equal(empty.empty, true, 'An intentionally empty interior tile must be reported explicitly, not as a compiler failure');
  await page.getByRole('tab', { name: /2\. Photograph and trace/ }).click();
  await page.locator('#photo-stage-3').click();
  assert.equal(await frame.locator('[name="object_thickness"]').inputValue(), '18');
  await page.getByRole('tab', { name: /2\. Photograph and trace/ }).click();
  await page.evaluate(async () => {
    const { makeBoard } = await import('./js/photo-fit-geometry.mjs');
    const id = makeBoard('letter', 245, 270).markers[1].id;
    const detect = window.AR.Detector.prototype.detect;
    window.AR.Detector.prototype.detect = function (...args) {
      window.AR.Detector.prototype.detect = detect;
      const detections = detect.apply(this, args);
      for (const detection of detections.filter(marker => marker.id === id)) {
        for (const corner of detection.corners) corner.x += 9;
      }
      return detections;
    };
  });
  await page.locator('#photo-image').setInputFiles({ name: 'noisy-markers.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64') });
  await page.locator('#photo-capture-status').filter({ hasText: 'Warning: Approximate calibration' }).waitFor();
  assert.equal(await page.locator('#photo-trace-tools').isVisible(), true,
    'Moderate marker disagreement must allow tracing instead of rejecting an overhead photo');
  assert.equal(await confirm.isChecked(), false);
  assert.equal(await page.locator('#photo-stage-3').isDisabled(), true,
    'Approximate calibration must still require the user to check the measured outline');
  await confirm.check();
  assert.equal(await page.locator('#photo-stage-3').isDisabled(), false);
  const confirmedOutline = await page.locator('#photo-outline-status').textContent();
  const detectedTarget = await page.locator('#photo-matching-target').textContent();
  await page.locator('#photo-stage-1').click();
  await page.locator('#photo-paper').selectOption('a4');
  assert.equal(await page.locator('#photo-stage-3').isDisabled(), false,
    'Printing settings must not invalidate a trace calibrated from the photographed markers');
  assert.equal(await page.locator('#photo-outline-status').textContent(), confirmedOutline);
  assert.equal(await page.locator('#photo-matching-target').textContent(), detectedTarget);
  await page.locator('#photo-stage-2').click();
  assert.equal(await page.locator('#photo-filename').textContent(), 'noisy-markers.png');
  assert.equal(await page.locator('#photo-trace-tools').isVisible(), true);

  const compactPage = await browser.newPage({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  compactPage.on('pageerror', error => errors.push(error.message));
  await compactPage.addInitScript(() => sessionStorage.setItem('makerpanel-photo-fit:compact-fit', JSON.stringify({
    version: 1, outline: [[-76.625,-30], [76.625,-30], [76.625,30], [-76.625,30]],
  })));
  await compactPage.goto(`${origin}${base}customizer.html?photo=compact-fit`);
  const compactFrame = compactPage.mainFrame();
  await ready(compactFrame);
  assert.equal(await compactPage.locator('[name="horizontalPitch"]').inputValue(), '35');
  assert.equal(await compactPage.locator('[name="verticalUnits"]').inputValue(), '2');
  const captureCompact = async filename => {
    if (!artifacts) return;
    await compactPage.getByRole('button', { name: 'Reset view', exact: true }).click();
    await compactPage.evaluate(() => {
      const top = document.querySelector('#renderCanvas').getBoundingClientRect().top + window.scrollY;
      window.scrollTo({ top: top - 110, behavior: 'instant' });
    });
    await compactPage.locator('#renderCanvas').screenshot({ path: resolve(artifacts, filename) });
  };
  await captureCompact('photo-fit-35hp-2u-normal.png');
  const compactAssembly = await saveSTL(compactFrame);
  assert.deepEqual(stlSize(compactAssembly), [177.8, 88.9, 13.2],
    'The combined printable parts must honor exactly 35HP/2U, not silently enlarge them');
  assert.equal(containsPoint(compactAssembly, [0, 0, 1]), false);
  await selectPart('makerpanel', compactFrame);
  const compactFront = await saveSTL(compactFrame);
  await selectPart('bottom', compactFrame);
  const compactBack = await saveSTL(compactFrame);
  const rearBounds = stlBounds(compactBack);
  assert.ok(rearBounds.min[0] >= -177.8/2 && rearBounds.max[0] <= 177.8/2);
  assert.ok(rearBounds.min[1] >= -(88.9/2 - 11 - 0.3) && rearBounds.max[1] <= 88.9/2 - 11 - 0.3,
    'The underhanging retainer must leave both 11 mm rail strips clear, plus fit clearance');
  const checkFasteners = (front, back, x, y, frontZ, backZ) => {
    for (const side of [-1, 1]) for (const end of [-1, 1]) {
      assert.equal(containsPoint(front, [side*x, end*y, frontZ]), false, 'Shell must retain each rear fastener bore');
      assert.equal(containsPoint(back, [side*x, end*y, backZ]), false, 'Retainer bores must align with the shell');
      assert.equal(containsPoint(front, [side*(x+2.7), end*y, frontZ]), true, 'Shell must retain material around each bore');
      assert.equal(containsPoint(back, [side*(x+2.7), end*y, backZ]), true, 'Retainer pads must retain material around each bore');
      assert.equal(containsPoint(front, [side*(177.8-11)/2, end*(88.9-11)/2, 1]), false,
        'All four MakerRail mounting holes must remain open');
      assert.equal(containsPoint(front, [side*((177.8-11)/2-2.7), end*(88.9-11)/2, 1]), true,
        'Rail mounting holes must retain their surrounding material');
    }
  };
  checkFasteners(compactFront, compactBack, 160.45/2 + 9/2 - 1, 67.2/2 - 12, 1, -1);
  await compactPage.getByRole('checkbox', { name: 'Above MakerPanel only', exact: true }).check();
  await compactPage.locator('#preview-progress').waitFor({ state: 'visible' });
  await ready(compactFrame);
  await selectPart('assembly', compactFrame);
  await captureCompact('photo-fit-35hp-2u-above.png');
  const compactAbove = await saveSTL(compactFrame);
  assert.deepEqual(stlSize(compactAbove), [177.8, 88.9, 13.3]);
  assert.ok(stlBounds(compactAbove).min[2] >= -0.00001);
  assert.equal(containsPoint(compactAbove, [0, 0, 8]), false, 'Compact above-only retainer must preserve the cavity');
  await selectPart('makerpanel', compactFrame);
  const compactAboveFront = await saveSTL(compactFrame);
  await selectPart('bottom', compactFrame);
  const compactAboveBack = await saveSTL(compactFrame);
  checkFasteners(compactAboveFront, compactAboveBack, 160.45/2 - 12, 67.2/2 - 2 + 9/2 - 1, 6, 3.2);
  const checkBlindPilots = (front, back, positions) => {
    for (const [x, y] of positions) {
      for (const [dx, dy] of [[0,0], [1.2,0], [-1.2,0], [0,1.2], [0,-1.2]]) {
        const surfaces = verticalIntersections(front, x + dx, y + dy);
        assert.ok(surfaces.length >= 2, 'The pilot must end in a solid closed cap');
        const pilotEnd = surfaces.findIndex(z => Math.abs(z - 10.1) < 0.0001);
        assert.ok(pilotEnd >= 0 && pilotEnd % 2 === 0,
          `Blind pilot must end in solid material 6 mm above its 4.1 mm entry: ${JSON.stringify({ x, y, dx, dy, surfaces })}`);
        assert.ok(surfaces[pilotEnd + 1] - surfaces[pilotEnd] >= 1.2 - 0.0001,
          'The top must remain closed by at least 1.2 mm across the pilot diameter');
      }
      assert.equal(containsPoint(front, [x, y, 4.2]), false, 'Pilot must remain open from underneath');
      assert.equal(containsPoint(front, [x + 1.4, y, 6]), true, 'Shell must use a 2.5 mm pilot, not a 3.2 mm clearance bore');
      assert.equal(containsPoint(back, [x, y + 3.1, 1]), false, 'Retainer must have a round screw-head recess, not a hex nut pocket');
      assert.equal(containsPoint(back, [x, y + 3.1, 3.2]), true, 'Screw-head recess must retain its bearing roof');
    }
  };
  const tabX = 160.45/2 - 12, flatTabY = 67.2/2 - 2 + 9/2 - 1;
  checkBlindPilots(compactAboveFront, compactAboveBack,
    [-1, 1].flatMap(side => [-1, 1].map(end => [side*tabX, end*flatTabY])));
  await selectPart('makerpanel', compactFrame);
  await captureCompact('photo-fit-blind-pilots.png');
  for (const [name, value] of [['verticalUnits', '2.5'], ['object_thickness', '1'], ['tilt_angle', '25']]) {
    await compactPage.locator(`[name="${name}"]`).fill(value);
    await compactPage.locator('#preview-progress').waitFor({ state: 'visible' });
    await ready(compactFrame);
  }
  const tiltedBlindFront = await saveSTL(compactFrame);
  const halfStepBounds = stlBounds(tiltedBlindFront);
  assert.ok(Math.abs(halfStepBounds.max[1] - halfStepBounds.min[1] - 111.125) < 0.001,
    'The downloaded 2.5U panel must render at 111.125 mm tall');
  await captureCompact('photo-fit-tilted-blind-pilots.png');
  await selectPart('bottom', compactFrame);
  const tiltedBlindBack = await saveSTL(compactFrame);
  const radians = 25 * Math.PI / 180;
  const tiltedTabY = 67.2 / Math.cos(radians) / 2 - 2 + 9/2 - 1;
  const shift = Math.max(0, 11.3 * Math.tan(radians) + 1.25 + 1.2
    - (3 / Math.cos(radians) - 2 + 9/2 - 1));
  checkBlindPilots(tiltedBlindFront, tiltedBlindBack,
    [-1, 1].flatMap(side => [[side*tabX, tiltedTabY], [side*tabX, -tiltedTabY - shift]]));
  for (const side of [-1, 1]) {
    assert.equal(containsPoint(tiltedBlindBack, [side*(tabX + 2.7), -tiltedTabY - shift/2, 3.2]), true,
      'Extended low tabs must stay connected to the original retainer flange');
  }
  await selectPart('assembly', compactFrame);
  const tiltedBlindAssembly = await saveSTL(compactFrame);
  assert.ok(stlBounds(tiltedBlindAssembly).min[2] >= -0.00001);
  assert.equal(stlSize(tiltedBlindAssembly)[0], 177.8);
  assert.ok(stlSize(tiltedBlindAssembly)[2] <= 60);
  await compactPage.locator('[name="horizontalPitch"]').fill('37');
  await compactPage.locator('#preview-progress').waitFor({ state: 'visible' });
  await ready(compactFrame);
  for (const name of ['print_bed_width', 'print_bed_depth']) {
    await compactPage.locator(`[name="${name}"]`).fill('100');
    await compactPage.locator('#preview-progress').waitFor({ state: 'visible' });
    await ready(compactFrame);
  }
  await captureCompact('photo-fit-dovetail-assembly.png');
  await selectPart('makerpanel', compactFrame);
  await captureCompact('photo-fit-dovetail-panel.png');
  const tiled = await renderParts(compactFrame, ['bottom_0x0', 'bottom_1x0', 'makerpanel_0x0',
    'makerpanel_0x1', 'makerpanel_1x0', 'makerpanel_1x1']);
  for (const bytes of tiled.files.values()) {
    assert.ok(stlBounds(bytes).min[2] >= -0.0001, 'Tiling must preserve above-only geometry');
  }
  if (artifacts) {
    await compactPage.locator('[name="tilt_angle"]').fill('0');
    await compactPage.locator('#preview-progress').waitFor({ state: 'visible' });
    await ready(compactFrame);
    await captureCompact('photo-fit-rounded-lip.png');
    await compactPage.evaluate(() => {
      const camera = window.BABYLON.EngineStore.LastCreatedScene.activeCamera;
      camera.setTarget(new window.BABYLON.Vector3(20, 12.5, 27.5));
      camera.alpha = -Math.PI / 2;
      camera.beta = Math.PI / 3;
      camera.radius = 35;
    });
    await compactPage.locator('#renderCanvas').screenshot({ path: resolve(artifacts, 'photo-fit-rounded-lip-closeup.png') });
  }
  await compactPage.close();

  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
  });
  await mobile.goto(`${origin}${base}photo-fit.html`);
  await mobile.locator('#photo-stage-2').click();
  assert.equal(await mobile.locator('#photo-camera').isVisible(), true);
  assert.equal(await mobile.locator('input[type="file"]').count(), 1);
  const chooseCamera = mobile.waitForEvent('filechooser');
  await mobile.getByRole('button', { name: 'Take a photo', exact: true }).click();
  const camera = await chooseCamera;
  assert.equal(await camera.element().getAttribute('capture'), 'environment');
  await camera.setFiles([]);
  const chooseFile = mobile.waitForEvent('filechooser');
  await mobile.getByRole('button', { name: 'Choose file', exact: true }).click();
  const file = await chooseFile;
  assert.equal(await file.element().getAttribute('capture'), null);
  await file.setFiles([]);
  await mobile.locator('#photo-image').setInputFiles({
    name: 'a-very-long-device-photograph-filename-that-must-wrap-on-mobile.png',
    mimeType: 'image/png', buffer: Buffer.from(photo, 'base64'),
  });
  const filename = await mobile.locator('#photo-filename').boundingBox();
  const choose = await mobile.locator('#photo-choose').boundingBox();
  assert.ok(filename.y >= choose.y + choose.height, 'Filename must be below the chooser');
  assert.ok(filename.x + filename.width <= 390, 'Filename must not overflow on mobile');
  if (artifacts) {
    await mobile.screenshot({ path: resolve(artifacts, 'photo-fit-mobile.png'), fullPage: true });
  }
  await mobile.close();
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
});

test('extra retainer screws render in the customizer and enforce space for split pads', { timeout: 180000 }, async t => {
  const origin = await serveSite(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => sessionStorage.setItem('makerpanel-photo-fit:extra-screws', JSON.stringify({
    version: 1, outline: [[-165,-105], [165,-105], [165,105], [-165,105]],
  })));
  const idle = async () => {
    await page.waitForFunction(() =>
      !document.querySelector('#customizer-workspace')?.hidden &&
      !document.querySelector('#customizer-fields')?.disabled &&
      document.querySelector('#preview-viewport')?.getAttribute('aria-busy') === 'false',
    undefined, { timeout: 110000 });
  };
  const configure = async values => {
    await page.evaluate(values => {
      for (const [name, value] of Object.entries(values)) {
        const input = document.querySelector(`[name="${name}"]`);
        if (input.type === 'checkbox') input.checked = value;
        else if (input.tagName === 'SELECT') {
          input.value = [...input.options].find(option => option.textContent === value).value;
        } else input.value = value;
      }
      document.querySelector('#customizer-form').requestSubmit();
    }, values);
    await idle();
  };
  const rendered = async () => {
    assert.notEqual(await page.locator('#customizer-status').getAttribute('data-error'), 'true',
      await page.locator('#customizer-status').textContent());
    assert.ok(await page.evaluate(() => window.BABYLON.Engine.Instances[0].scenes[0].meshes
      .some(mesh => mesh.getTotalVertices() > 0)), 'The actual worker must produce a visible model');
  };
  await page.goto(`${origin}${base}customizer.html?photo=extra-screws`);
  await idle();
  await rendered();
  await configure({ top_mount_only: true, horizontalPitch: 70, print_bed_width: 200, print_bed_depth: 160 });
  assert.equal(await page.locator('#customizer-status').getAttribute('data-error'), 'true');
  assert.match(await page.locator('#customizer-status').textContent(), /at least 71 HP/);
  await configure({ horizontalPitch: 74, part: 'makerpanel' });
  await rendered();
  const capture = async (name, beta) => {
    if (!process.env.MAKERPANEL_TEST_ARTIFACTS) return;
    await mkdir(process.env.MAKERPANEL_TEST_ARTIFACTS, { recursive: true });
    await page.getByRole('button', { name: 'Reset view', exact: true }).click();
    await page.evaluate(beta => {
      const camera = window.BABYLON.Engine.Instances[0].scenes[0].activeCamera;
      camera.beta = beta;
      camera.radius *= 0.8;
    }, beta);
    await page.locator('#renderCanvas').screenshot({
      path: resolve(process.env.MAKERPANEL_TEST_ARTIFACTS, name),
    });
  };
  await capture('photo-fit-extra-screws-front.png', 0.55);
  await configure({ part: 'bottom' });
  await rendered();
  await capture('photo-fit-extra-screws-retainer.png', 2.6);
  assert.deepEqual(errors, []);
});

test('standalone photo feature downloads and shares editable projects without gallery dependencies', { timeout: 120000 }, async t => {
  const origin = await serveSite(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ acceptDownloads: true });
  await page.context().route('https://github.com/**', route => route.fulfill({ contentType: 'text/html', body: 'Share panel' }));
  const assets = [], errors = [];
  page.on('request', request => {
    if (request.url().includes('/generated/photo-fit/')) assets.push(new URL(request.url()).pathname);
  });
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => sessionStorage.setItem('makerpanel-photo-fit:standalone', JSON.stringify({
    version: 1, outline: [[-76.625,-30], [76.625,-30], [76.625,30], [-76.625,30]],
  })));
  await page.goto(`${origin}${base}customizer.html?photo=standalone`);
  const ready = async () => {
    await page.waitForFunction(() =>
      !document.querySelector('#customizer-workspace')?.hidden &&
      !document.querySelector('#customizer-fields')?.disabled &&
      document.querySelector('#preview-viewport')?.getAttribute('aria-busy') === 'false',
    undefined, { timeout: 110000 });
    assert.notEqual(await page.locator('#customizer-status').getAttribute('data-error'), 'true',
      await page.locator('#customizer-status').textContent());
  };
  await ready();
  const createLink = page.getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Create panel', exact: true });
  assert.ok((await createLink.getAttribute('href')).endsWith('create-panel.html'));
  assert.equal(await createLink.isVisible(), true, 'The creation tools must be discoverable from the main navigation');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'The extra navigation item must not overflow the page');
  const sources = ['photo-fit.scad', 'photo-fit-clamshell.scad', 'photo-fit-tiles.scad',
    'traced-object.svg', 'makerpanel/common.scad', 'makerpanel/panel.scad',
    'makerpanel/rails.scad', 'makerpanel/joints.scad', 'README.txt', 'ATTRIBUTION.txt'];
  const validateArchive = async (archive, extra, settingsFile) => {
    assert.deepEqual(Object.keys(archive.files).filter(name => !archive.files[name].dir).sort(),
      [...sources, ...extra].sort());
    const configuration = JSON.parse(await archive.file(settingsFile).async('string')).configuration;
    const defaults = await page.evaluate(source => Object.fromEntries(
      window.babylon_ros.parseOpenSCADCustomizer(source).variables.map(variable => [variable.name, variable.defaultValue])),
    await archive.file('photo-fit.scad').async('string'));
    assert.deepEqual(defaults, configuration, 'Keep current settings in the independent editable entry point');
    for (const name of sources.filter(name => name.endsWith('.scad'))) {
      assert.doesNotMatch(await archive.file(name).async('string'), /fixed.monitor|monitor_model|custom_outline/i,
        'The exported geometry must be SVG-specific, not a renamed monitor template');
    }
  };
  assert.equal(await page.getByRole('button', { name: 'Download traced SVG', exact: true }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Download Parts', exact: true }).count(), 0);
  assert.equal(await page.locator('#photo-share-help').evaluate(help =>
    Boolean(help.compareDocumentPosition(document.querySelector('#photo-share')) & Node.DOCUMENT_POSITION_FOLLOWING)), true);
  const downloads = [];
  page.on('download', download => downloads.push(download.suggestedFilename()));
  const popup = page.waitForEvent('popup');
  await page.getByRole('link', { name: 'Share your design', exact: true }).click();
  await (await popup).close();
  assert.deepEqual(downloads, [], 'Sharing must not start a download.');
  const designDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download your design', exact: true }).click();
  const shared = await JSZip.loadAsync(await readFile(await (await designDownload).path()));
  await ready();
  await validateArchive(shared, ['settings.json', 'customizer-preset.json', 'svg-preview.png'], 'settings.json');
  assert.deepEqual(downloads, ['makerpanel-photo-design.zip']);
  assert.deepEqual(page.context().pages(), [page], 'Downloading must not open another tab.');
  assert.ok(assets.some(name => name.endsWith('/photo-fit-clamshell.scad')));
  assert.ok(assets.some(name => name.endsWith('/photo-fit-tiles.scad')));
  assert.ok(assets.every(name => !/fixed.monitor|examples/i.test(name)));
  assert.deepEqual(errors, []);
});

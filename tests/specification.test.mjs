// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const specification = read('docs/specification.md');
const common = read('makerpanel/common.scad');
const panelSource = read('makerpanel/panel.scad');
const rails = read('makerpanel/rails.scad');
const dimensions = {};
for (const name of ['HP', 'U', 'T_SLOT_HEIGHT', 'T_SLOT_WIDTH',
  'RACK_SUPPORT_WIDTH', 'RACK_RAIL_HEIGHT', 'RACK_RAIL_THICKNESS',
  'MOUNT_HOLE_DIAMETER']) {
  const expression = common.match(new RegExp(`^${name} = ([^;]+);`, 'm'))[1];
  dimensions[name] = runInNewContext(expression, dimensions);
}
const panelHeight = runInNewContext(
  common.match(/function u_to_mm\(u\) = ([^;]+);/)[1],
  { ...dimensions, u: 3 });
const centerSpacing = panelHeight - dimensions.RACK_RAIL_HEIGHT;
const near = (actual, expected) => assert.ok(
  Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

test('specified panel height and mounting datums match the shared panel API', () => {
  assert.match(panelSource, /height_mm = u_to_mm\(height_u\)/);
  assert.match(panelSource, /hole_inset_y = RACK_RAIL_HEIGHT \/ 2/);
  near(Number(specification.match(/\*\*3U Panel\*\* = ([\d.]+) mm/)[1]),
    panelHeight);
  near(Number(specification.match(
    /\*\*Rail mounting-center spacing\*\*[^:\n]+: ([\d.]+) mm/)[1]),
  centerSpacing);
  assert.ok(specification.includes(`${panelHeight.toFixed(2)} mm panel`));
  assert.ok(specification.includes(`${centerSpacing.toFixed(2)} mm centers`));
});

test('rail dimensions and both orientation callouts match the SCAD profile', () => {
  const labels = {
    'Slot height': dimensions.T_SLOT_HEIGHT,
    'Minimum slot length': dimensions.T_SLOT_WIDTH,
    'Support width': dimensions.RACK_SUPPORT_WIDTH,
    'Rail height': dimensions.RACK_RAIL_HEIGHT,
    'Reference rail thickness': dimensions.RACK_RAIL_THICKNESS,
  };
  for (const [label, expected] of Object.entries(labels)) {
    const value = specification.match(
      new RegExp(`\\*\\*${label}\\*\\*: ([\\d.]+) mm`));
    assert.ok(value, `Missing standard dimension: ${label}`);
    near(Number(value[1]), expected);
  }
  for (const orientation of ['cross', 'side']) {
    for (const [suffix, expected] of [
      ['slot-length', dimensions.T_SLOT_WIDTH],
      ['slot-height', dimensions.T_SLOT_HEIGHT],
      ['support-width', dimensions.RACK_SUPPORT_WIDTH],
    ]) {
      const callout = specification.match(
        new RegExp(`id="${orientation}-${suffix}"[^>]*>([\\d.]+) mm`));
      assert.ok(callout, `Missing ${orientation} ${suffix} callout`);
      near(Number(callout[1]), expected);
    }
  }
});

test('documented slot algorithm reproduces rails with and without end holes', () => {
  for (const mounting_holes of [true, false]) {
    const minimumRailWidth = dimensions.T_SLOT_WIDTH + (mounting_holes
      ? dimensions.RACK_RAIL_HEIGHT : 2 * dimensions.RACK_SUPPORT_WIDTH);
    for (const rail_width of [1, 6, minimumRailWidth - 0.01,
      minimumRailWidth, minimumRailWidth + 0.01, 50, 100, 133.35, 254, 258.84]) {
      const source = {
        ...dimensions, rail_width, mounting_holes,
        height: dimensions.RACK_RAIL_HEIGHT,
        edge_support_width: dimensions.RACK_SUPPORT_WIDTH,
        floor: Math.floor,
        max: Math.max,
      };
      for (const name of ['width', 'available_space', 'min_spacing',
        'num_slots', 'min_space_needed', 'extra_space', 'actual_slot_width']) {
        source[name] = runInNewContext(rails.match(
          new RegExp(`\\b${name} = ([^;]+);`))[1], source);
      }
      const documented = {
        length: source.width,
        end_margin: mounting_holes ? source.height : source.edge_support_width,
        support: dimensions.RACK_SUPPORT_WIDTH,
        minimum: dimensions.T_SLOT_WIDTH,
        floor: Math.floor,
        max: Math.max,
      };
      for (const name of ['available', 'slot_count', 'slot_length']) {
        documented[name] = runInNewContext(specification.match(
          new RegExp('`' + name + ' = ([^`]+)`'))[1], documented);
      }
      assert.equal(documented.slot_count, source.num_slots);
      near(documented.slot_length, source.actual_slot_width);
      if (rail_width < minimumRailWidth) {
        assert.equal(source.num_slots, 0);
        assert.equal(source.actual_slot_width, 0);
      } else {
        assert.ok(source.num_slots >= 1);
        assert.ok(source.actual_slot_width >= dimensions.T_SLOT_WIDTH - 1e-9);
      }
    }
  }
});

test('standard diagrams have unique accessible titles and descriptions', () => {
  const figures = [...specification.matchAll(
    /<figure class="spec-diagram">([\s\S]*?)<\/figure>/g)];
  assert.equal(figures.length, 8);
  const ids = new Set();
  for (const [, figure] of figures) {
    assert.match(figure, /viewBox="0 0 \d+ \d+"/);
    assert.match(figure, /role="img"/);
    const labels = figure.match(/aria-labelledby="([^"]+)"/);
    assert.ok(labels);
    const [title, description] = labels[1].split(' ');
    for (const [tag, id] of [['title', title], ['desc', description]]) {
      assert.ok(id);
      assert.ok(!ids.has(id), `Duplicate SVG ID: ${id}`);
      ids.add(id);
      assert.ok(figure.includes(`<${tag} id="${id}">`));
    }
    assert.match(figure, /<figcaption>.+<\/figcaption>/);
    assert.doesNotMatch(figure, /<style|style=/);
  }
  assert.doesNotMatch(specification, /```|[┌┐└┘├┤]/);
});

test('assembly holes align with rail centers at half-width edge insets', () => {
  const element = (id) => {
    const match = specification.match(new RegExp(`<[^>]+id="${id}"[^>]*>`));
    assert.ok(match, `Missing assembly element: ${id}`);
    return Object.fromEntries([...match[0].matchAll(/(\w+)="([\d.]+)"/g)]
      .map(([, key, value]) => [key, Number(value)]));
  };
  const panel = element('assembly-panel');
  const top = element('assembly-top-rail');
  const bottom = element('assembly-bottom-rail');
  const inset = top.height / 2;
  near(top.height / 2, dimensions.RACK_RAIL_HEIGHT);
  assert.equal(bottom.height, top.height);
  near(panel.height / 2, panelHeight);
  assert.equal(top.y, panel.y);
  near(bottom.y + bottom.height, panel.y + panel.height);
  const holes = specification.match(
    /<g id="assembly-holes"[^>]*>([\s\S]*?)<\/g>/)[1];
  const points = [...holes.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)]
    .map(([, x, y]) => [Number(x), Number(y)]);
  const xs = [panel.x + inset, panel.x + panel.width - inset];
  const ys = [top.y + inset, bottom.y + inset];
  assert.deepEqual(points, ys.flatMap(y => xs.map(x => [x, y])));
  assert.equal(ys[0] - panel.y, inset);
  near(panel.y + panel.height - ys[1], inset);
  near((ys[1] - ys[0]) / 2, centerSpacing);
  for (const [name, coordinate] of [['top', ys[0]], ['bottom', ys[1]]]) {
    const line = element(`assembly-${name}-center`);
    assert.equal(line.y1, coordinate);
    assert.equal(line.y2, coordinate);
  }
  for (const [name, coordinate] of [['left', xs[0]], ['right', xs[1]]]) {
    const line = element(`assembly-${name}-center`);
    assert.equal(line.x1, coordinate);
    assert.equal(line.x2, coordinate);
  }
});

test('diagram stylesheet is scoped and uses the existing theme tokens', () => {
  const css = readFileSync(
    new URL('../docs/css/specification.css', import.meta.url), 'utf8');
  const template = readFileSync(
    new URL('../theme/main.html', import.meta.url), 'utf8');
  for (const token of ['ink', 'surface', 'accent', 'accent-dark']) {
    assert.ok(css.includes(`var(--${token})`));
  }
  assert.match(css, /\.spec-diagram svg\s*\{[^}]*height: auto;/);
  assert.match(template,
    /if page.file.src_uri == 'specification.md'[\s\S]*?css\/specification.css/);
});
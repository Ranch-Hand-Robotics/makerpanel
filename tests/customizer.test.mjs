import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { readFile } from 'node:fs/promises';
import { customizerUrl, customizerVariables, defaultFormat, matchingPurchaseItems, parameterLabel, purchaseUrl, overrideArgs, validateOutput, exportParts } from '../docs/js/customizer-data.mjs';
import { filamentPalette, modelFiles, modelNotices } from '../scripts/customizer-assets.mjs';
import { previewColor } from '../docs/js/customizer-data.mjs';
import { manufacturingNote } from '../docs/js/gallery-data.mjs';

function stl() {
  const bytes = new Uint8Array(134);
  new DataView(bytes.buffer).setUint32(80, 1, true);
  return bytes;
}
const svg = new TextEncoder().encode('<svg><path d="M0 0 L10 0 L10 10 Z"/></svg>');

test('OpenSCAD cards route to the customizer under a site subpath; other cards keep their destination', () => {
  assert.equal(customizerUrl({ slug: 'a b', scadFile: 'examples/test.scad' },
    'https://example.org/makerpanel/gallery.html'),
  'https://example.org/makerpanel/customizer.html?panel=a+b');
  assert.equal(customizerUrl({ slug: 'stl-only' }, 'https://example.org/'), null);
});

test('2D defaults cover laser selectors and catalog SVG assets without excluding makerpanel', () => {
  assert.equal(defaultFormat('makerpanel'), 'stl');
  assert.equal(defaultFormat('mx_footprint_2d'), 'svg');
  assert.equal(defaultFormat('iris_keyboard_laser'), 'svg');
  assert.equal(defaultFormat('footprint', ['design/trackball.footprint.svg']), 'svg');
});

test('manufacturing notes support local and external panels without requiring a customizer', () => {
  assert.equal(manufacturingNote({ scadFile: 'examples/panel.scad', manufacturingNote: ' Laser-cut only. ' }),
    'Laser-cut only.');
  assert.equal(manufacturingNote({ panel_url: 'https://example.com/panel', manufacturingNote: 'Use sheet metal.' }),
    'Use sheet metal.');
  for (const note of [undefined, null, '  ']) {
    assert.equal(manufacturingNote({ manufacturingNote: note }), '');
  }
  for (const note of [false, 12, ['Laser-cut only.']]) {
    assert.throws(() => manufacturingNote({ manufacturingNote: note }), /plain text/);
  }
});

test('purchase links preserve short URLs and reject unsafe protocols, credentials, and malformed values', () => {
  assert.equal(purchaseUrl('https://a.co/d/0j8Pf0rt'), 'https://a.co/d/0j8Pf0rt');
  for (const url of ['javascript:alert(1)', 'data:text/html,test', '//example.com',
    'https://user:pass@example.com', 'https://example .com', undefined]) {
    assert.throws(() => purchaseUrl(url));
  }
});

test('purchase items match the current configuration and retain unconditional items', () => {
  const common = { name: 'Hardware' };
  const six = { name: '6 keys', when: { module_type: '6_key' } };
  const fifteen = { name: '15 keys', when: { module_type: '15_key' } };
  const stop = { name: 'Stop', when: { e_stop: true, joystickCount: 2 } };
  const items = [common, six, fifteen, stop];
  assert.deepEqual(matchingPurchaseItems(items, { module_type: '6_key', e_stop: false, joystickCount: 2 }), [common, six]);
  assert.deepEqual(matchingPurchaseItems(items, { module_type: '15_key', e_stop: true, joystickCount: 2 }), [common, fifteen, stop]);
  assert.deepEqual(matchingPurchaseItems([six], { module_type: '32_key' }), []);
  assert.throws(() => matchingPurchaseItems([six], {}), /Unknown purchase condition/);
});

test('singleton string constraints become dropdowns and parameter comments become labels', () => {
  const source = 'mountType = "mod_grid"; // [mod_grid: Mod-grid compatible]\n' +
    'horizontalPitch = 35; // [4:1:80] MakerPanel width in HP';
  const variables = customizerVariables([
    { name: 'mountType', valueType: 'string', line: 1 },
    { name: 'horizontalPitch', valueType: 'number', line: 2 },
  ], source);
  assert.deepEqual(variables[0].options, [{ value: 'mod_grid', label: 'Mod-grid compatible' }]);
  assert.equal(parameterLabel(variables[0]), 'Mount Type');
  assert.equal(parameterLabel(variables[1]), 'MakerPanel width in HP');
  assert.equal(parameterLabel({ name: 'test', description: 'Preceding parameter comment' }), 'Preceding parameter comment');
});

test('preview colors use the shared SCAD palette and reject unknown or malformed colors', async () => {
  const source = await readFile(new URL('../makerpanel/common.scad', import.meta.url), 'utf8');
  const palette = filamentPalette(source);
  assert.equal(previewColor({ filament_color: 'Marine Blue' }, palette), '#0078BF');
  assert.equal(previewColor({ filament_color: 'Charcoal' }, palette), '#000000');
  assert.equal(previewColor({}, palette), null);
  for (const name of ['Unknown', '__proto__', null]) {
    assert.throws(() => previewColor({ filament_color: name }, palette), /Unknown filament color/);
  }
  assert.throws(() => previewColor({ filament_color: 'Marine Blue' }), /Unknown filament color/);
  assert.throws(() => previewColor({ filament_color: 'Blue' }, { Blue: 'blue' }), /Unknown filament color/);
});

test('palette packaging rejects missing, invalid, and duplicate entries', () => {
  assert.throws(() => filamentPalette(''), /missing/);
  for (const entries of [[['Blue', '#00F']], [['Blue', '#0078BF'], ['Blue', '#FFFFFF']], []]) {
    assert.throws(() => filamentPalette(`FILAMENT_COLORS = [\n${entries.map(entry => JSON.stringify(entry)).join(',\n')}\n];`),
      /unique names/);
  }
});
test('parameter overrides escape strings and reject invalid numeric values and identifiers', () => {
  assert.deepEqual(overrideArgs({ part: 'a"b', size: [1, 2], enabled: true }),
    ['-D', 'part="a\\"b"', '-D', 'size=[1,2]', '-D', 'enabled=true']);
  assert.throws(() => overrideArgs({ size: NaN }), /Invalid numeric/);
  assert.throws(() => overrideArgs({ size: [Infinity] }), /Invalid numeric/);
  assert.throws(() => overrideArgs({ 'x;cube()': 1 }), /Invalid parameter/);
});

test('model packaging resolves nested and library includes while preserving customizer comments and imports', () => {
  const inputs = new Map(Object.entries({
    'examples/a/model.scad': '// use <missing.scad>\n/* [Controls] */\nsize=10; // [1:20]\ninclude <makerpanel/panel.scad>\nimport("shape.svg");',
    'makerpanel/panel.scad': 'include <common.scad>\n',
    'makerpanel/common.scad': 'unit=5.08;',
    'examples/a/shape.svg': '<svg/>',
  }).map(([name, content]) => [name, Buffer.from(content)]));
  const bundle = modelFiles('examples/a/model.scad', inputs);
  const text = Buffer.from(bundle.files[bundle.input], 'base64').toString();
  assert.match(text, /size=10; \/\/ \[1:20\]/);
  assert.match(text, /include <\/workspace\/makerpanel\/panel.scad>/);
  assert.match(text, /import\("shape.svg"\)/);
  assert.ok(bundle.files['/workspace/makerpanel/common.scad']);
  assert.ok(bundle.files['/workspace/examples/a/shape.svg']);
  assert.throws(() => modelFiles('missing.scad', inputs), /Missing OpenSCAD source/);
  inputs.set('examples/a/broken.scad', Buffer.from('use <missing.scad>'));
  assert.throws(() => modelFiles('examples/a/broken.scad', inputs), /cannot resolve/);
});

test('ZIP exports selected parts sequentially with the same parameters and correct STL/SVG filenames', async () => {
  const calls = [];
  const configuration = { width: 12, part: 'assembly' };
  const blob = await exportParts({
    parts: [{ token: 'makerpanel', format: 'stl' }, { token: 'panel_2d', format: 'svg' }],
    configuration, notices: 'Design source and license notices', zip: new JSZip(), onProgress: () => {},
    convert: async (values, format) => {
      calls.push({ values, format });
      return format === 'stl' ? stl() : svg;
    },
  });
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  assert.deepEqual(Object.keys(zip.files), ['makerpanel.stl', 'panel_2d.svg', 'parameters.json', 'ATTRIBUTION.txt']);
  assert.equal(await zip.file('ATTRIBUTION.txt').async('string'), 'Design source and license notices');
  assert.deepEqual(calls, [
    { values: { width: 12, part: 'makerpanel' }, format: 'stl' },
    { values: { width: 12, part: 'panel_2d' }, format: 'svg' },
  ]);
  assert.equal(configuration.part, 'assembly');
  assert.equal((await zip.file('makerpanel.stl').async('uint8array')).byteLength, 134);
});

test('export rejects empty selection, empty geometry, and failures without generating partial downloads', async () => {
  const settings = { configuration: {}, notices: 'Design notices', zip: new JSZip(), onProgress: () => {} };
  await assert.rejects(exportParts({ ...settings, parts: [], convert: async () => stl() }), /Select at least/);
  assert.throws(() => validateOutput(new Uint8Array(84), 'stl'), /empty or invalid/);
  assert.throws(() => validateOutput(new TextEncoder().encode('<svg/>'), 'svg'), /empty or invalid/);
  await assert.rejects(exportParts({
    ...settings, notices: '', parts: [{ token: 'makerpanel', format: 'stl' }],
    convert: async () => { assert.fail('Must not render without attribution'); },
  }), /attribution and license notices are missing/);
  await assert.rejects(exportParts({
    ...settings, parts: [{ token: 'broken', format: 'stl' }],
    convert: async () => { throw new Error('Compiler failed'); },
  }), /Compiler failed/);
});

test('model notices retain design attribution, distinct dependency licenses, and inline source notices', () => {
  const bundle = { files: {
    '/workspace/examples/power/model.scad': Buffer.from('// SPDX-License-Identifier: CC-BY-NC-SA-4.0\ncube(1);').toString('base64'),
    '/workspace/makerpanel/BOSL2/std.scad': Buffer.from('// License: BSD-2-Clause\n').toString('base64'),
  } };
  const documents = new Map([
    ['LICENSE', 'Shared MakerPanel MIT license'],
    ['examples/power/README.md', 'Adapted from Nomad. CC BY-NC-SA 4.0. Changes: flattened panel.'],
    ['makerpanel/BOSL2/LICENSE', 'BOSL2 license notice'],
    ['examples/other/README.md', 'Unrelated design'],
  ]);
  const notices = modelNotices({
    title: 'Power Panel', contributor: 'Ranch Hand Robotics',
    panel_url: 'https://github.com/Ranch-Hand-Robotics/makerpanel/tree/main/examples/power',
  }, bundle, documents);
  assert.match(notices, /Source: https:\/\/github.com\/Ranch-Hand-Robotics\/makerpanel/);
  assert.match(notices, /CC-BY-NC-SA-4.0/);
  assert.match(notices, /Adapted from Nomad.*Changes: flattened panel/);
  assert.match(notices, /BOSL2 license notice/);
  assert.match(notices, /License: BSD-2-Clause/);
  assert.equal(notices.split('Shared MakerPanel MIT license').length - 1, 1);
  assert.doesNotMatch(notices, /Unrelated design/);
});

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import JSZip from 'jszip';

const site = fileURLToPath(new URL('../site/', import.meta.url));
const mime = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json' };
const server = createServer(async (request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const filename = path.resolve(site, pathname.slice('/makerpanel/'.length));
  if (!pathname.startsWith('/makerpanel/') || !filename.startsWith(site)) {
    response.writeHead(404).end();
    return;
  }
  try {
    const bytes = await readFile(filename);
    response.writeHead(200, { 'Content-Type': mime[path.extname(filename)] || 'application/octet-stream' }).end(bytes);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
    if (error.code !== 'ENOENT') console.error(error);
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ acceptDownloads: true });
  const external = [];
  page.on('request', request => {
    if (/^https?:/.test(request.url()) && !request.url().startsWith(origin)) external.push(request.url());
  });
  async function ready() {
    await page.waitForFunction(() => {
      const status = document.querySelector('#customizer-status');
      return status.dataset.error === 'true' ||
        !document.querySelector('#customizer-workspace').hidden &&
        document.querySelector('#preview-viewport').getAttribute('aria-busy') === 'false' &&
        !document.querySelector('#customizer-fields').disabled;
    }, undefined, { timeout: 300000 });
    assert.notEqual(await page.locator('#customizer-status').getAttribute('data-error'), 'true',
      await page.locator('#customizer-status').textContent());
    assert.equal(await page.locator('#customizer-status').isVisible(), false);
  }
  await page.goto(`${origin}/makerpanel/gallery.html?q=Mount%20Panel`);
  await page.getByRole('link', { name: 'Mount Panel', exact: true }).click();
  assert.match(page.url(), /\/makerpanel\/customizer.html\?panel=mount_panel$/);
  await ready();
  assert.equal(await page.locator('#download-zip').isDisabled(), false);
  assert.equal(await page.locator('#download-parts input').first().evaluate(input => input.form?.id), 'customizer-form');
  assert.equal(await page.locator('#download-parts select').first().evaluate(select => select.form?.id), 'customizer-form');
  assert.equal(await page.locator('#other-items-needed').isVisible(), true);
  const colorSelector = page.getByRole('combobox', { name: 'Filament color', exact: true });
  assert.equal(await colorSelector.inputValue(), '1');
  const colorChoices = await colorSelector.locator('option').allTextContents();
  const mountBundle = JSON.parse(await readFile(path.join(site, 'generated/customizer/mount_panel.json')));
  assert.deepEqual(colorChoices, Object.keys(mountBundle.filamentColors));
  const paletteValidation = await page.evaluate(async bundle => {
    const assertions = Object.entries(bundle.filamentColors).map(([name, hex]) =>
      `assert(filament_color_to_hex(${JSON.stringify(name)}) == ${JSON.stringify(hex)});`).join('\n');
    const input = '/workspace/palette-check.scad';
    const source = `include </workspace/makerpanel/common.scad>\n${assertions}\ncube(1);`;
    return window.babylon_ros.convertOpenSCAD({
      scadContent: '', filename: 'palette-check.scad', input,
      libraryFiles: { ...bundle.files, [input]: btoa(source) }, exportFormat: 'stl',
      parameterOverrides: {},
      timeout: 300000, openscadScriptUrl: window.__BABYLON_ROS_OPENSCAD_URL,
    });
  }, mountBundle);
  assert.equal(paletteValidation.success, true, paletteValidation.error);
  const previewHex = () => page.evaluate(() => {
    const scene = window.BABYLON.Engine.Instances[0].scenes[0];
    return scene.materials.find(material => material.name === 'panel').diffuseColor.toHexString();
  });
  assert.equal(await previewHex(), mountBundle.filamentColors['Dark Green']);
  await colorSelector.selectOption({ label: 'Marine Blue' });
  await page.locator('#preview-progress').waitFor({ state: 'visible' });
  await ready();
  assert.equal(await previewHex(), mountBundle.filamentColors['Marine Blue']);
  await page.locator('[data-theme-toggle]').click();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
  assert.equal(await previewHex(), mountBundle.filamentColors['Marine Blue']);
  await page.getByRole('button', { name: 'Reset parameters', exact: true }).click();
  await ready();
  assert.equal(await previewHex(), mountBundle.filamentColors['Dark Green']);
  console.log('PASS: shared SCAD color mapping, filament dropdown, colored preview, theme persistence, and reset.');
  assert.deepEqual(await page.locator('#other-items-list a').evaluateAll(
    links => links.map(link => link.href)),
  ['https://link.amazon/B03Go05sK', 'https://link.amazon/B06CMNqVg']);
  const cameraBefore = await page.evaluate(() => {
    const camera = window.BABYLON.Engine.Instances[0].scenes[0].activeCamera;
    return { radius: camera.radius, target: camera.target.asArray() };
  });
  await page.evaluate(() => {
    const camera = window.BABYLON.Engine.Instances[0].scenes[0].activeCamera;
    camera.alpha += 1;
    camera.beta += 0.3;
    camera.radius *= 2;
    camera.target.x += 20;
    camera.inertialAlphaOffset = 0.1;
    camera.inertialBetaOffset = 0.1;
    camera.inertialRadiusOffset = 1;
    camera.inertialPanningX = 1;
    camera.inertialPanningY = 1;
  });
  await page.getByRole('button', { name: 'Reset view', exact: true }).click();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const cameraAfter = await page.evaluate(() => {
    const camera = window.BABYLON.Engine.Instances[0].scenes[0].activeCamera;
    return { alpha: camera.alpha, beta: camera.beta, radius: camera.radius, target: camera.target.asArray() };
  });
  assert.ok(Math.abs(cameraAfter.alpha + Math.PI / 2) < 1e-6);
  assert.ok(Math.abs(cameraAfter.beta - Math.PI / 3) < 1e-6);
  assert.ok(Math.abs(cameraAfter.radius - cameraBefore.radius) < 1e-6);
  cameraAfter.target.forEach((value, index) => assert.ok(Math.abs(value - cameraBefore.target[index]) < 1e-6));
  console.log('PASS: Reset view restores orientation, zoom, centering, and stops camera inertia.');
  assert.equal(await page.getByRole('combobox', { name: 'Mount Type', exact: true }).inputValue(), '0');
  assert.equal(await page.getByRole('combobox', { name: 'Mount Type', exact: true }).locator('option:checked').innerText(), 'Mod-grid compatible');
  await page.getByRole('spinbutton', { name: 'MakerPanel width in HP', exact: true }).fill('36');
  await page.locator('#preview-progress').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#preview-viewport').getAttribute('aria-busy'), 'true');
  assert.equal(await page.locator('#download-zip').isDisabled(), true);
  assert.equal(await page.locator('#update-preview').isDisabled(), true);
  assert.equal(await page.locator('#reset-parameters').isDisabled(), true);
  assert.equal(await page.locator('#renderCanvas').evaluate(canvas => getComputedStyle(canvas).cursor), 'wait');
  await ready();
  assert.equal(await page.locator('#download-zip').isDisabled(), false);
  assert.equal(await page.locator('#update-preview').isDisabled(), false);
  assert.equal(await page.locator('#reset-parameters').isDisabled(), false);
  assert.equal(await page.locator('#preview-progress').isVisible(), false);
  const previewWidth = await page.evaluate(() => {
    const scene = window.BABYLON.Engine.Instances[0].scenes[0];
    const { min, max } = window.BABYLON.Mesh.MinMax(scene.meshes);
    return max.x - min.x;
  });
  assert.ok(Math.abs(previewWidth - 36 * 5.08) < 0.01, `Preview did not update its width: ${previewWidth}`);
  console.log('PASS: parameter edits automatically rerender geometry and show a preview wait indicator.');
  const pending = page.waitForEvent('download', { timeout: 300000 });
  await page.getByRole('button', { name: 'Render & download ZIP' }).click();
  const progressDialog = page.getByRole('dialog', { name: 'Preparing your parts' });
  assert.equal(await progressDialog.isVisible(), true);
  assert.match(await page.locator('#download-progress-message').innerText(), /Rendering 1 of 2: makerpanel/);
  await page.keyboard.press('Escape');
  assert.equal(await progressDialog.isVisible(), true);
  const download = await pending;
  await progressDialog.waitFor({ state: 'hidden' });
  assert.equal(await page.getByRole('button', { name: 'Render & download ZIP' }).evaluate(button => button === document.activeElement), true);
  assert.equal(download.suggestedFilename(), 'mount_panel-parts.zip');
  const zip = await JSZip.loadAsync(await readFile(await download.path()));
  assert.deepEqual(Object.keys(zip.files), ['makerpanel.stl', 'panel_2d.svg', 'parameters.json', 'ATTRIBUTION.txt']);
  assert.match(await zip.file('ATTRIBUTION.txt').async('string'), /Source: .*examples\/mount_panel/);
  const stl = await zip.file('makerpanel.stl').async('uint8array');
  const view = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const triangles = view.getUint32(80, true);
  assert.ok(triangles > 0);
  assert.equal(stl.byteLength, 84 + triangles * 50);
  let min = Infinity;
  let max = -Infinity;
  for (let triangle = 0; triangle < triangles; triangle++) {
    for (let vertex = 0; vertex < 3; vertex++) {
      const x = view.getFloat32(84 + triangle * 50 + 12 + vertex * 12, true);
      min = Math.min(min, x);
      max = Math.max(max, x);
    }
  }
  assert.ok(Math.abs(max - min - 36 * 5.08) < 0.01, `Unexpected exported width: ${max - min}`);
  assert.match(await zip.file('panel_2d.svg').async('string'), /<svg\b/);
  assert.equal(JSON.parse(await zip.file('parameters.json').async('string')).configuration.horizontalPitch, 36);
  assert.equal(JSON.parse(await zip.file('parameters.json').async('string')).configuration.filament_color, 'Dark Green');
  console.log('PASS: gallery routing, browser ZIP, STL dimensions, SVG output, parameter snapshot.');

  await page.getByRole('spinbutton', { name: 'MakerPanel width in HP', exact: true }).fill('0');
  await page.getByRole('button', { name: 'Render & download ZIP' }).click();
  assert.equal(await page.getByRole('spinbutton', { name: 'MakerPanel width in HP', exact: true }).evaluate(input => input.validity.valid), false);
  assert.equal(await page.locator('#customizer-fields').isDisabled(), false);
  assert.equal(await progressDialog.isVisible(), false);
  console.log('PASS: invalid parameters do not start an export or disable controls.');

  await page.getByRole('spinbutton', { name: 'MakerPanel width in HP', exact: true }).fill('4');
  let unexpectedDownload = false;
  const onDownload = () => { unexpectedDownload = true; };
  page.on('download', onDownload);
  await page.getByRole('button', { name: 'Render & download ZIP' }).click();
  await page.waitForFunction(() => document.querySelector('#customizer-status').dataset.error === 'true' &&
    !document.querySelector('#customizer-fields').disabled, undefined, { timeout: 300000 });
  assert.match(await page.locator('#customizer-status').innerText(), /Assertion|OpenSCAD exited/);
  assert.equal(unexpectedDownload, false);
  assert.equal(await progressDialog.isVisible(), false);
  page.off('download', onDownload);
  console.log('PASS: compiler assertions surface errors and never download a partial ZIP.');

  const models = JSON.parse(await readFile(path.join(site, 'generated/customizer/models.json')));
  const catalog = JSON.parse(await readFile(path.join(site, 'gallery.json')));
  for (const slug of Object.keys(models).filter(slug => slug !== 'mount_panel')) {
    await page.goto(`${origin}/makerpanel/customizer.html?panel=${slug}`);
    await ready();
    assert.deepEqual(await page.getByRole('combobox', { name: 'Filament color', exact: true })
      .locator('option').allTextContents(), colorChoices);
    assert.equal(await previewHex(), mountBundle.filamentColors['Dark Green']);
    const hardwareLinks = page.locator('#other-items-list a');
    const listedItems = catalog.panels.find(panel => panel.slug === slug).otherItemsNeeded || [];
    for (const url of ['https://link.amazon/B03Go05sK', 'https://link.amazon/B06CMNqVg']) {
      assert.equal(await page.locator(`#other-items-list a[href="${url}"]`).count(),
        listedItems.filter(item => item.url === url).length);
    }
    const clamshellScrews = page.locator('#other-items-list a[href="https://link.amazon/B04SGrO8p"]');
    assert.equal(await clamshellScrews.count(),
      slug === 'fixed_monitor_panel' ? 1 : 0);
    assert.equal(await page.locator('#other-items-needed').isVisible(), await hardwareLinks.count() > 0);
    if (slug === 'Antenna') {
      const antenna = page.getByRole('link', { name: 'Bulkhead Mount WiFi Antenna', exact: true });
      assert.equal(await antenna.getAttribute('href'), 'https://link.amazon/B00L9DrOL');
      assert.equal(await hardwareLinks.count(), 3);
    }
    if (slug === 'articulated_monitor_panel') {
      const monitor = page.getByRole('link', { name: '13.3-Inch OLED Portable Monitor Touchscreen', exact: true });
      assert.equal(await monitor.getAttribute('href'), 'https://link.amazon/B0feoe5II');
      assert.equal(await hardwareLinks.count(), 3);
    }
    if (slug === 'lilygo_screen_4_7_s3') {
      const display = page.getByRole('link', { name: 'LILYGO T5 4.7-inch e-Paper', exact: true });
      assert.equal(await display.getAttribute('href'), 'https://lilygo.cc/products/t5-4-7-inch-e-paper-v2-3');
      assert.equal(await hardwareLinks.count(), 3);
    }
    if (slug === 'lilygo_t-encoder-pro') {
      const encoder = page.getByRole('link', { name: 'LILYGO T-Encoder Pro', exact: true });
      assert.equal(await encoder.getAttribute('href'), 'https://lilygo.cc/en-us/products/t-encoder-pro');
      assert.equal(await hardwareLinks.count(), 3);
    }
    if (slug === 'iris_keyboard') {
      const keyboard = page.getByRole('link', { name: 'Iris SE Ergonomic Keyboard Kit', exact: true });
      assert.equal(await keyboard.getAttribute('href'), 'https://keeb.io/products/iris-se-kit');
      assert.equal(await hardwareLinks.count(), 3);
    }
    if (slug === 'prime79_panel') {
      const keyboard = page.getByRole('link', { name: 'Yushakobo Primer79 Kit', exact: true });
      assert.equal(await keyboard.getAttribute('href'), 'https://shop.yushakobo.jp/en/products/5384?_pos=1&_sid=0b85b6b17&_ss=r');
      assert.equal(await hardwareLinks.count(), 3);
    }
    if (slug === 'trackball_panel') {
      const trackball = page.getByRole('link', { name: 'meishi Trackball Module', exact: true });
      assert.equal(await trackball.getAttribute('href'), 'https://aki27.booth.pm/items/4235146');
      assert.equal(await hardwareLinks.count(), 3);
    }
    if (slug === 'switch_panel') {
      const switches = page.getByRole('link', { name: 'Guarded switches', exact: true });
      assert.equal(await switches.getAttribute('href'), 'https://link.amazon/B05013SJn');
      assert.equal(await hardwareLinks.count(), 3);
    }
    if (slug === 'power_panel') {
      const inlet = page.getByRole('link', { name: 'IEC C14 power inlet', exact: true });
      const powerpole = page.getByRole('link', { name: 'PowerPole 45', exact: true });
      const powercon = page.getByRole('link', { name: 'Neutronic PowerCON Panel Inlets', exact: true });
      assert.equal(await inlet.count(), 0);
      assert.equal(await powerpole.count(), 0);
      assert.equal(await powercon.getAttribute('href'), 'https://link.amazon/B06WRKPR5');
      await page.locator('select[name="type"]').selectOption({ label: 'AC Computer Power cable' });
      await page.locator('#preview-progress').waitFor({ state: 'visible' });
      await ready();
      assert.equal(await inlet.getAttribute('href'), 'https://link.amazon/B0bh8KdOa');
      assert.equal(await powerpole.count(), 0);
      assert.equal(await powercon.count(), 0);
      assert.equal(await hardwareLinks.count(), 3);
      await page.locator('select[name="type"]').selectOption({ label: 'Anderson Powerpole' });
      await page.locator('#preview-progress').waitFor({ state: 'visible' });
      await ready();
      assert.equal(await powerpole.getAttribute('href'), 'https://link.amazon/B02TqDRSY');
      assert.equal(await inlet.count(), 0);
      assert.equal(await powercon.count(), 0);
      assert.equal(await hardwareLinks.count(), 3);
      await page.getByRole('button', { name: 'Reset parameters', exact: true }).click();
      await ready();
      assert.equal(await inlet.count(), 0);
      assert.equal(await powerpole.count(), 0);
      assert.equal(await powercon.getAttribute('href'), 'https://link.amazon/B06WRKPR5');
      assert.equal(await hardwareLinks.count(), 3);
      const pendingPower = page.waitForEvent('download', { timeout: 300000 });
      await page.getByRole('button', { name: 'Render & download ZIP' }).click();
      const powerDownload = await pendingPower;
      await progressDialog.waitFor({ state: 'hidden' });
      const powerZip = await JSZip.loadAsync(await readFile(await powerDownload.path()));
      const notices = await powerZip.file('ATTRIBUTION.txt').async('string');
      assert.match(notices, /CC-BY-NC-SA-4.0/);
      assert.match(notices, /adapted from Ranch Hand Robotics/i);
      assert.match(notices, /https:\/\/github.com\/Ranch-Hand-Robotics\/deck_nomad/);
      assert.match(notices, /Changes replace the deck's/);
      assert.match(notices, /MIT License/);
    }
    if (slug === 'fixed_monitor_panel') {
      await page.locator('input[name="top_mount_only"]').uncheck();
      await page.locator('#preview-progress').waitFor({ state: 'visible' });
      await ready();
      assert.equal(await clamshellScrews.count(), 0);
      assert.equal(await hardwareLinks.count(), 2);
      assert.equal(await page.locator('#other-items-needed').isVisible(), true);
    }
    if (slug === 'joystick') {
      const items = page.locator('#other-items-needed');
      assert.equal(await items.isVisible(), true);
      const link = items.getByRole('link', { name: 'SaiDian 4-axis joystick potentiometer' });
      assert.equal(await link.getAttribute('href'), 'https://link.amazon/B0fko0yZH');
      assert.equal(await link.getAttribute('target'), '_blank');
      assert.match(await link.getAttribute('rel'), /sponsored.*noopener.*noreferrer/);
      assert.match(await items.locator('.affiliate-disclosure').innerText(),
        /Ranch Hand Robotics may earn a commission.*MakerPanel\.tech.*no additional cost/);
      assert.equal(await items.getByRole('link', { name: 'SparkFun Pro Micro RP2350', exact: true })
        .getAttribute('href'), 'https://www.sparkfun.com/sparkfun-pro-micro-rp2350.html');
      assert.equal(await items.getByRole('link', { name: 'SparkFun Qwiic ADC ADS1219', exact: true })
        .getAttribute('href'), 'https://www.sparkfun.com/sparkfun-qwiic-24-bit-adc-4-channel-ads1219.html');
      const stop = items.getByRole('link', { name: 'E-Stop', exact: true });
      assert.equal(await stop.count(), 1);
      await page.locator('input[name="e_stop"]').uncheck();
      await page.locator('#preview-progress').waitFor({ state: 'visible' });
      await ready();
      assert.equal(await stop.count(), 0);
      await page.getByRole('button', { name: 'Reset parameters', exact: true }).click();
      await ready();
      assert.equal(await stop.count(), 1);
      console.log('PASS: joystick purchase items appear beneath the preview with an affiliate disclosure.');
    }
    if (slug === 'streamdeck_panel') {
      const selector = page.getByRole('combobox', { name: 'Module type', exact: true });
      for (const [token, keys] of [['6_key', 6], ['15_key', 15], ['32_key', 32]]) {
        await selector.selectOption({ label: token });
        await page.locator('#preview-progress').waitFor({ state: 'visible' });
        await ready();
        const links = page.locator('#other-items-list a');
        assert.equal(await links.count(), 3);
        assert.equal(await links.first().getAttribute('href'),
          `https://www.elgato.com/us/en/p/stream-deck-module-${keys}-keys`);
      }
      await selector.selectOption({ label: '6_key' });
      await page.locator('#preview-progress').waitFor({ state: 'visible' });
      await ready();
      await page.getByRole('button', { name: 'Reset parameters', exact: true }).click();
      await ready();
      assert.equal(await page.locator('#other-items-list a').count(), 3);
      assert.match(await page.locator('#other-items-list a').first().getAttribute('href'), /module-32-keys$/);
      console.log('PASS: Stream Deck purchase links track all three module variants and reset without duplicates.');
    }
    console.log(`PASS: ${slug} real WASM preview and packaged dependencies.`);
  }
  await page.goto(`${origin}/makerpanel/customizer.html?panel=mount_panel`);
  await ready();
  await page.getByRole('combobox', { name: 'Part', exact: true }).selectOption({ label: 'panel_2d' });
  await page.locator('#preview-progress').waitFor({ state: 'visible' });
  await ready();
  assert.equal(await page.locator('#svg-preview').isVisible(), true);
  assert.equal(await page.locator('#reset-camera').isVisible(), false);
  assert.equal(await page.locator('#update-preview').isVisible(), true);
  assert.equal(await page.locator('#reset-parameters').isVisible(), true);
  await page.waitForFunction(() => document.querySelector('#svg-preview').naturalWidth > 0);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await page.getByRole('button', { name: 'Menu', exact: true }).count(), 0);
  for (const link of await page.locator('#main-nav a').all()) assert.equal(await link.isVisible(), true);
  await page.locator('[data-theme-toggle]').click();
  assert.ok(await page.locator('html').getAttribute('data-theme'));
  assert.deepEqual(external, []);
  console.log('PASS: 2D SVG preview, mobile layout, theme switching, no external requests.');
  for (const filename of ['index.html', '404.html']) {
    await page.goto(`${origin}/makerpanel/${filename}`);
    for (const width of [390, 900, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await page.locator('.nav-toggle').count(), 0);
      for (const link of await page.locator('#main-nav a').all()) assert.equal(await link.isVisible(), true);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
  }
  console.log('PASS: navigation stays visible without a menu button on mobile, tablet, desktop, and 404 pages.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}

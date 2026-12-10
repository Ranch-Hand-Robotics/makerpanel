import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

async function serveSite(route) {
  const pathname = new URL(route.request().url()).pathname;
  const mime = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript',
    css: 'text/css', json: 'application/json' };
  try {
    const body = await readFile(new URL(`../site${pathname}`, import.meta.url));
    await route.fulfill({ body, contentType: mime[pathname.split('.').pop()] || 'application/octet-stream' });
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    await route.fulfill({ status: 404, body: 'Not found' });
  }
}

test('fabrication warnings and explicit purchase lists appear without implicit hardware or format restrictions', async () => {
  const catalog = JSON.parse(await readFile(new URL('../site/gallery.json', import.meta.url), 'utf8'));
  const rail = catalog.panels.find(panel => panel.slug === 'rail_panel');
  assert.ok(rail.manufacturingNote);
  const externalNote = 'Laser-cut only. <img src=x onerror=alert(1)>';
  catalog.panels.push(
    { slug: 'external-warning', title: 'External warning', panel_url: 'https://example.com/panel',
      manufacturingNote: externalNote },
    { slug: 'external-plain', title: 'External plain', panel_url: 'https://example.com/plain' },
  );
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.route('http://makerpanel.test/**', async route => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === '/gallery.json') {
        await route.fulfill({ json: catalog });
        return;
      }
      await serveSite(route);
    });
    await page.goto('http://makerpanel.test/gallery.html?q=External');
    await page.locator('#gallery-root[aria-busy="false"]').waitFor();
    const external = page.locator('.panel-card').filter({ hasText: 'External warning' });
    assert.equal(await external.locator('.manufacturing-note').textContent(), `Fabrication note: ${externalNote}`);
    assert.equal(await external.locator('.manufacturing-note img').count(), 0);
    assert.equal(await external.getByRole('link', { name: 'External warning', exact: true }).getAttribute('href'),
      'https://example.com/panel');
    assert.equal(await page.locator('.panel-card').filter({ hasText: 'External plain' })
      .locator('.manufacturing-note').count(), 0);

    for (const slug of ['rail_panel', 'mount_panel', 'switch_panel', 'joystick']) {
      await page.goto(`http://makerpanel.test/customizer.html?panel=${slug}`);
      await page.locator('#customizer-workspace:not([hidden])').waitFor({ timeout: 30000 });
      const note = page.locator('#manufacturing-note');
      assert.equal(await note.isVisible(), slug === 'rail_panel');
      const items = page.locator('#other-items-needed');
      assert.equal(await items.isVisible(), slug !== 'rail_panel');
      assert.deepEqual(await page.locator('#other-items-list a').evaluateAll(links => links.map(link => link.href)),
        (catalog.panels.find(panel => panel.slug === slug).otherItemsNeeded || []).map(item => item.url));
      if (slug === 'joystick') {
        assert.equal(await items.getByRole('link', { name: 'SparkFun Pro Micro RP2350', exact: true })
          .getAttribute('href'), 'https://www.sparkfun.com/sparkfun-pro-micro-rp2350.html');
        assert.equal(await items.getByRole('link', { name: 'SparkFun Qwiic ADC ADS1219', exact: true })
          .getAttribute('href'), 'https://www.sparkfun.com/sparkfun-qwiic-24-bit-adc-4-channel-ads1219.html');
      }
      if (slug === 'rail_panel') {
        assert.equal(await note.locator('span').textContent(), rail.manufacturingNote);
        assert.equal(await page.locator('#customizer-download-fields #manufacturing-note').count(), 1);
        const format = page.getByRole('combobox', { name: 'Output format for rail_panel_2d', exact: true });
        assert.equal(await format.inputValue(), 'svg');
        assert.deepEqual(await format.locator('option').allTextContents(), ['STL', 'SVG']);
        await note.scrollIntoViewIfNeeded();
        for (const width of [390, 1280]) {
          await page.setViewportSize({ width, height: 900 });
          assert.equal(await note.isVisible(), true);
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        }
      }
    }
  } finally {
    await browser.close();
  }
});

test('control-box Customizer hides automatic manufacturing parameters', async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage();
    await page.route('http://makerpanel.test/**', serveSite);
    await page.goto('http://makerpanel.test/customizer.html?panel=makerstack_control_box');
    await page.locator('#customizer-workspace:not([hidden])').waitFor({ timeout: 30000 });
    for (const name of ['width', 'length', 'height', 'bed_size', 'join_clearance', 'split_columns', 'split_rows', 'tile_x', 'tile_y']) {
      assert.equal(await page.locator(`#parameter-controls [name="${name}"]`).count(), 0,
        `${name} must not be a Customizer control`);
    }
    assert.equal(await page.getByLabel('Width in HP (rail-center span)', { exact: true }).inputValue(), '36');
    assert.equal(await page.getByLabel('Length in U (panel span)', { exact: true }).inputValue(), '3');
    assert.equal(await page.getByLabel('Depth in layer units (including base)', { exact: true }).inputValue(), '3');
  } finally {
    await browser.close();
  }
});

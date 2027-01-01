// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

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

test('gallery licensing shows creator, separate terms and original submission without inferring MIT', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const creator = 'Designer <img src=x onerror=alert(1)>';
    const contentLicense = 'CC-BY-4.0; photos by Photographer.\nRetain photo attribution.';
    await page.route('http://makerpanel.test/**', async route => {
      if (new URL(route.request().url()).pathname === '/gallery.json') {
        await route.fulfill({ json: { panels: [
          { slug: 'licensed', title: 'Licensed panel', contributor: creator,
            license: 'CERN-OHL-S-2.0', content_license: contentLicense,
            panel_url: 'panels/licensed/index.html',
            source_url: 'https://github.com/ranch-hand-robotics/makerpanel_contrib/issues/1' },
          { slug: 'listing', title: 'Listing only', contributor: 'Seller',
            license: 'Listing only - design files not supplied',
            content_license: 'MakerPanel may publish and archive these images.',
            panel_url: 'https://example.com/product' },
          { slug: 'legacy', title: 'Legacy panel', panel_url: 'https://example.com/design' },
        ] } });
        return;
      }
      await serveSite(route);
    });
    await page.goto('http://makerpanel.test/gallery.html');
    await page.locator('#gallery-root[aria-busy="false"]').waitFor();
    const licensed = page.locator('.panel-card').filter({ hasText: 'Licensed panel' });
    const text = await licensed.textContent();
    assert.ok(text.includes(`Creator: ${creator}`));
    assert.ok(text.includes('Design license: CERN-OHL-S-2.0'));
    assert.ok(text.includes(`Listing content license / permission: ${contentLicense}`));
    assert.equal(await licensed.locator('.panel-card__attribution img').count(), 0);
    assert.equal(await licensed.getByRole('link', { name: 'Original submission', exact: true })
      .getAttribute('href'), 'https://github.com/ranch-hand-robotics/makerpanel_contrib/issues/1');
    assert.ok((await page.locator('.panel-card').filter({ hasText: 'Listing only' }).textContent())
      .includes('Design license: Listing only - design files not supplied'));
    assert.equal(await page.locator('.panel-card').filter({ hasText: 'Legacy panel' })
      .locator('.panel-card__attribution').count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  } finally {
    await browser.close();
  }
});

test('customizer waits for a typing pause and manual updates cancel the pending refresh', async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage();
    await page.route('http://makerpanel.test/**', serveSite);
    await page.goto('http://makerpanel.test/customizer.html?panel=rail_panel');
    const idle = async () => {
      await page.waitForFunction(() =>
        !document.querySelector('#customizer-workspace')?.hidden &&
        !document.querySelector('#customizer-fields')?.disabled &&
        document.querySelector('#preview-viewport')?.getAttribute('aria-busy') === 'false',
      undefined, { timeout: 30000 });
    };
    await idle();
    assert.notEqual(await page.locator('#customizer-status').getAttribute('data-error'), 'true');
    await page.evaluate(() => {
      const convert = window.babylon_ros.convertOpenSCAD;
      window.previewRequests = [];
      window.babylon_ros = {
        ...window.babylon_ros,
        convertOpenSCAD: options => {
          window.previewRequests.push(options.parameterOverrides.horizontalPitch);
          return convert(options);
        },
      };
    });
    const now = new Date();
    await page.clock.install({ time: now });
    await page.clock.pauseAt(new Date(now.getTime() + 1000));
    const width = page.locator('[name="horizontalPitch"]');
    const equivalent = page.locator('#parameter-horizontalPitch-length');
    assert.equal(await equivalent.innerText(), '254 mm / 10 in');
    const requests = () => page.evaluate(() => window.previewRequests);
    await width.fill('');
    assert.equal(await equivalent.isHidden(), true, 'Clearing the field must not show a stale length');
    for (const digit of '100') {
      await width.pressSequentially(digit);
      await page.clock.runFor(600);
      assert.equal(await width.isEnabled(), true, 'Keep the field editable between keystrokes');
      assert.notEqual(await page.locator('#customizer-status').getAttribute('data-error'), 'true');
      assert.deepEqual(await requests(), [], 'Do not render partial values while the user is still typing');
    }
    assert.equal(await equivalent.innerText(), '508 mm / 20 in', 'Show the new length before rendering');
    await page.clock.runFor(599);
    assert.deepEqual(await requests(), [], 'Wait the full 1.2 seconds after the final keystroke');
    await page.clock.runFor(1);
    assert.deepEqual(await requests(), [100], 'Render once with the complete value');
    await page.clock.resume();
    await idle();
    assert.notEqual(await page.locator('#customizer-status').getAttribute('data-error'), 'true');
    await width.fill('90');
    await page.getByRole('button', { name: 'Update preview', exact: true }).click();
    assert.deepEqual(await requests(), [100, 90], 'Manual preview must not wait for the typing delay');
    await idle();
    await page.clock.runFor(1200);
    assert.deepEqual(await requests(), [100, 90], 'Manual updates must cancel the pending automatic render');
    await page.getByRole('button', { name: 'Reset parameters', exact: true }).click();
    await idle();
    assert.equal(await equivalent.innerText(), '254 mm / 10 in');
  } finally {
    await browser.close();
  }
});

test('contributed panel purchase items show quantities, safe text and the shared affiliate disclosure', async () => {
  const catalog = JSON.parse(await readFile(new URL('../site/gallery.json', import.meta.url), 'utf8'));
  const models = JSON.parse(await readFile(new URL('../site/generated/customizer/models.json', import.meta.url), 'utf8'));
  const itemName = 'Component <img src=x onerror=alert(1)>';
  const notes = 'Check fit <script>alert(1)</script>';
  catalog.panels.push({
    slug: 'contributed-items', title: 'Contributed panel', scadFile: 'docs/contrib/contributed-items/panel.scad',
    source_repository: 'ranch-hand-robotics/makerpanel_contrib', issue_number: 1,
    otherItemsNeeded: [{ name: itemName, url: 'https://example.com/part?tag=author&ref=panel',
      quantity: 2, notes }],
  });
  models['contributed-items'] = models.mount_panel;
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage();
    await page.route('http://makerpanel.test/**', async route => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === '/gallery.json' || pathname === '/generated/customizer/models.json') {
        await route.fulfill({ json: pathname === '/gallery.json' ? catalog : models });
        return;
      }
      await serveSite(route);
    });
    await page.goto('http://makerpanel.test/customizer.html?panel=contributed-items');
    await page.locator('#customizer-workspace:not([hidden])').waitFor({ timeout: 30000 });
    const items = page.locator('#other-items-needed');
    assert.equal(await items.isVisible(), true);
    const link = items.getByRole('link', { name: itemName, exact: true });
    assert.equal(await link.getAttribute('href'), 'https://example.com/part?tag=author&ref=panel');
    assert.equal(await link.getAttribute('rel'), 'sponsored noopener noreferrer');
    assert.match(await items.locator('li').textContent(), /Quantity: 2/);
    assert.equal(await items.locator('small').textContent(), notes);
    assert.equal(await items.locator('img, script').count(), 0);
    assert.equal(await items.locator('.affiliate-disclosure').innerText(),
      'Some links are affiliate links. The author of this panel or Ranch Hand Robotics, LLC may receive compensation through affiliate links, at no additional cost to you.');
  } finally {
    await browser.close();
  }
});

test('fabrication warnings and explicit purchase lists appear without implicit hardware or format restrictions', async () => {
  const catalog = JSON.parse(await readFile(new URL('../site/gallery.json', import.meta.url), 'utf8'));
  const rail = catalog.panels.find(panel => panel.slug === 'rail_panel');
  assert.ok(rail.manufacturingNote);
  // Keep the no-implicit-hardware case independent of catalog additions.
  delete rail.otherItemsNeeded;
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
    assert.equal(await page.getByLabel('Width in HP (panel span)', { exact: true }).inputValue(), '35');
    assert.equal(await page.getByLabel('Length in U (panel span)', { exact: true }).inputValue(), '3');
    assert.equal(await page.getByLabel('Depth in layer units (including base)', { exact: true }).inputValue(), '3');
    assert.equal(await page.getByRole('spinbutton', { name: 'Width in HP (panel span)', exact: true })
      .getAttribute('aria-describedby'), 'parameter-horizontalPitch-length');
    assert.equal(await page.locator('#parameter-horizontalPitch-length').innerText(), '177.8 mm / 7 in');
    assert.equal(await page.locator('#parameter-verticalUnits-length').innerText(), '133.35 mm / 5.25 in');
    assert.equal(await page.locator('#parameter-layers-length').count(), 0);
    const style = page.getByRole('combobox', { name: 'Greeble style', exact: true });
    assert.equal(await style.locator('option:checked').innerText(), 'Cyberpunk');
    assert.deepEqual(await style.locator('option').allTextContents(),
      ['Cyberpunk', 'Spaceship', 'Aircraft', 'Airship', 'Steampunk', 'None']);
    for (const label of ['Airship', 'None']) {
      await style.selectOption({ label });
      await page.locator('#preview-progress').waitFor({ state: 'visible' });
      await page.locator('#preview-viewport[aria-busy="false"]').waitFor();
      assert.notEqual(await page.locator('#customizer-status').getAttribute('data-error'), 'true');
    }
  } finally {
    await browser.close();
  }
});

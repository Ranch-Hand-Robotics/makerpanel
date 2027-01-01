// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

test('photo tool shows consolidated credits while the standalone customizer retains its attribution', async () => {
  const [photo, customizer, css] = await Promise.all([
    readFile(new URL('../docs/photo-fit.md', import.meta.url), 'utf8'),
    readFile(new URL('../docs/customizer.md', import.meta.url), 'utf8'),
    readFile(new URL('../docs/css/customizer.css', import.meta.url), 'utf8'),
  ]);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(photo.slice(photo.indexOf('<div'), photo.indexOf('<script')));
    await page.locator('#photo-phase-3').evaluate(node => { node.hidden = false; });
    const frame = await (await page.locator('#photo-customizer').elementHandle()).contentFrame();
    await frame.setContent(`<style>${css}</style>${customizer.slice(customizer.indexOf('<section'), customizer.indexOf('<script'))}`);
    const runtimeNotice = frame.locator('.customizer-runtime-notice');
    assert.equal(await runtimeNotice.isVisible(), true, 'Standalone customizers must retain their runtime credits');
    await frame.evaluate(() => document.documentElement.classList.add('customizer-embedded'));
    assert.equal(await runtimeNotice.isVisible(), false, 'The embedded customizer must not repeat the parent credits');
    const credits = page.locator('.photo-fit-credit');
    assert.equal(await credits.isVisible(), true);
    assert.match(await credits.textContent(), /babylon_ros.*OpenSCAD.*js-aruco2 \(MIT\).*Ranch Hand Robotics.*GPL-2.0-or-later/);
    for (const [name, href] of [
      ['babylon_ros', 'https://github.com/Ranch-Hand-Robotics/babylon_ros'],
      ['OpenSCAD', 'https://github.com/openscad/openscad'],
      ['js-aruco2 (MIT)', 'generated/photo-fit/ArUco-LICENSE.txt'],
      ['license', 'generated/customizer/OpenSCAD-COPYING.txt'],
      ['runtime source', 'https://github.com/Ranch-Hand-Robotics/openscad-wasm'],
    ]) {
      assert.equal(await credits.getByRole('link', { name, exact: true }).getAttribute('href'), href);
    }
  } finally {
    await browser.close();
  }
});

test('customizer contains wheel and keyboard scrolling without blocking page scrolling', async () => {
  const [markdown, siteCss, customizerCss] = await Promise.all([
    readFile(new URL('../docs/customizer.md', import.meta.url), 'utf8'),
    readFile(new URL('../docs/css/site.css', import.meta.url), 'utf8'),
    readFile(new URL('../docs/css/customizer.css', import.meta.url), 'utf8'),
  ]);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.setContent(`<style>${siteCss}\n${customizerCss}</style>
      <main class="page-main">${markdown.slice(markdown.indexOf('<section'), markdown.indexOf('<script'))}</main>
      <div style="height: 1200px"></div>`);
    await page.evaluate(() => {
      document.querySelector('#customizer-status').hidden = true;
      document.querySelector('#customizer-workspace').hidden = false;
      document.querySelector('#parameter-controls').innerHTML = Array.from({ length: 20 }, (_, index) =>
        `<label class="customizer-field">Parameter ${index}<input type="number" value="10"></label>`).join('');
      document.querySelector('#other-items-needed').hidden = false;
      document.querySelector('#other-items-list').innerHTML = '<li>Required hardware</li>'.repeat(12);
    });
    const form = page.getByRole('region', { name: 'Design parameters' });
    const scroll = () => form.evaluate(node => ({ top: node.scrollTop, page: window.scrollY }));
    const settled = async () => {
      await page.waitForTimeout(400);
      return scroll();
    };
    await form.scrollIntoViewIfNeeded();
    const size = await form.evaluate(node => ({
      height: node.clientHeight, content: node.scrollHeight,
      box: document.querySelector('#customizer-fields').getBoundingClientRect().height,
      preview: document.querySelector('#renderCanvas').getBoundingClientRect().height,
    }));
    assert.ok(size.content > size.height);
    assert.ok(Math.abs(size.box - size.preview) <= 2);
    assert.ok(size.height < size.box);
    const layout = await page.evaluate(() => {
      const form = document.querySelector('#customizer-form');
      const items = document.querySelector('#other-items-needed');
      const downloads = document.querySelector('.customizer-downloads');
      const shapeBox = document.querySelector('#customizer-fields').getBoundingClientRect();
      const downloadBox = document.querySelector('#customizer-download-fields').getBoundingClientRect();
      const viewBox = document.querySelector('.customizer-preview-tools').getBoundingClientRect();
      const previewBox = document.querySelector('.customizer-preview').getBoundingClientRect();
      const shapeLegend = document.querySelector('#customizer-fields > legend').getBoundingClientRect();
      const buttons = ['reset-camera', 'update-preview', 'reset-parameters'].map(id => document.getElementById(id));
      return {
        actionsOutside: ['update-preview', 'reset-parameters', 'download-zip', 'download-parts']
          .every(id => !form.contains(document.getElementById(id))),
        submitForm: document.querySelector('#update-preview').form?.id,
        bottomAligned: Math.abs(items.getBoundingClientRect().bottom - downloadBox.bottom) <= 2,
        previewBordersAligned: Math.abs(previewBox.top - shapeBox.top) <= 2 &&
          Math.abs(previewBox.bottom - shapeBox.bottom) <= 2 &&
          Math.abs(previewBox.top - (shapeLegend.top + shapeLegend.height / 2)) <= 2,
        viewMatchesPreview: Math.abs(viewBox.width - previewBox.width) <= 2 &&
          Math.abs(viewBox.right - previewBox.right) <= 2 && viewBox.top >= previewBox.bottom,
        downloadsBesideView: downloadBox.left >= viewBox.right && downloadBox.top >= shapeBox.bottom &&
          Math.abs(downloadBox.top - viewBox.top) <= 2,
        buttonsInView: buttons.every(button => document.querySelector('.customizer-preview-tools').contains(button)),
        buttonsAligned: buttons.every(button => Math.abs(button.getBoundingClientRect().top -
          buttons[0].getBoundingClientRect().top) <= 5),
        descriptionsBelow: document.querySelector('.customizer-preview-tools p').getBoundingClientRect().top >=
          Math.max(...buttons.map(button => button.getBoundingClientRect().bottom)),
        sameWidth: Math.abs(shapeBox.width - downloadBox.width) <= 2,
        sameLeft: Math.abs(shapeBox.left - downloadBox.left) <= 2,
        itemsOverflow: items.scrollHeight > items.clientHeight,
        downloadsOverflow: downloads.scrollHeight > downloads.clientHeight,
      };
    });
    assert.equal(layout.actionsOutside, true);
    assert.equal(layout.submitForm, 'customizer-form');
    assert.equal(layout.bottomAligned, true);
    assert.equal(layout.previewBordersAligned, true);
    assert.equal(layout.viewMatchesPreview, true);
    assert.equal(layout.downloadsBesideView, true);
    assert.equal(layout.buttonsInView, true);
    assert.equal(layout.buttonsAligned, true);
    assert.equal(layout.descriptionsBelow, true);
    assert.equal(layout.sameWidth, true);
    assert.equal(layout.sameLeft, true);
    assert.equal(layout.itemsOverflow, true);
    assert.equal(layout.downloadsOverflow, false);
    for (const height of ['1000px', '']) {
      await page.locator('.customizer-downloads').evaluate((node, height) => { node.style.minHeight = height; }, height);
      const spacing = await page.evaluate(() => {
        const workspace = document.querySelector('#customizer-workspace');
        const view = document.querySelector('.customizer-preview-tools').getBoundingClientRect();
        const items = document.querySelector('#other-items-needed').getBoundingClientRect();
        const downloads = document.querySelector('#customizer-download-fields').getBoundingClientRect();
        return {
          gap: items.top - view.bottom,
          expectedGap: parseFloat(getComputedStyle(workspace).rowGap),
          bottomDifference: Math.abs(items.bottom - downloads.bottom),
          hardwareHeight: items.height,
          expectedHardwareHeight: Math.min(450, Math.max(300, innerHeight * .45)),
        };
      });
      assert.ok(Math.abs(spacing.gap - spacing.expectedGap) <= 2);
      assert.ok(spacing.bottomDifference <= 2);
      assert.ok(Math.abs(spacing.hardwareHeight - spacing.expectedHardwareHeight) <= 2);
    }
    await page.locator('#other-items-needed').evaluate(node => { node.hidden = true; });
    assert.ok(await page.evaluate(() => Math.abs(
      document.querySelector('.customizer-preview-tools').getBoundingClientRect().bottom -
      document.querySelector('#customizer-download-fields').getBoundingClientRect().bottom) <= 2));
    await page.locator('#other-items-needed').evaluate(node => { node.hidden = false; });
    const actionsTop = () => page.locator('.customizer-downloads').evaluate(node => node.getBoundingClientRect().top);
    const beforeActionsTop = await actionsTop();
    const legendTop = () => page.locator('#customizer-fields legend').evaluate(node => node.getBoundingClientRect().top);
    const beforeLegendTop = await legendTop();

    const bounds = await form.boundingBox();
    await page.mouse.move(bounds.x + bounds.width - 25, bounds.y + 30);
    const beforeWheel = await scroll();
    await page.mouse.wheel(0, 250);
    const afterWheel = await settled();
    assert.ok(afterWheel.top > beforeWheel.top);
    assert.equal(afterWheel.page, beforeWheel.page);
    assert.equal(await actionsTop(), beforeActionsTop);
    assert.equal(await legendTop(), beforeLegendTop);

    await form.focus();
    const beforeKey = await scroll();
    await page.keyboard.press('PageDown');
    const afterKey = await settled();
    assert.ok(afterKey.top > beforeKey.top);
    assert.equal(afterKey.page, beforeKey.page);

    await form.locator('input').first().focus();
    const beforeInputKey = await scroll();
    await page.keyboard.press('PageDown');
    const afterInputKey = await settled();
    assert.ok(afterInputKey.top > beforeInputKey.top);
    assert.equal(afterInputKey.page, beforeInputKey.page);
    await page.keyboard.press('ArrowUp');
    assert.equal(await form.locator('input').first().inputValue(), '11');

    for (const bottom of [true, false]) {
      await form.focus();
      await form.evaluate((node, bottom) => { node.scrollTop = bottom ? node.scrollHeight : 0; }, bottom);
      const before = await scroll();
      const currentBounds = await form.boundingBox();
      await page.mouse.move(currentBounds.x + currentBounds.width - 25, currentBounds.y + 30);
      await page.mouse.wheel(0, bottom ? 400 : -400);
      assert.deepEqual(await settled(), before);
      await page.keyboard.press(bottom ? 'PageDown' : 'PageUp');
      assert.deepEqual(await settled(), before);
    }

    await page.mouse.move(10, 600);
    const beforePageWheel = await scroll();
    await page.mouse.wheel(0, 250);
    const afterPageWheel = await settled();
    assert.ok(afterPageWheel.page > beforePageWheel.page);
    assert.equal(afterPageWheel.top, beforePageWheel.top);
    await page.locator('#model-source').evaluate(node => { node.hidden = false; node.href = '#'; });
    await page.locator('#model-source').focus();
    const beforePageKey = await scroll();
    await page.keyboard.press('PageDown');
    assert.ok((await settled()).page > beforePageKey.page);

    await page.setViewportSize({ width: 390, height: 844 });
    await form.scrollIntoViewIfNeeded();
    assert.ok(await form.evaluate(node => node.scrollHeight > node.clientHeight));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    assert.ok(await page.evaluate(() => {
      const form = document.querySelector('#customizer-form').getBoundingClientRect();
      const downloads = document.querySelector('.customizer-downloads').getBoundingClientRect();
      const items = document.querySelector('#other-items-needed').getBoundingClientRect();
      return form.bottom <= downloads.top && downloads.bottom <= items.top;
    }));
    await form.focus();
    const beforeMobileKey = await scroll();
    await page.keyboard.press('PageDown');
    const afterMobileKey = await settled();
    assert.ok(afterMobileKey.top > beforeMobileKey.top);
    assert.equal(afterMobileKey.page, beforeMobileKey.page);
  } finally {
    await browser.close();
  }
});

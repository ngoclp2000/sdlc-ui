// Run against an unpacked app: node build/verify-tours.mjs path/to/executable
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron } from 'playwright-core';
import { tours } from '../src/tour-model.js';

const profile = await mkdtemp(join(tmpdir(), 'orbit-tours-'));
const config = join(profile, 'claude');
let app;
try {
  await mkdir(join(config, 'projects'), { recursive: true });
  app = await _electron.launch({
    executablePath: resolve(process.argv[2]),
    args: ['--user-data-dir=' + profile, ...(process.platform === 'linux' ? ['--ozone-platform=headless', '--ozone-override-screen-size=1440,1000'] : [])],
    env: { ...process.env, CLAUDE_CONFIG_DIR: config },
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const state = () => page.evaluate(() => window.orbitSdlc('state'));
  const press = (key) => page.keyboard.press(key);
  const click = (selector) => page.locator(selector).click();
  await page.waitForSelector('.tour-trigger');
  const original = await state();
  await press('F1');
  await click('.tour-here');
  await page.waitForSelector('.tour-spot');
  await press('Escape');
  await click('.tour-trigger');
  for (const { id, steps } of tours) {
    await click('[data-topic="' + id + '"]');
    for (const [index, step] of steps.entries()) {
      await page.waitForSelector('.tour-spot');
      assert.equal(await page.locator('.tour-card h2').innerText(), step.title);
      assert.ok(await page.locator('.tour-stage[inert]').count());
      const spot = await page.locator('.tour-spot').boundingBox();
      assert.ok(spot?.width > 5 && spot.height > 5, step.title + JSON.stringify(spot));
      if (id === 'factory' && index === 1) {
        await press('Escape');
        await press('F1');
        await click('.tour-resume');
        assert.equal(await page.locator('.tour-card h2').innerText(), step.title);
      }
      await press('ArrowRight');
    }
    await page.waitForSelector('.tour-menu');
    console.log('Passed', id);
  }
  await press('Escape');
  assert.deepEqual(await state(), original);
  assert.deepEqual(errors, []);
} finally {
  await app?.close();
  await rm(profile, { recursive: true, force: true });
}

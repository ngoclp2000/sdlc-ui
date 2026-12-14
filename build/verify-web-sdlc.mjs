// Run on Linux with a local Chromium. Use a temporary profile and fake CLI.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright-core';
import { createServer, preview } from 'vite';

assert.equal(process.platform, 'linux');
const root = await mkdtemp(join(tmpdir(), 'orbit-local-'));
const project = join(root, 'project');
const config = join(root, '.claude');
const key = 'News/RC5/1234';
const folder = join(project, '.specify/specs', key);
const port = Number(process.env.ORBIT_TEST_PORT || 3000);
const errors = [];
let browser, server;
try {
  Object.assign(process.env, { HOME: root, CLAUDE_CONFIG_DIR: config, ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '',
    CLAUDE_CODE_PLUGIN_CACHE_DIR: '', CLAUDE_CODE_PLUGIN_DIRS: '', ORBIT_DEMO_ONLY:'0', PATH: root + ':/usr/bin:/bin' });
  await mkdir(join(config, 'projects'), { recursive:true });
  await mkdir(join(config, 'skills', 'review'), { recursive:true });
  await writeFile(join(config, 'skills/review/SKILL.md'), '# Review');
  await mkdir(join(project, '.specify/specs/News/RC4/1234'), { recursive:true });
  await mkdir(join(project, '.specify/specs/Billing/RC5/1234'), { recursive:true });
  await mkdir(folder, { recursive:true });
  await writeFile(join(folder, 'spec.md'), '# Kiểm tra thông báo');
  await writeFile(join(folder, 'testcase.md'), '# Kiểm tra danh sách');
  for (const n of [1,2]) {
    const dir = join(folder, 'report', 'run' + n);
    await mkdir(dir, { recursive:true });
    await writeFile(join(dir, 'trace.zip'), 'trace fixture');
    await writeFile(join(dir, 'results.json'), JSON.stringify({ suites:[{ specs:[{ title:'TC01',
      tests:[{ status:n === 1 ? 'unexpected' : 'expected', results:[{ attachments:[{ name:'trace', path:'trace.zip' }] }] }] }] }] }));
  }
  await writeFile(join(root, 'claude'), `#!${process.execPath}
const fs = require('node:fs');
if (process.argv.slice(2).join(' ') === 'auth status') console.log('{"loggedIn":true}');
else if (process.argv.includes('--print')) {
  fs.appendFileSync(process.env.CLAUDE_CONFIG_DIR + '/calls', fs.readFileSync(0,'utf8'));
  console.log('{"result":"Check successful"}');
} else process.exit(1);
`, {mode:0o755});
  if (process.argv.includes('--preview')) server = await preview({ preview:{ port, strictPort:true } });
  else {
    server = await createServer({ server:{ port, strictPort:true } });
    await server.listen();
  }
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
  const page = await browser.newPage({ viewport:{ width:1440, height:900 } });
  page.setDefaultTimeout(15000);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.url().endsWith('/api/sdlc') && !response.ok()) errors.push(response.status() + ' ' + response.request().postDataJSON().action);
  });
  const button = (name) => page.getByRole('button', {name, exact:true}).click();
  const shot = async (file) => {
    if (process.env.ORBIT_SCREENSHOTS) await page.screenshot({ path:join(process.env.ORBIT_SCREENSHOTS, file + '.png'), fullPage:true });
  };
  try {
    await page.goto('http://127.0.0.1:' + port + '/?workspace=sdlc');
    await page.locator('.launch-welcome').waitFor();
    await shot('welcome');
    await button('Chọn checkout');
    assert.equal(await page.getByText('Duyệt…').count(), 0);
    await page.locator('#sdlc-root').fill(project);
    await button('Lưu checkout');
    await page.getByLabel('Lọc module').waitFor();
    assert.equal(await page.locator('.sdlc-view-tabs button').count(), 8);
    await shot('start');
    for (const width of [1100, 768, 390, 320, 1440]) {
      await page.setViewportSize({ width, height:900 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    }
    await page.getByLabel('Lọc module').selectOption('News');
    await page.getByLabel('Lọc phiên bản').selectOption({label:'RC5'});
    await page.locator('.launch-row').click();
    await button('Xem tài liệu và kết quả');
    await button('So sánh testcase');
    await button('So sánh');
    await page.getByText('TC01').waitFor();
    await page.keyboard.press('Escape');
    await button('Tạo luồng một bước');
    const quick = page.locator('.quick-editor');
    await quick.getByLabel('Tên luồng').fill('Rà soát đặc tả RC5');
    await quick.locator('select').selectOption('review');
    await quick.locator('textarea').fill('Review {{specPath}}');
    await quick.getByLabel(/Tệp đầu ra/).fill('notes.md');
    await button('Xem trước');
    await button('Kiểm tra trước khi chạy');
    const run = page.locator('.pf-dialog .primary:enabled');
    await run.waitFor();
    await assert.rejects(readFile(join(config, 'calls')), {code:'ENOENT'});
    await run.click();
    await page.locator('.cp-heading [data-status=passed]').waitFor();
    await shot('cockpit');
    const input = await readFile(join(config, 'calls'), 'utf8');
    assert.ok(input.includes('/review Review .specify/specs/' + key + '/spec.md'));
    assert.equal(input.split('/review Review').length, 2);
    for (const [name, selector] of [['Work items','.sdlc-flow'],['Factory','.factory'],['Memory','.pm'],
      ['Automation','.wa'],['Release','.rc'],['Tổng quan checkout','.sdlc-overview-toolbar'],['Bắt đầu','.launch-run']]) {
      await button(name);
      await page.locator(selector).first().waitFor();
      if (name === 'Work items') {
        await page.locator('.sdlc-item .sdlc-tabs button').filter({ hasText:'Tài liệu' }).first().click();
        await page.locator('.sdlc-item .sdlc-markdown').waitFor();
        await shot('work');
        await page.locator('.sdlc-item .sdlc-tabs button').filter({ hasText:'Kết quả' }).first().click();
        await button('So sánh testcase');
        await button('So sánh');
        await page.getByText('TC01').click();
        const download = page.waitForEvent('download');
        await page.getByRole('button', {name:/Tải trace ZIP/}).first().click();
        assert.equal(await readFile(await (await download).path(), 'utf8'), 'trace fixture');
        await button('Lịch chạy');
        const future = new Date(Date.now() + 86400000);
        const at = new Date(future.getTime() - future.getTimezoneOffset() * 60000).toISOString().slice(0,16);
        await page.locator('input[type=datetime-local]').fill(at);
        await button('Đặt lịch');
        await page.locator('.pf-dialog .primary:enabled').click();
        await page.locator('.sdlc-job').waitFor();
        await button('Xóa lịch Rà soát đặc tả RC5');
        await page.locator('.sdlc-job').waitFor({ state:'detached' });
      }
      if (name === 'Factory') await shot('factory');
      if (name === 'Release') {
        const download = page.waitForEvent('download');
        await page.locator('.rc-export:enabled').click();
        assert.match(await readFile(await (await download).path(), 'utf8'), /Checkout/);
      }
    }
    await page.reload();
    await page.locator('.launch-run').waitFor();
    await page.getByRole('searchbox', { name:'Tìm work item' }).fill(key);
    await page.locator('.launch-row').click();
    await page.locator('.launch-row').filter({hasText:'Rà soát đặc tả RC5'}).waitFor();
    assert.deepEqual(errors, []);
    console.log('Local web SDLC passed. All tools, duplicate IDs, comparison, Preflight, single command, Cockpit and persistence.');
  } catch (error) {
    console.error(errors, (await page.locator('body').innerText()).slice(-800));
    await shot('failed');
    throw error;
  }
} finally {
  await browser?.close();
  await server?.close();
  await rm(root, { recursive:true, force:true });
}

// Linux integration check. Use a temporary checkout and CLI, never a user's credentials.
import { defaultFix } from '../server/auto-fix.mjs';
import { defaultGate } from '../server/quality-gate.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron } from 'playwright-core';

assert.equal(process.platform, 'linux');
const root = await mkdtemp(join(tmpdir(), 'orbit-preflight-'));
const item = 'QLTruyenThong/RC5/1301382';
const checkout = join(root, 'project');
const folder = join(checkout, '.specify/specs', item);
const config = join(root, 'config');
const calls = join(config, 'calls');
let app;
try {
  await mkdir(folder, { recursive: true });
  await mkdir(join(config, 'projects'), { recursive: true });
  await writeFile(join(folder, 'spec.md'), '# Spec');
  await writeFile(join(root, 'claude'), `#!${process.execPath}
const fs = require('node:fs');
const config = process.env.CLAUDE_CONFIG_DIR;
const args = process.argv.slice(2);
if (args.join(' ') === 'auth status') {
  fs.appendFileSync(config + '/calls', 'auth\\n');
  console.log(JSON.stringify({loggedIn:fs.existsSync(config + '/logged-in'), email:'private@example.test'}));
} else if (args.includes('--print')) {
  const input = fs.readFileSync(0, 'utf8');
  fs.writeFileSync(config + '/latest', input);
  const target = input.match(/báo cáo thật tại (.+?\\.json)\\./);
  if (target) {
    const fixed = target[1].includes('orbit-fix-');
    const tests = [{ status: fixed ? 'expected' : 'unexpected', results: [] }];
    fs.writeFileSync(target[1], JSON.stringify({ suites: [{ specs: [{ title: 'TC-02', tests }] }] }));
  }
  fs.appendFileSync(config + '/calls', 'prompt\\n');
  console.log(JSON.stringify({result:'Test successful', usage:{input_tokens:10,output_tokens:7}, session_id:args[args.indexOf('--session-id') + 1]}));
} else process.exit(1);
`, { mode: 0o755 });
  app = await _electron.launch({ executablePath: resolve(process.argv[2]),
    args: ['--ozone-platform=headless', '--ozone-override-screen-size=1440,1000', '--user-data-dir=' + join(root, 'profile')],
    env: { ...process.env, HOME: root, CLAUDE_CONFIG_DIR: config, PATH: root + ':/usr/bin:/bin',
      ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '' } });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(12000);
  const ipc = (action, payload) => page.evaluate(({ action, payload }) => window.orbitSdlc(action, payload), { action, payload });
  const button = (name) => page.getByRole('button', { name, exact: true }).click();
  await page.waitForSelector('.tour-trigger');
  await ipc('configure', { root: checkout });
  await ipc('save', { name: 'Local test', steps: [{
    name: 'Review', skill: '', prompt: 'Review the spec', output: 'review.md', preflight: { spec: 'required', testcase: 'required' },
  }] });
  await button('Luồng SDLC');
  await button('Cockpit');
  await page.locator('.cp-empty').waitFor();
  await page.locator('.cp-tests').getByText('Chưa có báo cáo kiểm thử JSON.').waitFor();
  assert.match(await page.locator('.cp-item').innerText(), /Spec/);
  assert.equal(await page.locator('.cp-files button:disabled').count(), 4);
  await button('Work items');
  await button('Preflight');
  const dialog = page.locator('.pf-dialog');
  await dialog.locator('.pf-verdict').waitFor();
  assert.match(await dialog.innerText(), /Chưa đăng nhập/);
  assert.doesNotMatch(await dialog.innerText(), /private@example/);
  await writeFile(join(config, 'logged-in'), '');
  await button('Kiểm tra lại');
  await dialog.getByText(/Đã đăng nhập/).waitFor();
  assert.equal(await dialog.locator('.pf-row[data-check=block]').count(), 1);
  await page.keyboard.press('Escape');
  assert.equal((await ipc('state')).runs.length, 0);
  await button('Chạy luồng');
  await dialog.locator('.pf-verdict').waitFor();
  assert.ok(await dialog.locator('.primary').isDisabled());
  await writeFile(join(folder, 'testcase.md'), '# Testcase');
  await button('Kiểm tra lại');
  await dialog.locator('.primary:enabled').waitFor();
  assert.doesNotMatch(await readFile(calls, 'utf8'), /prompt/);
  await dialog.locator('.primary').click();
  await page.locator('.sdlc-runs [data-status=passed]').first().waitFor();
  const run = (await ipc('state')).runs[0];
  assert.equal(run.status, 'passed');
  assert.ok(!run.preflight.blocked);
  assert.doesNotMatch(JSON.stringify(run.preflight), /private@example/);
  assert.equal((await readFile(calls, 'utf8')).split('prompt').length - 1, 1);
  // Check the saved evidence against a changed checkout without spending a second prompt.
  assert.equal(run.steps[0].tokens, 17);
  await writeFile(join(checkout, run.reportPath, 'results.json'), JSON.stringify({
    suites: [{ specs: [{ title: 'TC-01', tests: [{ status: 'unexpected', results: [{ error: { message: 'Mock failure' } }] }] }] }],
  }));
  await button('Cockpit');
  await page.locator('.cp-station').getByText('Test successful').waitFor();
  assert.match(await page.locator('.cp-metrics').innerText(), /17/);
  await page.locator('.cp-source[data-linked=true]').waitFor();
  await page.locator('.cp-chart button').filter({ hasText: 'Lỗi' }).click();
  await page.locator('.cp-dialog summary').click();
  await page.locator('.cp-dialog').getByText('Mock failure').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.cp-files button').filter({ hasText: 'spec.md' }).click();
  await page.locator('.cp-dialog article').getByText('Spec').waitFor();
  await page.keyboard.press('Escape');
  await writeFile(join(folder, 'testcase.md'), '');
  await button('Kiểm tra bản đã lưu');
  await dialog.locator('.pf-row[data-check=block]').waitFor();
  assert.ok(!(await ipc('state')).runs[0].preflight.blocked);
  assert.equal((await readFile(calls, 'utf8')).split('prompt').length - 1, 1);
  await dialog.locator('.pf-row[data-check=block] button').first().click();
  await page.waitForSelector('.sdlc-flow .pf-editor[open]');
  await writeFile(join(folder, 'testcase.md'), '# Testcase');
  const saved = await ipc('save', { name: 'Local repair', steps: [{
    name: 'QA', prompt: 'Test the checkout', output: 'summary.md', gate: { ...defaultGate, autoFix: defaultFix },
  }] });
  const created = await ipc('run', { item, flowId: saved.id });
  await button('Cockpit');
  await page.locator('.cp-heading select option[value="' + created.id + '"]').waitFor({ state: 'attached' });
  await page.locator('.cp-heading select').selectOption(created.id);
  await page.locator('.gate-actions .primary').waitFor();
  assert.equal((await readFile(calls, 'utf8')).split('prompt').length - 1, 2);
  await button('Duyệt vòng sửa');
  await page.waitForSelector('.cp-heading [data-status=passed]');
  const fixed = (await ipc('state')).runs[0].steps[0];
  assert.equal(fixed.tokens, 68);
  assert.equal(fixed.gate.repair.rounds[0].fixed, 1);
  assert.equal((await readFile(calls, 'utf8')).split('prompt').length - 1, 5);
  assert.equal(await page.locator('.fix-session option').count(), 5);
  await page.locator('.fix-session select').selectOption('2');
  await page.locator('.fix-round > summary').click();
  assert.match(await page.locator('.fix-round').innerText(), /TC-02/);
  await page.locator('.cp-tests header button').click();
  assert.equal(await page.locator('.sdlc-test-select select').first().inputValue(), fixed.gate.repair.initialFile);
  await page.locator('.cp-dialog .primary').click();
  await page.locator('.sdlc-test-badge[data-change=fixed]').first().waitFor();
  await page.keyboard.press('Escape');
  console.log('Packaged Auto Fix passed. Approved once, three phases, distinct sessions, real gate files and case comparison.');
  // The Release board must pick the final Verify file, not the first failed results.json.
  await writeFile(join(folder, 'report/implement.report.md'), 'Implemented');
  const other = join(checkout, '.specify/specs/Other/RC5/1301382');
  await mkdir(other, { recursive: true });
  await writeFile(join(other, 'spec.md'), '# Missing testcase');
  await button('Release');
  await page.locator('.rc tr[data-group=ready]').waitFor();
  assert.equal(await page.locator('.rc-name').count(), 2);
  await page.locator('.rc tr[data-group=ready] .rc-name').click();
  assert.match(await page.locator('.rc-detail').innerText(), /orbit-fix-/);
  const csv = join(root, 'release.csv');
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, csv);
  await page.locator('.rc-export').click();
  await page.locator('.rc [role=status]').filter({ hasText: 'Đã xuất' }).waitFor();
  const contents = await readFile(csv, 'utf8');
  assert.ok(contents.startsWith('\ufeff"Checkout"'));
  assert.match(contents, /orbit-fix-/);
  assert.doesNotMatch(contents, /private@example|Test successful|Review the spec/);
  await page.locator('.rc thead input').check();
  await page.locator('.rc-batch .primary').click();
  await page.locator('.rc-review [data-block=true] input:disabled').waitFor();
  assert.equal((await readFile(calls, 'utf8')).split('prompt').length - 1, 5);
  await button('Xếp hàng 1 work item');
  await page.locator('.rc [role=status]').filter({ hasText: 'Đã xếp hàng' }).waitFor();
  await page.locator('.rc tr[data-group=missing]').filter({ hasText: 'QLTruyenThong' })
    .getByText('Lần chạy này chưa có kết quả kiểm thử', { exact: true }).first().waitFor();
  assert.equal((await ipc('state')).runs[0].status, 'passed');
  assert.equal((await readFile(calls, 'utf8')).split('prompt').length - 1, 6);
  assert.equal((await ipc('state')).runs[0].item, item);
  console.log('Packaged Release passed. Auto Fix evidence, native CSV, mixed Preflight, explicit batch and duplicate numeric IDs.');
  // Save a reviewed excerpt from the station, then pin it through the actual editor.
  await page.locator('.rc tr[data-group=missing]').filter({ hasText: 'QLTruyenThong' }).locator('.icon-button').click();
  await button('Lưu vào Memory');
  assert.equal(await page.locator('.pm-form textarea').inputValue(), 'Test successful');
  await page.locator('.pm-form input').fill('Review rule');
  await page.locator('.pm-form textarea').fill('Keep {{workItem}} literal');
  await button('Lưu ghi chú');
  await page.locator('.pm-form').waitFor({ state: 'hidden' });
  await button('Memory');
  await page.locator('.pm-detail').getByText('Review rule').waitFor();
  await page.locator('.pm-links button').click();
  await page.locator('.pm-picker > summary').click();
  await page.locator('.pm-options input').click();
  await page.locator('.pm-pinned input:checked').waitFor();
  await button('Lưu luồng');
  await page.locator('.sdlc-feedback').filter({ hasText: 'Đã lưu luồng' }).waitFor();
  await page.locator('.factory-controls .primary').click();
  await dialog.locator('.pf-checks').getByText('Project Memory').waitFor();
  await dialog.locator('.primary').click();
  await page.locator('.pm-used').waitFor();
  await page.locator('.pm-used > summary').click();
  await page.locator('.pm-references pre').filter({ hasText: 'Keep {{workItem}} literal' }).waitFor();
  await page.locator('.factory-detail .pm-capture').waitFor();
  const actual = await readFile(join(config, 'latest'), 'utf8');
  assert.ok(actual.includes('Keep {{workItem}} literal'));
  assert.ok(!actual.includes('Test successful'));
  assert.equal((await ipc('state')).runs[0].steps[0].memory[0].revision, 1);
  console.log('Packaged Memory passed. Captured a station result, edited, pinned, checked Preflight, CLI input and station snapshot.');
  // Watch a real checkout. Only the external Claude executable is a fixture.
  const workspace = (await ipc('state')).active;
  const promptCount = async () => (await readFile(calls, 'utf8')).split('prompt').length - 1;
  const before = await promptCount();
  await button('Automation');
  await button('Tạo quy tắc');
  await page.locator('.wa-form input').first().fill('Review new items');
  await button('Lưu quy tắc');
  await page.locator('.wa-detail').getByText('Review new items').waitFor();
  await button('Kiểm tra thử');
  await dialog.locator('.pf-verdict').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await promptCount(), before);
  await page.evaluate(() => { window.confirm = () => true; });
  await button('Bật quy tắc');
  await page.locator('.wa-detail button').filter({ hasText: 'Tạm dừng' }).waitFor();
  const work = 'QLTruyenThong/RC5/1301400';
  const newFolder = join(checkout, '.specify/specs', work);
  await mkdir(newFolder);
  await writeFile(join(newFolder, 'spec.md'), '# New spec');
  await writeFile(join(newFolder, 'testcase.md'), '# Cases');
  await ipc('scanAutomation', { workspace });
  await page.waitForTimeout(5200);
  await ipc('scanAutomation', { workspace });
  await page.locator('.wa-attention').click();
  await page.locator('.wa-log article').getByText(work).waitFor();
  await button('Xem và duyệt');
  await dialog.locator('.pf-checks').getByText('Workflow Automation').waitFor();
  assert.equal(await promptCount(), before);
  await dialog.locator('.primary:enabled').click();
  await page.locator('.wa-toolbar button').filter({ hasText: 'Nhật ký' }).click();
  await page.locator('.wa-log [data-status=passed]').waitFor();
  const event = (await ipc('automationBoard', { workspace })).events[0];
  const automated = (await ipc('state')).runs[0];
  assert.equal(automated.source, 'automation');
  assert.equal(automated.automation.eventId, event.id);
  assert.equal(automated.item, work);
  assert.equal(await promptCount(), before + 1);
  await page.locator('.wa-log article .button').click();
  await page.locator('.cp-station').getByText('Test successful').waitFor();
  console.log('Packaged Automation passed. Rule, dry preview, file detection, approval, single prompt, log and Cockpit.');
  assert.deepEqual(errors, []);
  console.log('Packaged Preflight passed. Logged out, missing input, recheck, explicit run, one prompt, verified Cockpit history, reports, changed input and edit link.');
} finally {
  await app?.close();
  await rm(root, { recursive: true, force: true });
}

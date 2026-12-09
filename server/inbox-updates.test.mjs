import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createInbox } from '../desktop/inbox.mjs';
import { createUpdater, releaseAsset } from '../desktop/updates.mjs';

async function profileFor(t) {
  const profile = await mkdtemp(join(tmpdir(), 'orbit-insights-'));
  t.after(() => rm(profile, { recursive: true, force: true }));
  return profile;
}

test('inbox deduplicates across scans, keeps read state and snoozes per source', async (t) => {
  const profile = await profileFor(t);
  let now = 1_000;
  const inbox = await createInbox(profile, () => now);
  const alert = { sessionId: 'session', agentId: 'scout', eventId: 'result', time: now, warnings: [{ kind: 'error', label: 'Bash' }] };
  await Promise.all([inbox.record('first', [alert, alert]), inbox.record('first', [alert]), inbox.record('second', [alert])]);
  const [entry] = inbox.list('first');
  assert.equal(inbox.list('first').length, 1);
  await inbox.markRead('second', entry.id);
  assert.equal(inbox.list('first')[0].read, false);
  await Promise.all([inbox.markRead('first', entry.id), inbox.mute('first', 'session', true)]);
  const restored = await createInbox(profile, () => now);
  assert.equal(restored.list('first')[0].read, true);
  assert.equal(restored.list('second')[0].read, false);
  assert.equal(restored.isMuted('first', 'session'), true);
  assert.equal(restored.isMuted('second', 'session'), false);
  now += 3_600_000;
  assert.equal(restored.isMuted('first', 'session'), false);
});

const bytes = 'Orbit installer fixture';
const name = 'Orbit-SDLC-0.4.0-linux-x86_64.AppImage';
const asset = {
  name, browser_download_url: 'https://github.com/ngoclp2000/sdlc-ui/releases/download/v0.4.0/' + name,
  size: Buffer.byteLength(bytes), digest: 'sha256:' + createHash('sha256').update(bytes).digest('hex'),
};
const release = { tag_name: 'v0.4.0', assets: [asset] };
const device = { version: '0.3.9', platform: 'linux', arch: 'x64' };

test('update selects stable newer builds and verifies downloads before waiting for install consent', async (t) => {
  assert.equal(releaseAsset(release, device).name, name);
  assert.equal(releaseAsset(release, { ...device, version: '0.4.0' }), null);
  assert.equal(releaseAsset({ ...release, prerelease: true }, device), null);
  assert.equal(releaseAsset(release, { ...device, arch: 'arm64' }).unavailable, true);
  assert.equal(releaseAsset({ ...release, assets: [{ ...asset, digest: '' }] }, device).unavailable, true);
  const profile = await profileFor(t);
  const installs = [];
  const update = createUpdater({ ...device, profile, openInstaller: (path) => installs.push(path), fetchResource: async (url) => {
    if (url.includes('api.github.com')) return Response.json(release);
    if (url === asset.browser_download_url) return Response.redirect('https://release-assets.githubusercontent.com/orbit');
    assert.equal(url, 'https://release-assets.githubusercontent.com/orbit');
    return new Response(bytes);
  } });
  await update.check();
  assert.equal(update.getState().status, 'available');
  assert.equal(installs.length, 0);
  await update.download();
  assert.equal(update.getState().status, 'downloaded');
  assert.equal(installs.length, 0);
  await update.check();
  assert.equal(update.getState().status, 'downloaded');
  await update.install();
  assert.equal(await readFile(installs[0], 'utf8'), bytes);
});

test('updater rejects alternate download hosts and installer bytes with the wrong digest', async (t) => {
  const profile = await profileFor(t);
  let conflictingRedirect = true;
  const update = createUpdater({ ...device, profile, openInstaller: () => assert.fail('Opened unsafe installer'), fetchResource: async (url) => {
    if (url.includes('api.github.com')) return Response.json(release);
    assert.equal(url, asset.browser_download_url);
    return conflictingRedirect ? Response.redirect('https://example.org/orbit') : new Response('X'.repeat(asset.size));
  } });
  await update.check();
  await update.download();
  assert.match(update.getState().message, /Địa chỉ tải/);
  conflictingRedirect = false;
  await update.download();
  assert.match(update.getState().message, /Không xác minh/);
  await update.install();
  await assert.rejects(stat(join(profile, 'updates', name)), { code: 'ENOENT' });
  await assert.rejects(stat(join(profile, 'updates', name + '.part')), { code: 'ENOENT' });
});

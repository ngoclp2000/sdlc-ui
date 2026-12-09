import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { chmod, mkdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const repository = 'ngoclp2000/sdlc-ui';
const releaseEndpoint = `https://api.github.com/repos/${repository}/releases/latest`;
const downloadHosts = new Set(['github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com', 'github-releases.githubusercontent.com']);
const maxSize = 400 * 1024 * 1024;

function versionParts(tag) {
  return /^v?(\d+)\.(\d+)\.(\d+)$/.exec(tag)?.slice(1).map(Number);
}

export function releaseAsset(release, { version, platform, arch }) {
  const current = versionParts(version);
  const next = versionParts(release.tag_name);
  const difference = next?.map((value, i) => value - current?.[i]).find((value) => value !== 0);
  if (!current || !next || release.draft || release.prerelease || !(difference > 0)) return null;
  const tag = 'v' + next.join('.');
  if (release.tag_name !== tag) return null;
  const prefix = `Orbit-SDLC-${next.join('.')}-`;
  const variants = {
    win32: [`win-${arch}.exe`], darwin: [`mac-${arch}.dmg`],
    linux: [`linux-${arch}.AppImage`, `linux-${arch === 'x64' ? 'x86_64' : arch}.AppImage`],
  };
  const allowed = (variants[platform] || []).map((file) => prefix + file);
  return (release.assets || []).flatMap((asset) => {
    const hash = /^sha256:([a-f\d]{64})$/i.exec(asset.digest || '')?.[1]?.toLowerCase();
    const url = `https://github.com/${repository}/releases/download/${tag}/${asset.name}`;
    return allowed.includes(asset.name) && url === asset.browser_download_url && hash && Number.isSafeInteger(asset.size) &&
      asset.size > 0 && asset.size <= maxSize ? [{ version: next.join('.'), name: asset.name, url, hash, size: asset.size }] : [];
  })[0] || { version: next.join('.'), unavailable: true };
}

async function fetchInstaller(url, fetchResource) {
  const signal = AbortSignal.timeout(300_000);
  for (let attempt = 0; attempt < 5; attempt++) {
    const target = new URL(url);
    if (target.protocol !== 'https:' || target.port || target.username || target.password || !downloadHosts.has(target.hostname)) {
      throw new Error('Địa chỉ tải bản cập nhật không hợp lệ.');
    }
    const response = await fetchResource(target.href, { redirect: 'manual', signal });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location) break;
      url = new URL(location, target).href;
    } else if (response.ok && response.body) return response.body;
    else {
      await response.body?.cancel();
      break;
    }
  }
  throw new Error('Không tải được bộ cài từ GitHub.');
}

async function verified(path, asset) {
  const digest = createHash('sha256');
  let bytes = 0;
  for await (const chunk of createReadStream(path)) {
    bytes += chunk.length;
    if (bytes > asset.size) return false;
    digest.update(chunk);
  }
  return bytes === asset.size && digest.digest('hex') === asset.hash;
}

export function createUpdater({ profile, version, platform, arch, openInstaller, fetchResource = fetch }) {
  let state = { status: 'idle', installed: version };
  let asset;
  let operation;
  const directory = join(profile, 'updates');
  const getState = () => state;

  function set(status, details = {}) {
    state = { status, installed: version, version: asset?.version, ...details };
  }

  function run(action) {
    if (operation) return operation;
    operation = action().catch((error) => set('error', { message: error.message })).finally(() => { operation = null; });
    return operation;
  }

  function check() {
    return run(async () => {
      set('checking');
      const response = await fetchResource(releaseEndpoint, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(12_000) });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error('Không kiểm tra được bản phát hành trên GitHub.');
      }
      asset = releaseAsset(await response.json(), { version, platform, arch });
      if (!asset) set('current');
      else if (asset.unavailable) set('unavailable');
      else {
        const ready = await verified(join(directory, asset.name), asset).catch(() => false);
        set(ready ? 'downloaded' : 'available');
      }
    });
  }

  function download() {
    if (operation || !asset?.name || !['available', 'error'].includes(state.status)) return operation;
    return run(async () => {
      const installer = join(directory, asset.name);
      const partial = installer + '.part';
      set('downloading', { percent: 0 });
      await mkdir(directory, { recursive: true });
      try {
        const body = await fetchInstaller(asset.url, fetchResource);
        let bytes = 0;
        const progress = new Transform({ transform(chunk, _encoding, done) {
          bytes += chunk.length;
          if (bytes > asset.size) return done(new Error('Kích thước bộ cài không khớp.'));
          set('downloading', { percent: Math.floor(bytes / asset.size * 100) });
          done(null, chunk);
        } });
        await pipeline(Readable.fromWeb(body), progress, createWriteStream(partial, { mode: 0o600 }));
        if (!(await verified(partial, asset))) throw new Error('Không xác minh được bộ cài đã tải.');
        if (platform === 'linux') await chmod(partial, 0o700);
        await rename(partial, installer);
        set('downloaded');
      } finally {
        await rm(partial, { force: true });
      }
    });
  }

  function install() {
    if (operation || state.status !== 'downloaded') return operation;
    return run(async () => {
      const installer = join(directory, asset.name);
      if (!(await verified(installer, asset))) throw new Error('Bộ cài đã thay đổi. Hãy tải lại.');
      await openInstaller(installer);
    });
  }

  return { getState, check, download, install };
}

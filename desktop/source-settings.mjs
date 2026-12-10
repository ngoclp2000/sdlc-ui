import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createSessionApi } from '../server/api.mjs';
import { createSessionStore } from '../server/sessions.mjs';
import { customClaudeSource, defaultClaudeSource, verifyClaudeSource } from '../server/source.mjs';
import { writeCatalogSetting } from '../server/catalog.mjs';

export async function createSourceSettings(profile, fallback = defaultClaudeSource(), interactions) {
  const file = join(profile, 'claude-source.json');
  let active = fallback;
  try {
    const saved = JSON.parse(await readFile(file, 'utf8'));
    if (saved?.configDir) active = customClaudeSource(saved.configDir, { configRoot: true });
  } catch (error) {
    if (error.code && error.code !== 'ENOENT') console.error('Orbit source settings:', error.code);
  }
  let store = createSessionStore(active.configDir);
  await interactions?.useSource(active.configDir);
  let api = createSessionApi({ source: active, store, interactions });
  let queue = Promise.resolve();

  function enqueue(action) {
    const operation = queue.then(action);
    queue = operation.catch(() => {});
    return operation;
  }

  function persist(next) {
    return enqueue(async () => {
      if (next.origin === 'custom') await verifyClaudeSource(next);
      const temporary = join(profile, 'claude-source-' + randomUUID() + '.tmp');
      try {
        await mkdir(profile, { recursive: true });
        const value = next.origin === 'custom' ? { configDir: next.configDir } : {};
        await writeFile(temporary, JSON.stringify(value), { flag: 'wx', mode: 0o600 });
        await rename(temporary, file);
      } catch (error) {
        console.error('Orbit source settings:', error.code || error.message);
        await rm(temporary, { force: true }).catch(() => {});
        throw new Error('Không lưu được lựa chọn thư mục. Kiểm tra quyền ghi của hồ sơ Orbit.');
      }
      active = next;
      store = createSessionStore(active.configDir);
      await interactions?.useSource(active.configDir);
      api = createSessionApi({ source: active, store, interactions });
      return active;
    });
  }

  return {
    get current() { return active; },
    handle(url, method) { return api(url, method); },
    usageCrossings(options) { return store.usageCrossings(options); },
    async apply(value) { return persist(customClaudeSource(value)); },
    reset() { return persist(fallback); },
    configure(expectedFolder, change) {
      return enqueue(async () => {
        if (expectedFolder !== active.configDir) throw new Error('Nguồn Claude Code đã đổi. Hãy tải lại Skills & Tools.');
        await writeCatalogSetting(active.configDir, change);
      });
    },
    configureInteractions(expectedFolder, enabled) {
      return enqueue(() => interactions?.configure(expectedFolder, enabled));
    },
  };
}

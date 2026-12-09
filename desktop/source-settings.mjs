import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createSessionApi } from '../server/api.mjs';
import { customClaudeSource, defaultClaudeSource, verifyClaudeSource } from '../server/source.mjs';

export async function createSourceSettings(profile, fallback = defaultClaudeSource()) {
  const file = join(profile, 'claude-source.json');
  let active = fallback;
  try {
    const saved = JSON.parse(await readFile(file, 'utf8'));
    if (saved?.configDir) active = customClaudeSource(saved.configDir, { configRoot: true });
  } catch (error) {
    if (error.code && error.code !== 'ENOENT') console.error('Orbit source settings:', error.code);
  }
  let api = createSessionApi({ source: active });
  let queue = Promise.resolve();

  function persist(next) {
    const operation = queue.then(async () => {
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
      api = createSessionApi({ source: active });
      return active;
    });
    queue = operation.catch(() => {});
    return operation;
  }

  return {
    get current() { return active; },
    handle(url, method) { return api(url, method); },
    async apply(value) { return persist(customClaudeSource(value)); },
    reset() { return persist(fallback); },
  };
}

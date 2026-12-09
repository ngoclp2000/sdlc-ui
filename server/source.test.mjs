import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, win32 } from 'node:path';
import { test } from 'node:test';
import { createSourceSettings } from '../desktop/source-settings.mjs';
import { createSessionApi } from './api.mjs';
import { customClaudeSource, defaultClaudeSource } from './source.mjs';

test('normalizes Windows and WSL UNC paths without losing the distribution or home folder', () => {
  const options = { paths: win32, home: 'C:\\Users\\Orbit', platform: 'win32' };
  for (const server of ['wsl.localhost', 'wsl$']) {
    const configDir = '\\\\' + server + '\\Ubuntu-24.04\\home\\mai\\.claude';
    const root = customClaudeSource(configDir, options);
    const projects = customClaudeSource(configDir + '\\Projects\\', options);
    assert.deepEqual(root, projects);
    assert.equal(root.configDir, configDir);
    assert.equal(root.projectsDir, configDir + '\\projects');
  }
  assert.equal(customClaudeSource('~\\Claude Config', options).projectsDir, 'C:\\Users\\Orbit\\Claude Config\\projects');
  assert.throws(() => customClaudeSource('/home/mai/.claude', options), /đường dẫn UNC/);
});

test('switches local catalogs, persists the selection and restores the configured default', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'orbit-sources-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const profile = join(root, 'profile');
  const configA = join(root, 'Default Config');
  const configB = join(root, 'Custom Config', 'projects');
  const id = '00000000-0000-4000-8000-000000000023';
  for (const [config, title] of [[configA, 'Original session'], [configB, 'Selected session']]) {
    const project = join(config, 'projects', '-project');
    await mkdir(project, { recursive: true });
    await writeFile(join(project, id + '.jsonl'), JSON.stringify({
      type: 'user', timestamp: new Date().toISOString(), message: { content: title },
    }) + '\n');
  }

  const fallback = defaultClaudeSource(configA);
  const settings = await createSourceSettings(profile, fallback);
  const catalog = () => settings.handle(new URL('orbit://app/api/sessions'), 'GET');
  const initial = await catalog();
  assert.equal(initial.body.source.origin, 'environment');
  assert.equal(initial.body.sessions[0].title, 'Original session');

  await assert.rejects(settings.apply(join(root, 'missing')), /Không tìm thấy thư mục projects/);
  assert.deepEqual(settings.current, fallback);
  const selected = await settings.apply(join(configB, 'projects'));
  assert.equal(selected.origin, 'custom');
  assert.equal(selected.configDir, configB);
  assert.equal((await catalog()).body.sessions[0].title, 'Selected session');
  assert.deepEqual(JSON.parse(await readFile(join(profile, 'claude-source.json'), 'utf8')), { configDir: configB });

  const restarted = await createSourceSettings(profile, fallback);
  assert.deepEqual(restarted.current, selected);
  await rm(join(configB, 'projects'), { recursive: true });
  const unavailable = await restarted.handle(new URL('orbit://app/api/sessions'), 'GET');
  assert.deepEqual(unavailable.body.source, selected);
  assert.deepEqual(unavailable.body.sessions, []);

  await restarted.reset();
  assert.deepEqual((await createSourceSettings(profile, fallback)).current, fallback);
});

test('reports the exact source on localhost and keeps the demo catalog free of local paths', async () => {
  const config = join(tmpdir(), 'orbit-empty-source-test');
  const route = new URL('http://localhost/api/sessions');
  const local = await createSessionApi({ configDir: config })(route, 'GET');
  assert.equal(local.body.source.projectsDir, join(config, 'projects'));
  const preview = await createSessionApi({ demoOnly: true, configDir: config })(route, 'GET');
  assert.deepEqual(preview.body, { demoOnly: true, sessions: [] });
});

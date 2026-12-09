import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, win32 } from 'node:path';
import { test } from 'node:test';
import { createSourceSettings } from '../desktop/source-settings.mjs';
import { catalog, workspacePath, writeCatalogSetting } from './catalog.mjs';
import { defaultClaudeSource } from './source.mjs';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'orbit-catalog-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

async function write(file, content) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, typeof content === 'string' ? content : JSON.stringify(content));
}

test('combines skill scopes, exact tool rules and deduplicated calls without returning config values', async (t) => {
  const root = await fixture(t);
  const config = join(root, '.claude');
  const cwd = join(root, 'workspace');
  const local = join(cwd, '.claude');
  await Promise.all([
    write(join(config, 'skills', 'review', 'SKILL.md'), '---\ndescription: Personal review\n---\nFull personal instructions'),
    write(join(local, 'skills', 'review', 'SKILL.md'), '---\ndescription: Project duplicate\n---\nFull project instructions'),
    write(join(local, 'commands', 'release.md'), '---\ndescription: Check next release\n---\nRelease instructions'),
    write(join(config, 'settings.json'), { env: { PRIVATE: 'test-secret' }, permissions: { deny: ['Bash', 'Read(./private/**)'] }, skillOverrides: { review: 'name-only' } }),
    write(join(local, 'settings.local.json'), { permissions: { deny: ['Bash', 'Edit'] }, skillOverrides: { review: 'off' } }),
    write(join(cwd, '.mcp.json'), { mcpServers: { projectServer: { env: { PRIVATE: 'test-secret' } } } }),
  ]);
  const call = { type: 'assistant', message: { content: [
    { type: 'tool_use', id: 'a', name: 'Skill', input: { skill: 'review' } },
    { type: 'tool_use', id: 'b', name: 'mcp__projectServer__lookup', input: { payload: 'test-secret' } },
  ] } };
  const result = await catalog(config, { cwd, main: [call, call], children: [{ records: [call] }] });
  assert.deepEqual(result.skills, [
    { name: 'release', scope: 'project', kind: 'command', description: 'Check next release', uses: 0, mode: 'default', projectMode: null },
    { name: 'review', scope: 'personal', kind: 'skill', description: 'Personal review', uses: 1, mode: 'name-only', projectMode: 'off' },
  ]);
  assert.deepEqual(result.tools.find((item) => item.name === 'Bash'), { name: 'Bash', uses: 0, personalDeny: true, projectDeny: true });
  assert.equal(result.tools.find((item) => item.name === 'mcp__projectServer__lookup').uses, 1);
  assert.equal(result.tools.find((item) => item.name === 'Read').personalDeny, false);
  assert.deepEqual(result.mcpServers, ['projectServer']);
  assert.doesNotMatch(JSON.stringify(result), /test-secret|Full personal instructions/);
  assert.deepEqual(result.warnings, []);
});

test('writes personal controls in sequence and preserves unrelated settings and denial rules', async (t) => {
  const root = await fixture(t);
  const config = join(root, 'config');
  const file = join(config, 'settings.json');
  const original = { env: { PRIVATE: 'test-value' }, permissions: { allow: ['Read'], deny: ['Bash(git push *)', 'Edit'] }, skillOverrides: { legacy: 'off' } };
  await write(file, original);
  const profile = await createSourceSettings(join(root, 'profile'), defaultClaudeSource(config));
  await Promise.all([
    profile.configure(config, { kind: 'skill', name: 'review', value: 'user-invocable-only' }),
    profile.configure(config, { kind: 'tool', name: 'Bash', value: true }),
  ]);
  const saved = () => readFile(file, 'utf8').then(JSON.parse);
  assert.deepEqual(await saved(), {
    ...original,
    permissions: { allow: ['Read'], deny: ['Bash(git push *)', 'Edit', 'Bash'] },
    skillOverrides: { legacy: 'off', review: 'user-invocable-only' },
  });
  await assert.rejects(profile.configure(join(root, 'other'), { kind: 'tool', name: 'Bash', value: false }), /Nguồn Claude Code đã đổi/);
  await assert.rejects(writeCatalogSetting(config, { kind: 'tool', name: 'Bash(git push *)', value: false }), /không hợp lệ/);
  await profile.configure(config, { kind: 'tool', name: 'Bash', value: false });
  await profile.configure(config, { kind: 'skill', name: 'review', value: 'default' });
  assert.deepEqual(await saved(), original);
  await write(file, '{invalid');
  await assert.rejects(profile.configure(config, { kind: 'tool', name: 'Bash', value: true }), /JSON không hợp lệ/);
  assert.equal(await readFile(file, 'utf8'), '{invalid');
});

test('opens a WSL project through the distro matching the active Claude config', () => {
  assert.equal(workspacePath('/home/mai/project', '\\\\wsl.localhost\\Ubuntu\\home\\mai\\.claude', win32),
    '\\\\wsl.localhost\\Ubuntu\\home\\mai\\project');
  assert.equal(workspacePath('/home/mai/project', 'C:\\Users\\Orbit\\.claude', win32), null);
});

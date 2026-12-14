import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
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

test('installed plugins expose namespaced skills, custom paths, command metadata and counts without prompts', async (t) => {
  const config = await fixture(t);
  const folder = join(config, 'plugins', 'cache', 'team', 'suite', '2.1.0');
  await write(join(config, 'settings.json'), { enabledPlugins: { 'suite@team': true }, skillOverrides: { 'dev:review': 'off' } });
  await write(join(config, 'plugins', 'installed_plugins.json'), { version: 2, plugins: {
    'suite@team': [{ scope: 'user', version: '2.1.0', installPath: folder }],
  } });
  await write(join(folder, '.claude-plugin', 'plugin.json'), {
    name: 'dev', skills: ['./extra', './special'], commands: {
      check: { source: './commands/test.md' }, about: { content: 'Secret inline', description: 'About' },
    },
  });
  await write(join(folder, 'skills', 'folder', 'SKILL.md'), '---\r\nname: "dev:review"\r\ndescription: Review changes\r\n---\r\nSecret body');
  await write(join(folder, 'extra', 'write', 'SKILL.md'), '---\nname: docs\n---\nSecret docs');
  await write(join(folder, 'special', 'SKILL.md'), 'Secret skill');
  await write(join(folder, 'commands', 'test.md'), '---\ndescription: Check project\n---\nSecret command');
  await write(join(folder, '..', '1.0.0', 'skills', 'old', 'SKILL.md'), 'Secret old');
  await write(join(config, 'skills', 'review', 'SKILL.md'), 'Private');
  const call = { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'a', name: 'Skill', input: { skill: 'dev:review' } }] } };
  const list = await catalog(config, { main: [call], children: [] });
  assert.deepEqual(list.skills.map((row) => row.name), ['dev:about', 'dev:check', 'dev:docs', 'dev:review', 'dev:special', 'review']);
  assert.deepEqual(list.skills.find((row) => row.name === 'dev:review'), {
    name: 'dev:review', kind: 'skill', description: 'Review changes', scope: 'plugin', plugin: 'suite@team',
    pluginScope: 'user', version: '2.1.0', uses: 1, mode: 'default', projectMode: null,
  });
  assert.equal(list.skills[1].kind, 'command');
  assert.equal(list.skills[1].description, 'Check project');
  assert.doesNotMatch(JSON.stringify(list), /Secret|Private|installPath/);
});

test('plugin discovery respects scope, local overrides, version selection and disabled entries on refresh', async (t) => {
  const config = await fixture(t);
  const cwd = join(config, 'work');
  const settings = (value) => ({ enabledPlugins: { 'qa@team': value } });
  const installs = [];
  for (const scope of ['local', 'user', 'project']) {
    const installPath = join(config, 'plugins', scope);
    installs.push({ scope, installPath, ...(scope !== 'user' && { projectPath: cwd }) });
    await write(join(installPath, 'commands', 'db', scope + '.md'), 'Review');
  }
  await write(join(config, 'plugins', 'installed_plugins.json'), { version: 2, plugins: { 'qa@team': installs } });
  await write(join(config, 'settings.json'), settings(true));
  await write(join(cwd, '.claude', 'settings.json'), settings(false));
  const names = async (cwd) => (await catalog(config, { cwd, main: [], children: [] })).skills.map((row) => row.name);
  assert.deepEqual(await names(), ['qa:db:user']);
  assert.deepEqual(await names(cwd + '-other'), ['qa:db:user']);
  assert.deepEqual(await names(cwd), []);
  await write(join(cwd, '.claude', 'settings.local.json'), settings(true));
  assert.deepEqual(await names(cwd), ['qa:db:local']);
  assert.deepEqual(await names(join(cwd, 'src')), ['qa:db:local']);
  await write(join(config, 'settings.json'), settings(false));
  assert.deepEqual(await names(), []);
  assert.deepEqual(await names(cwd), ['qa:db:local']);
});

test('old install records, skills-directory plugins and malformed manifests stay isolated', async (t) => {
  const config = await fixture(t);
  const plugins = join(config, 'plugins');
  await write(join(config, 'settings.json'), { enabledPlugins: { 'utils@market': true, 'bad@market': true, 'off@skills-dir': false } });
  await write(join(plugins, 'installed_plugins.json'), { version: 1, plugins: {
    'utils@market': { installPath: join(plugins, 'utils') }, 'bad@market': { installPath: join(plugins, 'bad') },
  } });
  await write(join(plugins, 'bad', '.claude-plugin', 'plugin.json'), '{bad JSON');
  await write(join(plugins, 'utils', 'commands', 'setup.md'), 'Private');
  for (const name of ['team', 'off']) {
    const folder = join(config, 'skills', name);
    await write(join(folder, '.claude-plugin', 'plugin.json'), { name });
    await write(join(folder, 'SKILL.md'), '---\nname: plan\n---\nSecret');
  }
  const list = await catalog(config);
  assert.deepEqual(list.skills.map((row) => row.name), ['team:plan', 'utils:setup']);
  assert.equal(list.warnings.length, 1);
  assert.match(list.warnings[0], /bad@market/);
  await write(join(plugins, 'installed_plugins.json'), 'broken');
  const fallback = await catalog(config);
  assert.deepEqual(fallback.skills.map((row) => row.name), ['team:plan']);
  assert.match(fallback.warnings[0], /installed_plugins/);
});

test('plugin manifest paths and symbolic links cannot read files outside the plugin', async (t) => {
  const config = await fixture(t);
  const folder = join(config, 'skills', 'tools');
  await write(join(config, 'private', 'SKILL.md'), '---\ndescription: secret\n---');
  await write(join(folder, '.claude-plugin', 'plugin.json'), {
    name: 'tools', skills: ['../../private', join(config, 'private'), './linked'],
    commands: ['./mycmd.md', '../../private/SKILL.md'],
  });
  await write(join(folder, 'mycmd.md'), 'Command');
  await symlink(join(config, 'private'), join(folder, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
  const list = await catalog(config);
  assert.deepEqual(list.skills.map((row) => row.name), ['tools:mycmd']);
  assert.doesNotMatch(JSON.stringify(list), /secret/);
});

test('custom cache and inline plugin directories honor the selected source and manifest precedence', async (t) => {
  const config = await fixture(t);
  const custom = join(config, 'plugin-store');
  const inline = join(config, 'local-plugin');
  for (const [key, value] of Object.entries({ CLAUDE_CODE_PLUGIN_CACHE_DIR: custom, CLAUDE_CODE_PLUGIN_DIRS: inline })) {
    const original = process.env[key];
    t.after(() => { if (original == null) delete process.env[key]; else process.env[key] = original; });
    process.env[key] = value;
  }
  await write(join(config, 'settings.json'), { enabledPlugins: { 'team@dev': true } });
  await write(join(custom, 'installed_plugins.json'), { plugins: { 'team@dev': [{ scope: 'user', version: '2.0' }] } });
  await write(join(custom, 'cache', 'dev', 'team', '2.0', 'skills', 'remote', 'SKILL.md'), 'Review');
  await write(join(inline, '.claude-plugin', 'plugin.json'), { name: 'team' });
  await write(join(inline, 'commands', 'local.md'), 'Check');
  assert.deepEqual((await catalog(config)).skills.map((s) => s.name), ['team:local']);
  await write(join(config, 'settings.json'), { enabledPlugins: { 'team@dev': true, 'team@inline': false } });
  assert.deepEqual((await catalog(config)).skills.map((s) => s.name), ['team:remote']);
});

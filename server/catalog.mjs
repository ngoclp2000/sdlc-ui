import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { description, directory, isObject, readJson, skillNames, workspacePath } from './catalog-files.mjs';
import { pluginSkills } from './plugin-skills.mjs';

const toolNames = /^[A-Za-z][A-Za-z0-9_-]{0,99}$/;
const modes = new Set(['on', 'name-only', 'user-invocable-only', 'off']);
const builtIns = ['Agent', 'AskUserQuestion', 'Bash', 'Edit', 'Glob', 'Grep', 'Read', 'Skill', 'WebFetch', 'WebSearch', 'Write'];
export { workspacePath };

async function inventory(root, scope) {
  const skillsDir = path.join(root, 'skills');
  const commandsDir = path.join(root, 'commands');
  const [skills, commands] = await Promise.all([directory(skillsDir), directory(commandsDir)]);
  const files = [
    ...skills.filter((item) => (item.isDirectory() || item.isSymbolicLink()) && item.name !== 'synced').map(({ name }) => ({
      name, file: path.join(skillsDir, name, 'SKILL.md'), kind: 'skill',
    })),
    ...commands.filter((item) => (item.isFile() || item.isSymbolicLink()) && item.name.endsWith('.md')).map(({ name }) => ({
      name: path.basename(name, '.md'), file: path.join(commandsDir, name), kind: 'command',
    })),
  ];
  const rows = [];
  const plugins = [];
  for (const item of files) {
    if (item.kind === 'skill') {
      const folder = path.dirname(item.file);
      const manifest = path.join(folder, '.claude-plugin', 'plugin.json');
      if (await lstat(manifest).catch(() => null)) {
        plugins.push({ root: folder, scope, origin: 'skills-dir' });
        continue;
      }
    }
    if (!skillNames.test(item.name)) continue;
    const body = await readFile(item.file, 'utf8').catch((error) => {
      if (!['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code)) throw error;
    });
    if (body !== undefined) rows.push({ name: item.name, scope, kind: item.kind, description: description(body) });
  }
  return { rows, plugins };
}

export function observedTools(main = [], children = []) {
  const tools = new Map();
  const skills = new Map();
  const seen = new Set();
  for (const [index, records] of [main, ...children.map((item) => item.records)].entries()) {
    for (const record of records) {
      if (record.type !== 'assistant' || (!index && record.isSidechain)) continue;
      const parts = record.message?.content;
      if (!Array.isArray(parts)) continue;
      for (const part of parts) {
        if (part?.type !== 'tool_use' || !toolNames.test(part.name || '')) continue;
        if (part.id && seen.has(part.id)) continue;
        if (part.id) seen.add(part.id);
        tools.set(part.name, (tools.get(part.name) || 0) + 1);
        const skill = part.input?.skill;
        if (part.name === 'Skill' && typeof skill === 'string' && skillNames.test(skill)) {
          skills.set(skill, (skills.get(skill) || 0) + 1);
        }
      }
    }
  }
  return { tools, skills };
}

function exactRules(settings, action) {
  const rules = settings.permissions?.[action];
  return Array.isArray(rules) ? rules.filter((rule) => typeof rule === 'string' && toolNames.test(rule)) : [];
}

export async function catalog(configDir, context) {
  const warnings = [];
  async function optional(label, work, fallback) {
    try { return await work(); }
    catch {
      warnings.push('Không đọc được ' + label + '.');
      return fallback;
    }
  }
  const cwd = workspacePath(context?.cwd, configDir);
  const projectDir = cwd && path.join(cwd, '.claude');
  const settingsPath = path.join(configDir, 'settings.json');
  const empty = { rows: [], plugins: [] };
  const [personal, shared, local, mcp, ownSkills, projectSkills] = await Promise.all([
    optional('cấu hình cá nhân', async () => (await readJson(settingsPath)).value, null),
    optional('cấu hình project', async () => projectDir ? (await readJson(path.join(projectDir, 'settings.json'))).value : {}, {}),
    optional('cấu hình project cá nhân', async () => projectDir ? (await readJson(path.join(projectDir, 'settings.local.json'))).value : {}, {}),
    optional('danh sách MCP của project', async () => cwd ? (await readJson(path.join(cwd, '.mcp.json'))).value : {}, {}),
    optional('thư mục skill cá nhân', () => inventory(configDir, 'personal'), empty),
    optional('thư mục skill của project', () => projectDir ? inventory(projectDir, 'project') : empty, empty),
  ]);
  const counters = context ? observedTools(context.main, context.children) : { tools: new Map(), skills: new Map() };
  const own = personal || {};
  const ownModes = isObject(own.skillOverrides) ? own.skillOverrides : {};
  const toolRules = ['allow', 'ask', 'deny'].flatMap((action) =>
    [own, shared, local].flatMap((settings) => exactRules(settings, action)));
  const tools = [...new Set([...builtIns, ...counters.tools.keys(), ...toolRules])].sort().map((name) => ({
    name, uses: counters.tools.get(name) || 0,
    personalDeny: exactRules(own, 'deny').includes(name),
    projectDeny: [shared, local].some((settings) => exactRules(settings, 'deny').includes(name)),
  }));
  const installed = await pluginSkills({ configDir, cwd, settings: [own, shared, local],
    folders: [...ownSkills.plugins, ...projectSkills.plugins], warnings });
  const rows = new Map();
  for (const skill of [...ownSkills.rows, ...projectSkills.rows, ...installed]) {
    const previous = rows.get(skill.name);
    if (!previous || (skill.kind === 'skill' && previous.kind === 'command')) rows.set(skill.name, skill);
  }
  const overrideNames = [ownModes, shared.skillOverrides, local.skillOverrides]
    .filter(isObject).flatMap((value) => Object.keys(value).filter((name) => skillNames.test(name)));
  const names = [...new Set([...rows.keys(), ...counters.skills.keys(), ...overrideNames])];
  const skills = names.sort().map((name) => {
    const definition = rows.get(name);
    if (definition?.scope === 'plugin') {
      // Claude manages plugins via enabledPlugins, not per-skill overrides.
      return { ...definition, uses: counters.skills.get(name) || 0, mode: 'default', projectMode: null };
    }
    const projectMode = local.skillOverrides?.[name] ?? shared.skillOverrides?.[name];
    return {
      ...(definition || { name, scope: 'observed', kind: 'skill', description: '' }),
      uses: counters.skills.get(name) || 0,
      mode: modes.has(ownModes[name]) ? ownModes[name] : 'default',
      projectMode: modes.has(projectMode) ? projectMode : null,
    };
  });
  return {
    settingsPath, cwd, writableSettings: personal !== null, skills, tools,
    mcpServers: isObject(mcp.mcpServers) ? Object.keys(mcp.mcpServers).sort() : [],
    warnings: [...new Set(warnings)],
  };
}

function updateSetting(settings, change) {
  const { kind, name, value } = change || {};
  if (kind === 'skill' && typeof name === 'string' && name.length <= 120 && skillNames.test(name) &&
      !['__proto__', 'constructor', 'prototype'].includes(name) && (value === 'default' || modes.has(value))) {
    if (settings.skillOverrides !== undefined && !isObject(settings.skillOverrides)) throw new Error('Mục skillOverrides đang có định dạng không hợp lệ.');
    const overrides = { ...settings.skillOverrides };
    if (value === 'default') {
      if (!Object.hasOwn(overrides, name)) return false;
      delete overrides[name];
    } else {
      if (overrides[name] === value) return false;
      overrides[name] = value;
    }
    settings.skillOverrides = overrides;
    return true;
  }
  if (kind === 'tool' && typeof name === 'string' && toolNames.test(name) && typeof value === 'boolean') {
    const permissions = settings.permissions;
    if (permissions !== undefined && !isObject(permissions)) throw new Error('Mục permissions đang có định dạng không hợp lệ.');
    if (permissions?.deny !== undefined && !Array.isArray(permissions.deny)) throw new Error('Mục permissions.deny đang có định dạng không hợp lệ.');
    const deny = permissions?.deny || [];
    if (deny.includes(name) === value) return false;
    settings.permissions = { ...permissions, deny: value ? [...deny, name] : deny.filter((rule) => rule !== name) };
    return true;
  }
  throw new Error('Thay đổi Skills & Tools không hợp lệ.');
}

export async function editPersonalSettings(configDir, update) {
  const personal = path.join(configDir, 'settings.json');
  const entry = await lstat(personal).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  const target = entry?.isSymbolicLink() ? await realpath(personal) : personal;
  for (let attempt = 0; attempt < 3; attempt++) {
    const previous = await readJson(target).catch((error) => {
      if (error instanceof SyntaxError || error.message === 'Invalid settings object') {
        throw new Error('Cấu hình cá nhân đang có JSON không hợp lệ. Hãy sửa settings.json trước khi thay đổi.');
      }
      throw error;
    });
    if (!update(previous.value)) return;
    const temporary = path.join(path.dirname(target), '.orbit-settings-' + randomUUID() + '.tmp');
    try {
      const indent = previous.text?.match(/\r?\n([ \t]+)"/)?.[1] || '  ';
      const newline = previous.text?.includes('\r\n') ? '\r\n' : '\n';
      const text = JSON.stringify(previous.value, null, indent).replace(/\n/g, newline) + newline;
      await mkdir(path.dirname(target), { recursive: true });
      const current = await lstat(target).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (current && !current.isFile()) throw new Error('Orbit cần một tệp settings.json hợp lệ.');
      await writeFile(temporary, text, { flag: 'wx', mode: current ? current.mode & 0o777 : 0o600 });
      const check = await readFile(target, 'utf8').catch((error) => {
        if (error.code !== 'ENOENT') throw error;
        return null;
      });
      if (check !== previous.text) continue;
      await rename(temporary, target);
      return;
    } finally {
      await rm(temporary, { force: true }).catch(() => {});
    }
  }
  throw new Error('settings.json vừa được ứng dụng khác cập nhật. Tải lại rồi thử lại.');
}

export function writeCatalogSetting(configDir, change) {
  return editPersonalSettings(configDir, (settings) => updateSetting(settings, change));
}

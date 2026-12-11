import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { excerpt } from './transcript.mjs';

const toolNames = /^[A-Za-z][A-Za-z0-9_-]{0,99}$/;
const skillNames = /^[\w-]+(?:[.:][\w-]+)*$/;
const modes = new Set(['on', 'name-only', 'user-invocable-only', 'off']);
const builtIns = ['Agent', 'AskUserQuestion', 'Bash', 'Edit', 'Glob', 'Grep', 'Read', 'Skill', 'WebFetch', 'WebSearch', 'Write'];
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function workspacePath(cwd, configDir, paths = path) {
  if (typeof cwd !== 'string' || cwd.includes('\0')) return null;
  if (paths.sep === '\\' && /^\/(?!\/)/.test(cwd)) {
    const wsl = /^(\\\\(?:wsl\.localhost|wsl\$)\\[^\\]+)(?:\\|$)/i.exec(configDir);
    return wsl ? paths.join(wsl[1], ...path.posix.normalize(cwd).split('/').filter(Boolean)) : null;
  }
  return paths.isAbsolute(cwd) ? paths.normalize(cwd) : null;
}

async function readJson(file) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return { text: null, value: {} };
    throw error;
  }
  const value = JSON.parse(text.replace(/^\uFEFF/, ''));
  if (!isObject(value)) throw new Error('Invalid settings object');
  return { text, value };
}

async function directory(file) {
  try {
    return await readdir(file, { withFileTypes: true });
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return [];
    throw error;
  }
}

function description(markdown) {
  const front = /^\uFEFF?---\s*\r?\n([\s\S]*?)\r?\n---(?:\s|$)/.exec(markdown)?.[1];
  if (!front) return '';
  const field = /^description:[ \t]*(.*)$/m.exec(front);
  if (!field) return '';
  if (/^[|>][+-]?\s*$/.test(field[1])) {
    const lines = front.slice(field.index + field[0].length).split(/\r?\n/).slice(1);
    const end = lines.findIndex((line) => line && !/^\s/.test(line));
    return excerpt(lines.slice(0, end < 0 ? lines.length : end).join(' '), 170);
  }
  return excerpt(field[1].trim().replace(/^(['"])(.*)\1$/, '$2'), 170);
}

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
  for (const item of files) {
    if (!skillNames.test(item.name)) continue;
    const body = await readFile(item.file, 'utf8').catch((error) => {
      if (!['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code)) throw error;
    });
    if (body !== undefined) rows.push({ name: item.name, scope, kind: item.kind, description: description(body) });
  }
  return rows;
}

export function observedTools(main, children) {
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
  const [personal, shared, local, mcp, ownSkills, projectSkills] = await Promise.all([
    optional('cấu hình cá nhân', async () => (await readJson(settingsPath)).value, null),
    optional('cấu hình project', async () => projectDir ? (await readJson(path.join(projectDir, 'settings.json'))).value : {}, {}),
    optional('cấu hình project cá nhân', async () => projectDir ? (await readJson(path.join(projectDir, 'settings.local.json'))).value : {}, {}),
    optional('danh sách MCP của project', async () => cwd ? (await readJson(path.join(cwd, '.mcp.json'))).value : {}, {}),
    optional('thư mục skill cá nhân', () => inventory(configDir, 'personal'), []),
    optional('thư mục skill của project', () => projectDir ? inventory(projectDir, 'project') : [], []),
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
  const rows = new Map();
  for (const skill of [...ownSkills, ...projectSkills]) {
    const previous = rows.get(skill.name);
    if (!previous || (skill.kind === 'skill' && previous.kind === 'command')) rows.set(skill.name, skill);
  }
  const overrideNames = [ownModes, shared.skillOverrides, local.skillOverrides]
    .filter(isObject).flatMap((value) => Object.keys(value).filter((name) => skillNames.test(name)));
  const names = [...new Set([...rows.keys(), ...counters.skills.keys(), ...overrideNames])];
  const skills = names.sort().map((name) => {
    const projectMode = local.skillOverrides?.[name] ?? shared.skillOverrides?.[name];
    return {
      ...(rows.get(name) || { name, scope: 'observed', kind: 'skill', description: '' }),
      uses: counters.skills.get(name) || 0,
      mode: modes.has(ownModes[name]) ? ownModes[name] : 'default',
      projectMode: modes.has(projectMode) ? projectMode : null,
    };
  });
  return {
    settingsPath, cwd, writableSettings: personal !== null, skills, tools,
    mcpServers: isObject(mcp.mcpServers) ? Object.keys(mcp.mcpServers).sort() : [],
    warnings,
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

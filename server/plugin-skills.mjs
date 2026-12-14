import { open, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { description, directory, isObject, readJson, skillName, skillNames, workspacePath } from './catalog-files.mjs';
import { excerpt } from './transcript.mjs';

const paths = (value) => Array.isArray(value) ? value : [value];
const pluginName = /^[\w-]+(?:\.[\w-]+)*$/;
const component = (value) => typeof value === 'string' && value.length <= 160 && pluginName.test(value);
const envPath = (value, configDir) => workspacePath(value?.replace(/^~(?=[/\\])/, () => homedir()), configDir);

function inside(parent, child) {
  const relative = path.relative(parent, child);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

// SDLC stores a canonical checkout, whereas Claude can record an alias
// (e.g. /var on macOS or a Windows short path). Resolve each distinct root once.
// Old transcript directories may no longer exist, so retain a lexical fallback.
async function matchingProjects(registry, cwd, configDir) {
  const matches = new Map();
  const parents = new Set();
  if (!cwd) return { matches, parents };
  const projects = new Set();
  for (const entries of Object.values(registry)) {
    for (const entry of paths(entries)) {
      if (entry?.projectPath) projects.add(entry.projectPath);
    }
  }
  if (!projects.size) return { matches, parents };
  const canonical = await realpath(cwd).catch(() => null);
  for (const value of projects) {
    const root = workspacePath(value, configDir);
    if (!root) continue;
    const actual = canonical && await realpath(root).catch(() => null);
    const project = actual || root;
    const current = actual ? canonical : cwd;
    if (!inside(project, current)) continue;
    matches.set(value, project);
    if (path.relative(project, current)) parents.add(project);
  }
  return { matches, parents };
}

// Only consider the installed version for this checkout. The cache also holds
// old versions and uninstalled plugins, and is not an inventory.
function installations(registry, enabled, configDir, matches, pluginDir) {
  const found = [];
  for (const [id, records] of Object.entries(registry)) {
    const [name, market, ...extra] = id.split('@');
    if (!component(name) || !component(market) || extra.length || enabled[id] === false) continue;
    const candidates = [];
    for (const entry of paths(records)) {
      if (!isObject(entry)) continue;
      const scope = entry.scope ?? 'user'; // v1 stored one object per id
      const priority = ['user', 'project', 'local', 'managed'].indexOf(scope);
      if (priority < 0) continue;
      const project = matches.get(entry.projectPath);
      if (!project && (scope === 'project' || scope === 'local' || entry.projectPath)) continue;
      candidates.push({ entry, scope, priority, specificity: project?.length || 0 });
    }
    candidates.sort((a, b) => b.priority - a.priority || b.specificity - a.specificity ||
      (Date.parse(b.entry.lastUpdated) || 0) - (Date.parse(a.entry.lastUpdated) || 0));
    const selected = candidates[0];
    if (!selected || (enabled[id] ?? selected.entry.enabled) !== true) continue;
    const { entry, scope } = selected;
    const cached = component(entry.version) && path.join(pluginDir, 'cache', market, name, entry.version);
    const root = workspacePath(entry.installPath, configDir) || cached;
    if (root) found.push({ root, id, name, scope, version: entry.version });
  }
  return found;
}

// Validate both the path in the manifest and its symlink target before reading.
async function resolveEntry(root, relative) {
  if (typeof relative !== 'string' || !relative || relative.includes('\0') || path.isAbsolute(relative) ||
      (path.sep === '/' && relative.includes('\\'))) return null;
  const file = path.resolve(root, relative);
  if (!inside(root, file)) return null;
  try {
    const target = await realpath(file);
    if (!inside(root, target)) return null;
    const info = await stat(target);
    if (info.isFile() || info.isDirectory()) return { target, folder: info.isDirectory() };
  } catch (error) {
    if (!['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) throw error;
  }
  return null;
}

async function header(file) {
  const handle = await open(file, 'r');
  try {
    const buffer = Buffer.alloc(65536);
    const { bytesRead } = await handle.read(buffer);
    return buffer.toString('utf8', 0, bytesRead);
  } finally { await handle.close(); }
}

async function scan(root, manifest, namespace, source) {
  const rows = [];
  const prefix = namespace + ':';
  function add(kind, key, text, label) {
    const name = key.startsWith(prefix) ? key : prefix + key;
    if (name.length > 120 || !skillNames.test(name)) return;
    rows.push({ ...source, scope: 'plugin', name, kind,
      description: typeof label === 'string' ? excerpt(label, 170) : description(text) });
  }
  async function skill(folder) {
    const file = await resolveEntry(root, path.join(folder, 'SKILL.md'));
    if (!file || file.folder) return false;
    const text = await header(file.target);
    add('skill', skillName(text, path.basename(path.resolve(root, folder))), text);
    return true;
  }
  const defaults = await resolveEntry(root, 'skills');
  if (!defaults && manifest.skills == null) await skill('.');
  for (const group of new Set(['skills', ...paths(manifest.skills)])) {
    const dir = group === 'skills' ? defaults : await resolveEntry(root, group);
    if (!dir?.folder || await skill(group)) continue;
    for (const child of await directory(dir.target)) {
      if ((child.isDirectory() || child.isSymbolicLink()) && !child.name.startsWith('.')) {
        await skill(path.join(group, child.name));
      }
    }
  }

  async function commands(relative, suffix = '', depth = 0) {
    if (depth > 12) return;
    const entry = await resolveEntry(root, relative);
    if (!entry) return;
    if (!entry.folder) {
      if (relative.endsWith('.md')) add('command', suffix + path.basename(relative, '.md'), await header(entry.target));
      return;
    }
    for (const child of await directory(entry.target)) {
      if (child.isDirectory() && component(child.name)) {
        await commands(path.join(relative, child.name), suffix + child.name + ':', depth + 1);
      } else if (child.name.endsWith('.md') && !child.name.startsWith('.')) {
        await commands(path.join(relative, child.name), suffix, depth + 1);
      }
    }
  }
  if (isObject(manifest.commands)) {
    for (const [key, value] of Object.entries(manifest.commands)) {
      if (!isObject(value)) continue;
      if (typeof value.content === 'string') add('command', key, value.content, value.description);
      else if (typeof value.source === 'string' && value.source.endsWith('.md')) {
        const file = await resolveEntry(root, value.source);
        if (file && !file.folder) add('command', key, await header(file.target), value.description);
      }
    }
  } else {
    for (const relative of paths(manifest.commands ?? 'commands')) await commands(relative);
  }
  return rows;
}

export async function pluginSkills({ configDir, cwd, settings, folders, warnings }) {
  const pluginDir = envPath(process.env.CLAUDE_CODE_PLUGIN_CACHE_DIR, configDir) || path.join(configDir, 'plugins');
  let registry = {};
  try {
    const { value, text } = await readJson(path.join(pluginDir, 'installed_plugins.json'));
    if (text && !isObject(value.plugins)) throw new Error('Invalid plugin registry');
    registry = value.plugins || {};
  } catch {
    warnings.push('Không đọc được installed_plugins.json của Claude Code.');
  }
  const { matches, parents } = await matchingProjects(registry, cwd, configDir);
  const [personal, shared, local] = settings;
  const team = [], privateSettings = [];
  for (const root of [...parents].sort((a, b) => a.length - b.length)) {
    for (const [name, list] of [['settings.json', team], ['settings.local.json', privateSettings]]) {
      try { list.push((await readJson(path.join(root, '.claude', name))).value); }
      catch { warnings.push('Không đọc được cấu hình plugin ở thư mục cha.'); }
    }
  }
  const enabled = Object.create(null);
  for (const source of [personal, ...team, shared, ...privateSettings, local]) {
    if (!isObject(source.enabledPlugins)) continue;
    for (const [id, value] of Object.entries(source.enabledPlugins)) {
      if (typeof value === 'boolean') enabled[id] = value;
    }
  }
  const installed = installations(registry, enabled, configDir, matches, pluginDir);
  const missing = Object.keys(enabled).filter((id) => enabled[id] && /^[\w.-]+@[\w.-]+$/.test(id) &&
    !/@(skills-dir|inline|synced)$/.test(id) && !installed.some((entry) => entry.id === id));
  if (missing.length) warnings.push('Chưa tìm thấy bản cài plugin cho phạm vi này · ' + missing.join(', ') + '. Kiểm tra /plugin trong Claude Code.');
  const inline = (process.env.CLAUDE_CODE_PLUGIN_DIRS || '').split(path.delimiter)
    .map((value) => envPath(value, configDir)).filter(Boolean)
    .map((root) => ({ root, origin: 'inline', scope: 'inline' }));
  const rows = [];
  const seen = new Set();
  for (const entry of [...inline, ...installed, ...folders]) {
    try {
      const root = await realpath(entry.root);
      const file = await resolveEntry(root, '.claude-plugin/plugin.json');
      if (!file && entry.origin === 'skills-dir') continue;
      const manifest = file ? (await readJson(file.target)).value : {};
      const name = manifest.name ?? entry.name ?? path.basename(root);
      if (!component(name) || seen.has(name)) continue;
      const id = entry.id || name + '@' + entry.origin;
      if (!entry.id && !(enabled[id] ?? manifest.defaultEnabled ?? true)) continue;
      const version = entry.version ?? manifest.version;
      const source = { plugin: id, pluginScope: entry.scope, version: component(version) ? version : '' };
      rows.push(...await scan(root, manifest, name, source));
      seen.add(name);
    } catch {
      warnings.push('Không đọc được plugin ' + (entry.id || path.basename(entry.root)) + '. Kiểm tra cài đặt bằng /plugin.');
    }
  }
  return rows;
}

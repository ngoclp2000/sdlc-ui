import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { excerpt } from './transcript.mjs';

export const skillNames = /^[\w-]+(?:[.:][\w-]+)*$/;
export const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function workspacePath(cwd, configDir, paths = path) {
  if (typeof cwd !== 'string' || cwd.includes('\0')) return null;
  if (paths.sep === '\\' && /^\/(?!\/)/.test(cwd)) {
    const wsl = /^(\\\\(?:wsl\.localhost|wsl\$)\\[^\\]+)(?:\\|$)/i.exec(configDir);
    return wsl ? paths.join(wsl[1], ...path.posix.normalize(cwd).split('/').filter(Boolean)) : null;
  }
  return paths.isAbsolute(cwd) ? paths.normalize(cwd) : null;
}

export async function readJson(file) {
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

export async function directory(file) {
  try {
    return await readdir(file, { withFileTypes: true });
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return [];
    throw error;
  }
}

function frontmatter(markdown) {
  return /^\uFEFF?---\s*\r?\n([\s\S]*?)\r?\n---(?:\s|$)/.exec(markdown)?.[1];
}

export function skillName(markdown, fallback) {
  const match = /^name:[ \t]*['"]?([\w.:-]+)['"]?[ \t]*(?:#.*)?$/m.exec(frontmatter(markdown) || '');
  return match?.[1] || fallback;
}

export function description(markdown) {
  const front = frontmatter(markdown);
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

import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { editPersonalSettings } from './catalog.mjs';

export const hookPath = '/orbit/claude-interaction/v1';
export const hookPort = 48762;
export const waitSeconds = 270;
const events = {
  PermissionRequest: ['', waitSeconds + 15],
  PreToolUse: ['AskUserQuestion', waitSeconds + 15],
  Elicitation: ['', waitSeconds + 15],
  Notification: ['permission_prompt|elicitation_dialog|elicitation_url_dialog', 4],
  ElicitationResult: ['', 4],
  PostToolUse: ['', 4],
  PostToolUseFailure: ['', 4],
  UserPromptSubmit: ['', 2],
  Stop: ['', 4],
  SessionEnd: ['', 1],
};

function owned(hook) {
  if (hook?.type !== 'http' || hook?.headers?.['X-Orbit-Bridge'] !== '1') return false;
  try {
    const url = new URL(hook.url);
    return url.protocol === 'http:' && url.hostname === '127.0.0.1' && url.pathname === hookPath;
  } catch { return false; }
}

function configured(settings, authorization) {
  return settings?.hooks?.PermissionRequest?.some?.((group) =>
    group?.hooks?.some?.((hook) => owned(hook) && hook.headers.Authorization === authorization)) === true;
}

export async function hasClaudeHooks(configDir, authorization) {
  const data = await readFile(join(configDir, 'settings.json'), 'utf8').catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return '{}';
  });
  return configured(JSON.parse(data.replace(/^\uFEFF/, '')), authorization);
}

export function configureClaudeHooks(configDir, { enabled, authorization, port }) {
  return editPersonalSettings(configDir, (settings) => {
    if (settings.hooks !== undefined && (!settings.hooks || typeof settings.hooks !== 'object' || Array.isArray(settings.hooks))) {
      throw new Error('Mục hooks trong settings.json không hợp lệ.');
    }
    const hooks = { ...settings.hooks };
    const previous = JSON.stringify(hooks);
    for (const [event, [matcher, timeout]] of Object.entries(events)) {
      const groups = hooks[event] ?? [];
      if (!Array.isArray(groups)) throw new Error('Hook ' + event + ' trong settings.json không hợp lệ.');
      const remaining = groups.flatMap((group) => {
        if (!Array.isArray(group?.hooks)) return [group];
        const next = group.hooks.filter((hook) => !owned(hook));
        return next.length === group.hooks.length ? [group] : next.length ? [{ ...group, hooks: next }] : [];
      });
      if (enabled) remaining.push({ ...(matcher && { matcher }), hooks: [{
        type: 'http', url: 'http://127.0.0.1:' + port + hookPath, timeout,
        headers: { Authorization: authorization, 'X-Orbit-Bridge': '1' },
      }] });
      if (remaining.length) hooks[event] = remaining;
      else delete hooks[event];
    }
    if (JSON.stringify(hooks) === previous) return false;
    if (Object.keys(hooks).length) settings.hooks = hooks;
    else delete settings.hooks;
    return true;
  });
}

import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { usageAlertSettings } from '../server/usage-alerts.mjs';

const pollInterval = 5_000;
const scanOverlap = 60_000;

export function createUsageMonitor({ scan, deliver, clock = Date.now, onError }) {
  let settings;
  let version = 0;
  let startedAt = clock();
  let checkedAt = startedAt;
  let inFlight;
  const delivered = new Map();

  function reset() {
    version++;
    startedAt = checkedAt = clock();
    delivered.clear();
  }

  function useSettings(next) {
    if (settings && JSON.stringify(settings) === JSON.stringify(next)) return false;
    if (settings) reset();
    settings = next;
    return true;
  }

  function poll() {
    if (!settings || inFlight) return inFlight;
    const revision = version;
    const through = clock();
    const since = Math.max(startedAt, checkedAt - scanOverlap);
    inFlight = Promise.resolve().then(() => scan({ settings, since, through })).then(async (crossings) => {
      if (version !== revision) return;
      for (const [key, time] of delivered) if (time <= since) delivered.delete(key);
      for (const crossing of crossings) {
        if (version !== revision) return;
        const pending = crossing.warnings.map((warning) => ({
          warning,
          key: JSON.stringify([crossing.sessionId, crossing.agentId, warning.kind, crossing.eventId, crossing.time]),
        })).filter(({ key }) => !delivered.has(key));
        if (!pending.length) continue;
        await deliver({ ...crossing, warnings: pending.map(({ warning }) => warning) });
        if (version !== revision) return;
        for (const { key } of pending) delivered.set(key, crossing.time);
      }
      checkedAt = through;
    }).catch(onError).finally(() => { inFlight = null; });
    return inFlight;
  }

  return { useSettings, poll, reset };
}

export async function startUsageNotifications({ profile, sources, deliver, saveHistory }) {
  const file = join(profile, 'usage-notifications.json');
  const temporary = file + '.tmp';
  const onError = (error) => console.error('Orbit notifications:', error.code || error.message);
  const monitor = createUsageMonitor({
    scan: async (options) => {
      const folder = sources.current.configDir;
      const alerts = await sources.usageCrossings({ ...options, includeErrors: true });
      return sources.current.configDir === folder ? alerts.map((alert) => ({ ...alert, folder })) : [];
    }, deliver, onError,
  });
  let savedSettings;
  let currentSettings;
  try {
    currentSettings = usageAlertSettings(JSON.parse(await readFile(file, 'utf8')));
    savedSettings = JSON.stringify(currentSettings);
  } catch (error) {
    if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) onError(error);
    currentSettings = usageAlertSettings();
  }
  monitor.useSettings(currentSettings);
  function restoreHistory() {
    const folder = sources.current.configDir;
    const through = Date.now();
    void sources.usageCrossings({ settings: currentSettings, since: through - 86_400_000, through, includeErrors: true })
      .then((alerts) => saveHistory(folder, alerts)).catch(onError);
  }
  let writes = Promise.resolve();
  const timer = setInterval(() => { void monitor.poll(); }, pollInterval);
  timer.unref();
  restoreHistory();
  void monitor.poll();
  return {
    async configure(value) {
      const settings = usageAlertSettings(value);
      currentSettings = settings;
      const serialized = JSON.stringify(settings);
      if (!monitor.useSettings(settings) && savedSettings === serialized) return;
      writes = writes.then(async () => {
        await mkdir(profile, { recursive: true });
        await writeFile(temporary, serialized, { mode: 0o600 });
        await rename(temporary, file);
        savedSettings = serialized;
      }).catch(async (error) => {
        onError(error);
        await rm(temporary, { force: true }).catch(() => {});
      });
      await writes;
      void monitor.poll();
    },
    reset() {
      monitor.reset();
      restoreHistory();
    },
    stop() {
      clearInterval(timer);
      monitor.reset();
    },
  };
}

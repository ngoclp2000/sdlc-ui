import { releaseRuns } from './release-model.mjs';
import { readFileSync } from 'node:fs';
import { mkdir, open } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const schemaVersion = 2;
const tables = [
  { key: 'workspaces', name: 'workspaces' },
  { key: 'presets', name: 'factory_presets', newestFirst: true },
  { key: 'flows', name: 'flows' },
  { key: 'jobs', name: 'schedules', newestFirst: true },
  { key: 'automations', name: 'automation_rules', newestFirst: true },
  { key: 'automationEvents', name: 'automation_events', newestFirst: true },
  { key: 'runs', name: 'runs', newestFirst: true },
  { key: 'stepHistory', name: 'step_history', newestFirst: true },
];

function emptyState() {
  return { active: '', workspaces: {}, presets: [], flows: [], jobs: [], runs: [], automations: [], automationEvents: [], stepHistory: [] };
}

function legacyState(file) {
  try {
    const contents = JSON.parse(readFileSync(file, 'utf8'));
    if (!contents || typeof contents !== 'object' || Array.isArray(contents)) throw new TypeError();
    // Legacy JSON predates automation and must never enable unattended runs.
    const state = { ...emptyState(), ...contents, automations: [], automationEvents: [] };
    if (typeof state.active !== 'string' || !state.workspaces || typeof state.workspaces !== 'object' ||
        Array.isArray(state.workspaces) || tables.slice(1).some(({ key }) => !Array.isArray(state[key]))) throw new TypeError();
    return state;
  } catch (error) {
    if (error.code === 'ENOENT') return emptyState();
    throw new Error('Không đọc được dữ liệu SDLC cũ trong sdlc.json để chuyển sang SQLite.', { cause: error });
  }
}

function entries(state, key) {
  return key === 'workspaces' ? Object.entries(state.workspaces) : state[key].map((entry) => [entry.id, entry]);
}

function transaction(db, action) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = action();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* SQLite can already have rolled back a disk error. */ }
    throw error;
  }
}

export async function openSdlcDatabase(profile, { exclusive = false } = {}) {
  const file = path.join(profile, 'sdlc.sqlite');
  await mkdir(profile, { recursive: true });
  await (await open(file, 'a', 0o600)).close();
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    // The scheduler owns an in-memory queue. Another web server must not replay it.
    if (exclusive) {
      try { db.exec('PRAGMA locking_mode = EXCLUSIVE; BEGIN EXCLUSIVE; COMMIT'); }
      catch (error) {
        if (error.errcode !== 5) throw error;
        throw new Error('Hồ sơ SDLC đang được máy chủ Orbit khác sử dụng. Chỉ mở một máy chủ web cục bộ.');
      }
    }
    const version = () => db.prepare('PRAGMA user_version').get().user_version;
    if (version() === 0) transaction(db, () => {
      if (version() !== 0) return;
      const legacy = legacyState(path.join(profile, 'sdlc.json'));
      db.exec('CREATE TABLE settings (id INTEGER PRIMARY KEY CHECK (id = 1), active TEXT NOT NULL) STRICT');
      db.prepare('INSERT INTO settings VALUES (1, ?)').run(legacy.active);
      for (const { key, name, newestFirst } of tables) {
        db.exec(`CREATE TABLE ${name} (
          sequence INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, payload TEXT NOT NULL CHECK (json_valid(payload))
        ) STRICT`);
        const insert = db.prepare(`INSERT INTO ${name} (id, payload) VALUES (?, ?)`);
        const rows = entries(legacy, key);
        // Later inserts in these tables appear first, so import the legacy arrays from oldest to newest.
        if (newestFirst) rows.reverse();
        for (const [id, entry] of rows) insert.run(id, JSON.stringify(entry));
      }
      db.exec(`PRAGMA user_version = ${schemaVersion}`);
    });
    if (version() === 1) transaction(db, () => {
      if (version() !== 1) return;
      db.exec(`CREATE TABLE factory_presets (
        sequence INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, payload TEXT NOT NULL CHECK (json_valid(payload))
      ) STRICT`);
      db.exec(`PRAGMA user_version = ${schemaVersion}`);
    });
    if (version() !== schemaVersion) throw new Error('Phiên bản cơ sở dữ liệu SDLC cần bản Orbit tương thích.');

    for (const name of ['automation_rules', 'automation_events']) {
      db.exec(`CREATE TABLE IF NOT EXISTS ${name} (
        sequence INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, payload TEXT NOT NULL CHECK (json_valid(payload))
      ) STRICT`);
    }
    // Keep only the final status and report pointer after the full run ages
    // out. This additive cache also works with existing v2 databases.
    db.exec(`CREATE TABLE IF NOT EXISTS release_archive (
      workspace TEXT NOT NULL, item TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)),
      PRIMARY KEY(workspace, item)
    ) STRICT`);
    const archive = db.prepare('INSERT OR REPLACE INTO release_archive VALUES (?, ?, ?)');
    const archived = db.prepare('SELECT payload FROM release_archive WHERE workspace = ? AND item = ?');
    db.exec(`CREATE TABLE IF NOT EXISTS project_memory (
      workspace TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)),
      PRIMARY KEY(workspace, id)
    ) STRICT`);
    const readNotes = db.prepare('SELECT payload FROM project_memory WHERE workspace = ?');
    const writeNote = db.prepare('INSERT OR REPLACE INTO project_memory VALUES (?, ?, ?)');
    const memories = (workspace) => readNotes.all(workspace).map((row) => JSON.parse(row.payload));
    const state = emptyState();
    state.active = db.prepare('SELECT active FROM settings WHERE id = 1').get().active;
    const writeActive = db.prepare('UPDATE settings SET active = ? WHERE id = 1');
    const writes = tables.map(({ key, name, newestFirst }) => {
      const rows = db.prepare(`SELECT id, payload FROM ${name} ORDER BY sequence ${newestFirst ? 'DESC' : 'ASC'}`).all();
      const records = rows.map(({ id, payload }) => [id, JSON.parse(payload)]);
      state[key] = key === 'workspaces' ? Object.fromEntries(records) : records.map(([, record]) => record);
      return {
        key, newestFirst,
        save: db.prepare(`INSERT INTO ${name} (id, payload) VALUES (?, ?)
          ON CONFLICT(id) DO UPDATE SET payload = excluded.payload`),
        remove: db.prepare(`DELETE FROM ${name} WHERE id = ?`),
      };
    });

    return {
      state,
      memories,
      updateMemory(workspace, change) {
        return transaction(db, () => {
          const note = change(memories(workspace));
          writeNote.run(workspace, note.id, JSON.stringify(note));
          return note.id;
        });
      },
      archivedRun(workspace, item) {
        const row = archived.get(workspace, item);
        return row && JSON.parse(row.payload);
      },
      write(previous, next) {
        transaction(db, () => {
          if (previous.active !== next.active) writeActive.run(next.active);
          for (const { key, newestFirst, save, remove } of writes) {
            const old = new Map(entries(previous, key));
            const rows = entries(next, key);
            if (newestFirst) rows.reverse();
            for (const [id, entry] of rows) {
              const payload = JSON.stringify(entry);
              if (payload !== JSON.stringify(old.get(id))) save.run(id, payload);
              old.delete(id);
            }
            if (key === 'runs' && old.size) {
              const affected = new Set([...old.values()].map((run) => run.workspace));
              for (const workspace of affected) {
                for (const head of releaseRuns(previous.runs, workspace)) {
                  if (old.has(head.id)) archive.run(workspace, head.item, JSON.stringify(head));
                }
              }
            }
            for (const id of old.keys()) remove.run(id);
          }
        });
      },
      close() { db.close(); },
    };
  } catch (error) {
    db.close();
    throw error;
  }
}

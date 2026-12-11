import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { catalog } from './catalog.mjs';
import { checkedPath, createRunFolder, getWorkItem, listArtifacts, normalizeWorkspace, readArtifact, scanWorkItems } from './sdlc-workspace.mjs';
import { checkoutOverview, expand, nextDaily, normalizeFlow, normalizeSchedule } from './sdlc-model.mjs';
import { runClaude } from './sdlc-runner.mjs';

const empty = () => ({ active: '', workspaces: {}, flows: [], jobs: [], runs: [] });
const workspaceId = (item) => createHash('sha256').update(JSON.stringify([item.root, item.specs, item.testData])).digest('hex').slice(0, 16);

export async function createSdlcService(profile, { config = () => '', runner = runClaude, clock = Date.now } = {}) {
  const file = path.join(profile, 'sdlc.json');
  let data = empty();
  try {
    data = { ...data, ...JSON.parse(await readFile(file, 'utf8')) };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  let queue = Promise.resolve();
  let inFlight;
  let ticking = false;
  let closing = false;
  let currentRun;
  let controller;

  function store(change) {
    const work = queue.then(async () => {
      const next = structuredClone(data);
      const result = change(next);
      if (result === undefined) return;
      await mkdir(profile, { recursive: true });
      const temporary = file + '.tmp';
      try {
        await writeFile(temporary, JSON.stringify(next), { mode: 0o600 });
        await rename(temporary, file);
        data = next;
      } finally { await rm(temporary, { force: true }).catch(() => {}); }
      return result;
    });
    queue = work.catch(() => {});
    return work;
  }

  const workspace = (id = data.active) => {
    const value = data.workspaces[id];
    if (!value || typeof value.root !== 'string') throw new Error('Chọn thư mục checkout trước.');
    return value;
  };
  const state = (item) => ({
    active: data.active, workspaces: Object.entries(data.workspaces).map(([id, entry]) => ({ id, ...entry })),
    flows: data.flows.filter((entry) => entry.workspace === data.active),
    jobs: data.jobs.filter((entry) => entry.workspace === data.active),
    runs: data.runs.filter((entry) => entry.workspace === data.active && (!item || entry.item === item)),
    otherSchedules: data.jobs.filter((entry) => entry.workspace !== data.active && entry.enabled).length,
    overview: checkoutOverview(data.runs, data.jobs),
  });

  function newRun(next, task, source) {
    const id = randomUUID();
    next.runs.unshift({ id, workspace: task.workspace, item: task.item, flow: task.flow, configDir: task.configDir,
      source, status: 'queued', createdAt: clock(), steps: [] });
    const done = next.runs.filter((run) => !['running', 'queued'].includes(run.status));
    if (done.length > 40) next.runs = next.runs.filter((run) => !done.slice(40).includes(run));
    return id;
  }

  async function patchRun(id, change) {
    return store((next) => {
      const run = next.runs.find((entry) => entry.id === id);
      if (!run) return;
      change(run);
      return true;
    });
  }

  async function execute(run, signal) {
    let previousResult = '';
    let nextAction = '';
    let sessionId = '';
    let failed = false;
    const active = workspace(run.workspace);
    const item = await getWorkItem(active, run.item);
    const runPath = await createRunFolder(active, item, run.id);
    await patchRun(run.id, (current) => { current.reportPath = runPath; });
    const values = {
      module: item.module, release: item.release, workItem: item.id,
      specPath: item.relative + '/spec.md', testcasePath: item.relative + '/testcase.md',
      testDataPath: item.dataPath, reportDir: runPath,
    };

    for (const [index, step] of run.flow.steps.entries()) {
      signal.throwIfAborted();
      const resume = step.history === 'keep' && Boolean(sessionId);
      if (!resume) sessionId = randomUUID();
      const context = { ...values, step: step.name, previousResult, nextAction };
      const prompt = expand(step.prompt, context) + '\n\n' +
        'Work item #' + item.id + ' (' + [item.module, item.release].filter(Boolean).join(' / ') + ').\n' +
        'Spec: ' + values.specPath + '\nTestcase: ' + values.testcasePath + '\nTest data: ' + values.testDataPath +
        '\nThư mục báo cáo của lần chạy: ' + runPath + (nextAction ? '\nViệc cần làm tiếp: ' + nextAction : '');
      await patchRun(run.id, (current) => {
        current.steps[index] = { name: step.name, skill: step.skill, history: resume ? 'keep' : 'new', sessionId, status: 'running', start: clock() };
      });
      let result = '';
      let status = 'passed';
      let reportFile = '';
      const action = () => status === 'failed' ? step.onFailure : step.onSuccess;
      try {
        const response = await runner({ workspace: active, configDir: run.configDir, prompt, skill: step.skill, sessionId, resume, signal });
        result = response.text;
        sessionId = response.sessionId;
      } catch (error) {
        signal.throwIfAborted();
        result = error.message;
        status = 'failed';
      }
      signal.throwIfAborted();
      const after = () => ({ ...context, status, result, nextAction: expand(step.handoff, { ...context, status, result }) });
      if (step.output) {
        try {
          const relative = runPath + '/' + step.output;
          const output = await checkedPath(active.root, relative, true);
          const body = expand(step.template || '{{result}}', after());
          if (step.output.toLowerCase().endsWith('.json')) JSON.parse(body);
          await writeFile(output, body + (body.endsWith('\n') ? '' : '\n'), { flag: 'wx', mode: 0o600 });
          reportFile = relative;
        } catch (error) {
          status = 'failed';
          result += '\nKhông ghi được báo cáo ' + step.output + '. ' + error.message;
        }
      }
      nextAction = after().nextAction;
      previousResult = result.slice(0, 12_000);
      await patchRun(run.id, (current) => Object.assign(current.steps[index], { status, sessionId,
        result: result.slice(0, 12_000), reportFile, nextAction: nextAction.slice(0, 8_000), end: clock() }));
      failed ||= status === 'failed';
      if (action() === 'stop') break;
    }

    const final = data.runs.find((entry) => entry.id === run.id);
    const lines = final.steps.map((step, index) => [
      '## ' + (index + 1) + '. ' + step.name, 'Trạng thái ' + (step.status === 'passed' ? 'Hoàn tất' : 'Có lỗi'),
      'Session `' + step.sessionId + '`', step.reportFile && 'Tệp `' + path.basename(step.reportFile) + '`',
      step.nextAction && 'Việc tiếp theo\n\n' + step.nextAction, step.result,
    ].filter(Boolean).join('\n\n')).join('\n\n');
    const summary = await checkedPath(active.root, runPath + '/orbit-run.md', true);
    await writeFile(summary, '# ' + run.flow.name + ' · #' + item.id + '\n\n' + lines + '\n', { flag: 'wx', mode: 0o600 });
    return failed ? 'failed' : 'passed';
  }

  function pump() {
    if (closing || inFlight) return;
    const candidate = data.runs.findLast((run) => run.status === 'queued');
    if (!candidate) return;
    currentRun = candidate.id;
    controller = new AbortController();
    const signal = controller.signal;
    inFlight = (async () => {
      let status = 'failed';
      let error = '';
      try {
        await patchRun(candidate.id, (run) => { run.status = 'running'; run.start = clock(); });
        signal.throwIfAborted();
        status = await execute(candidate, signal);
      } catch (problem) {
        status = signal.aborted ? 'stopped' : 'failed';
        error = signal.aborted ? '' : problem.message.slice(0, 12_000);
      } finally {
        await patchRun(candidate.id, (run) => {
          run.status = status;
          run.end = clock();
          if (error) run.error = error;
          for (const step of run.steps) if (step.status === 'running') step.status = status;
        });
      }
    })().catch((error) => console.error('Orbit SDLC:', error.message)).finally(() => {
      inFlight = undefined; controller = undefined; currentRun = undefined;
      pump();
    });
  }

  async function tick() {
    if (closing || ticking) return;
    ticking = true;
    try {
      const now = clock();
      if (data.jobs.some((job) => job.enabled && job.nextAt <= now)) await store((next) => {
        let count = 0;
        for (const job of next.jobs) {
          if (!job.enabled || job.nextAt > now) continue;
          const pending = next.runs.some((run) => run.source === job.id && ['queued', 'running'].includes(run.status));
          if (!pending) job.lastRun = newRun(next, job, job.id);
          if (job.frequency === 'daily') job.nextAt = nextDaily(job, now);
          else { job.enabled = false; job.nextAt = null; }
          count++;
        }
        return count || undefined;
      });
      pump();
    } finally { ticking = false; }
  }

  await store((next) => {
    const unfinished = next.runs.filter((run) => run.status === 'running');
    if (!unfinished.length) return;
    for (const run of unfinished) {
      run.status = 'interrupted';
      run.end = clock();
      for (const step of run.steps) if (step.status === 'running') step.status = 'interrupted';
    }
    return true;
  });
  function refresh() { void tick().catch((error) => console.error('Orbit SDLC schedule:', error.message)); }
  const timer = setInterval(refresh, 5000);
  timer.unref();
  refresh();

  async function task(payload) {
    const id = data.active;
    const found = data.flows.find((flow) => flow.id === payload?.flowId && flow.workspace === id);
    if (!found) throw new Error('Lưu luồng trước khi chạy.');
    await getWorkItem(workspace(id), payload.item);
    return { workspace: id, item: payload.item, flow: structuredClone(found), configDir: config() };
  }

  return {
    state,
    async configure(root, options) {
      const entry = await normalizeWorkspace(root, options);
      const id = workspaceId(entry);
      await store((next) => { next.active = id; next.workspaces[id] = entry; return true; });
      return state();
    },
    async select(id) {
      workspace(id);
      await store((next) => { next.active = id; return true; });
      return state();
    },
    async items() { return scanWorkItems(workspace()); },
    async artifacts(key) { return listArtifacts(workspace(), key); },
    async read(key, file) { return readArtifact(workspace(), key, file); },
    async folder(key, relative) {
      const selected = workspace();
      const item = await getWorkItem(selected, key);
      if (!relative) return item.folder;
      const listing = await listArtifacts(selected, key);
      if (![...listing.documents, ...listing.reports].some((entry) => entry.path === relative)) throw new Error('Đường dẫn tài liệu hoặc báo cáo không hợp lệ.');
      return checkedPath(selected.root, relative);
    },
    async skills() {
      const list = await catalog(config(), { cwd: workspace().root, main: [], children: [] });
      return list.skills.map(({ name }) => name);
    },
    async save(flow) {
      const id = data.active;
      workspace(id);
      const row = { ...normalizeFlow(flow), workspace: id };
      const files = row.steps.map((step) => step.output.toLowerCase()).filter(Boolean);
      if (new Set(files).size !== files.length || files.includes('orbit-run.md')) throw new Error('Tên đầu ra mỗi bước cần khác nhau. orbit-run.md dành cho nhật ký chung.');
      const saved = await store((next) => {
        const old = next.flows.find((item) => item.id === flow.id && item.workspace === id);
        const entry = { ...row, id: old?.id || randomUUID() };
        if (old) Object.assign(old, entry);
        else next.flows.push(entry);
        return entry;
      });
      return saved;
    },
    async run(payload) {
      const saved = await task(payload);
      const id = await store((next) => newRun(next, saved, 'manual'));
      pump();
      return { id };
    },
    async schedule(payload) {
      const saved = await task(payload);
      const schedule = normalizeSchedule(payload.schedule, clock());
      const id = randomUUID();
      await store((next) => { next.jobs.unshift({ ...saved, ...schedule, id, enabled: true }); return true; });
      return { id };
    },
    async removeSchedule(id) {
      await store((next) => { next.jobs = next.jobs.filter((job) => job.id !== id || job.workspace !== next.active); return true; });
      return state();
    },
    async stop(id) {
      if (currentRun === id) controller?.abort();
      else await patchRun(id, (run) => { if (run.status === 'queued') { run.status = 'stopped'; run.end = clock(); } });
      return state();
    },
    tick,
    async close() {
      closing = true;
      clearInterval(timer);
      controller?.abort();
      await inFlight;
      await queue;
    },
  };
}

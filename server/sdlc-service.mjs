import { automationSummary, finishTriggers, syncEvents } from './automation-model.mjs';
import { createAutomation } from './sdlc-automation.mjs';
import { checkEvidence } from './automation-scan.mjs';
import { changeMemory, memoryBlock, resolveMemory } from './project-memory.mjs';
import { batchLimit, releaseRuns } from './release-model.mjs';
import { mapLimited, releaseEvidence } from './sdlc-release.mjs';
import { needsFix } from './auto-fix.mjs';
import { runFix } from './sdlc-auto-fix.mjs';
import { countTokens, decideGate, evaluateGate, gateSummary } from './quality-gate.mjs';
import { editPreset, visiblePresets } from './factory-presets.mjs';
import { routeAfter } from './factory-routes.mjs';
import { constants } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { copyFile, open, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { catalog } from './catalog.mjs';
import { checkedPath, createRunFolder, getWorkItem, listArtifacts, normalizeWorkspace, readArtifact, scanWorkItems } from './sdlc-workspace.mjs';
import { checkoutOverview, expand, nextDaily, normalizeFlow, normalizeSchedule, promoteRetryInput, retryOverride, stepForRun } from './sdlc-model.mjs';
import { recordEditorChanges, recordStepInput, restoreStepInput, stepInputHistory } from './sdlc-history.mjs';
import { blockReason, conflictFor, occupancy, preflightReport } from './preflight.mjs';
import { inspectTask } from './sdlc-preflight.mjs';
import { probeClaude, runClaude } from './sdlc-runner.mjs';
import { openSdlcDatabase } from './sdlc-database.mjs';
import { readGateMetrics, testReport, testSummary, testTraceFile, testTraces } from './sdlc-playwright.mjs';

const workspaceId = (item) => createHash('sha256').update(JSON.stringify([item.root, item.specs, item.testData])).digest('hex').slice(0, 16);

async function agentNames(root) {
  if (!root) return [];
  const dir = path.join(root, 'agents');
  const files = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const names = [];
  for (const file of files) {
    if (!file.isFile() || !file.name.endsWith('.md')) continue;
    const handle = await open(path.join(dir, file.name), 'r').catch(() => null);
    if (!handle) continue;
    try {
      const { buffer, bytesRead } = await handle.read(Buffer.alloc(4096));
      const head = /^\uFEFF?---\s*\r?\n([\s\S]*?)\r?\n---/.exec(buffer.toString('utf8', 0, bytesRead))?.[1];
      const name = head?.match(/^name:[ \t]*['"]?([\w.:-]+)['"]?\s*$/m)?.[1] || file.name.slice(0, -3);
      if (/^[\w][\w.:-]{0,99}$/.test(name)) names.push(name);
    } finally { await handle.close(); }
  }
  return names;
}

export async function createSdlcService(profile, { exclusive = false, config = () => '', runner = runClaude, probe = runner === runClaude ? probeClaude : null, clock = Date.now, notifyGate = () => {}, notifyBlocked = () => {}, notifyAutomation = () => {} } = {}) {
  const database = await openSdlcDatabase(profile, { exclusive });
  let data = database.state;
  let memoryVersion = 0;
  let automationVersion = 0;
  const enqueue = (next, task) => newRun(next, task, 'automation');
  const automation = createAutomation({ read: () => data, store, enqueue, inspect, clock, config, pump,
    onScan: () => { automationVersion++; } });
  let queue = Promise.resolve();
  let inFlight;
  let ticking = false;
  let closing = false;
  let closed;
  let currentRun;
  let controller;

  function store(change) {
    const work = queue.then(() => {
      const next = structuredClone(data);
      const result = change(next);
      if (result === undefined) return;
      syncEvents(next);
      const pending = new Set(data.automationEvents.map((e) => e.id));
      const incoming = next.automationEvents.filter((e) => e.status === 'pending' && !pending.has(e.id));
      const changed = next.automations.length || data.automations.length || next.automationEvents.length;
      database.write(data, next);
      data = next;
      if (changed) automationVersion++;
      if (incoming.length) {
        try { notifyAutomation(incoming); } catch (error) { console.error('Orbit Automation:', error.message); }
      }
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
  async function skillNames(entry, configDir) {
    const list = await catalog(configDir, { cwd: entry.root, main: [], children: [] });
    return list.skills.filter((skill) => skill.scope !== 'observed' && (skill.projectMode || skill.mode) !== 'off')
      .map(({ name }) => name);
  }
  const state = (item) => ({
    memoryVersion, automationVersion, automationSummary: automationSummary(data),
    releaseRuns: releaseRuns(data.runs, data.active),
    presets: visiblePresets(data),
    active: data.active, workspaces: Object.entries(data.workspaces).map(([id, entry]) => ({ id, ...entry })),
    flows: data.flows.filter((entry) => entry.workspace === data.active),
    jobs: data.jobs.filter((entry) => entry.workspace === data.active),
    runs: data.runs.filter((entry) => entry.workspace === data.active && (!item || entry.item === item)),
    otherSchedules: data.jobs.filter((entry) => entry.workspace !== data.active && entry.enabled).length,
    overview: checkoutOverview(data.runs, data.jobs),
    historyVersion: data.stepHistory[0]?.id || '',
  });

  async function agents(entry, configDir) {
    const lists = await Promise.all([agentNames(configDir), agentNames(path.join(entry.root, '.claude'))]);
    return [...new Set(lists.flat())].sort();
  }

  function inspect(record, options = {}) {
    return inspectTask(record, workspace(record.workspace), {
      memories: record.flow.steps.some((s) => s.memory?.length) ? database.memories(record.workspace) : [],
      clock, agents, probe, from: record.continueAt ?? record.retry?.from ?? 0, ...options,
    });
  }

  function newRun(next, task, source, retry) {
    const id = randomUUID();
    // Reserve the item inside the serialized write. A schedule can become due
    // between the preview and confirmation, even while another checkout is open.
    const conflict = conflictFor(next.runs, task);
    let blocked;
    if (conflict) {
      const check = occupancy(next.runs, task);
      if (source === 'manual') throw new Error(check.detail + ' ' + check.fix);
      const preflight = preflightReport(task, workspace(task.workspace).name, [check], clock(), 0);
      blocked = { status: 'failed', preflight, error: blockReason(preflight), end: clock() };
    }
    next.runs.unshift({ id, workspace: task.workspace, item: task.item, flow: task.flow, configDir: task.configDir,
      source, ...(task.automation && { automation: task.automation }), status: 'queued', createdAt: clock(), ...blocked,
      ...(retry && { retry }), steps: retry ? task.steps.slice(0, retry.from).map((step) => step.status === 'skipped' ? step : { ...step, reused: true }) : [] });
    const done = next.runs.filter((run) => !['running', 'queued', 'waiting'].includes(run.status));
    if (done.length > 40) {
      const older = new Set(done.slice(40).map(({ id }) => id));
      const referenced = new Set(next.runs.filter(({ id }) => !older.has(id)).map(({ retry }) => retry?.of));
      next.runs = next.runs.filter(({ id }) => !older.has(id) || referenced.has(id));
    }
    return id;
  }

  async function patchRun(id, change) {
    return store((next) => {
      const run = next.runs.find((entry) => entry.id === id);
      if (!run) return;
      change(run, next);
      return true;
    });
  }

  async function execute(run, signal) {
    const continuing = Number.isInteger(run.continueAt);
    const from = run.continueAt ?? run.retry?.from ?? 0;
    const resumeFix = continuing && run.steps[from]?.gate?.repair?.authorization?.approved;
    const previous = run.steps.findLast((step) => step.status !== 'skipped');
    let previousResult = previous?.result || '';
    let nextAction = previous?.nextAction || '';
    let priorGate = previous?.gate;
    let sessionId = previous?.sessionId || '';
    let failed = run.steps.some((entry) => entry.status === 'failed');
    const active = workspace(run.workspace);
    async function verify(index, runPath, initial) {
      const report = await inspect(run, {
        resumingFix: resumeFix && index === from, from: index, single: !initial, runPath, signal, probe: initial ? probe : null,
        occupancy: initial ? occupancy(data.runs.filter((row) => row.status === 'waiting'), run) : undefined,
      });
      if (initial && !continuing && run.automation) {
        const event = data.automationEvents.find((e) => e.runId === run.id);
        try {
          if (!event) throw new Error('Không tìm thấy sự kiện Automation.');
          await checkEvidence(active, event);
        } catch (error) {
          report.checks.unshift({ key: 'automation', label: 'Workflow Automation', status: 'block', detail: error.message });
          report.blocked = true;
        }
      }
      signal.throwIfAborted();
      if ((initial && !continuing) || report.blocked) await patchRun(run.id, (current) => {
        if (initial && !continuing) current.preflight = report;
        // Do not claim that step 1 failed when a later prerequisite blocked the entire run.
        if (report.blocked && resumeFix && index === from) {
          const row = current.steps[index];
          row.status = row.gate.status = 'failed';
          row.preflight = report;
          row.gate.repair.stop = blockReason(report);
          row.end = clock();
        } else if (report.blocked && (index > 0 || report.checks.some((row) => row.status === 'block' && row.steps?.includes(index)))) {
          const step = stepForRun(run, index);
          current.steps[index] = { name: step.name, skill: step.skill, status: 'failed', end: clock(),
            preflight: report, result: blockReason(report) };
        }
      });
      if (report.blocked) throw new Error(blockReason(report));
      return report;
    }
    const firstCheck = from < run.flow.steps.length ? await verify(from, continuing ? run.reportPath : undefined, true) : null;
    signal.throwIfAborted();
    const item = await getWorkItem(active, run.item);
    const runPath = continuing ? run.reportPath : await createRunFolder(active, item, run.id);
    if (continuing && !await checkedPath(active.root, runPath)) throw new Error('Thư mục của lần chạy chờ duyệt đã bị di chuyển.');
    await patchRun(run.id, (current) => { current.reportPath = runPath; });
    if (!continuing) for (const [index, step] of run.steps.entries()) {
      signal.throwIfAborted();
      if (!step.reused) continue;
      if (step.gate?.reportFile) {
        const source = await checkedPath(active.root, step.gate.reportFile);
        const copy = source ? runPath + '/' + run.flow.steps[index].gate.report : '';
        if (source) await copyFile(source, await checkedPath(active.root, copy, true), constants.COPYFILE_EXCL);
        await patchRun(run.id, (current) => { current.steps[index].gate.reportFile = copy; });
      }
      if (!step.reportFile) continue;
      const report = await checkedPath(active.root, step.reportFile);
      const target = report ? runPath + '/' + run.flow.steps[index].output : '';
      if (report) await copyFile(report, await checkedPath(active.root, target, true), constants.COPYFILE_EXCL);
      await patchRun(run.id, (current) => { current.steps[index].reportFile = target; });
    }
    const values = {
      module: item.module, release: item.release, workItem: item.id,
      specPath: item.relative + '/spec.md', testcasePath: item.relative + '/testcase.md',
      testDataPath: item.dataPath, reportDir: runPath,
    };

    for (let index = from; index < run.flow.steps.length;) {
      signal.throwIfAborted();
      const step = stepForRun(run, index);
      const inspection = index === from ? firstCheck : await verify(index, runPath, false);
      const repairEntry = resumeFix && index === from ? structuredClone(run.steps[index]) : null;
      const keep = step.history === 'keep' && Boolean(sessionId);
      const forkFrom = !continuing && keep && index === from ? sessionId : '';
      const resume = keep && !forkFrom;
      if (!resume && !repairEntry) sessionId = randomUUID();
      const context = { ...values, step: step.name, previousResult, nextAction };
      const report = step.gate?.report ? runPath + '/' + step.gate.report : '';
      const memory = step.memory?.length ? resolveMemory(database.memories(run.workspace), step, run.item) : null;
      if (memory?.missing.length) throw new Error(memory.missing.join(' · '));
      const reference = memoryBlock(memory?.entries);
      const prompt = (step.role ? expand(step.role, context) + '\n\n' : '') + expand(step.prompt, context) + '\n\n' +
        'Work item #' + item.id + ' (' + [item.module, item.release].filter(Boolean).join(' / ') + ').\n' +
        'Spec: ' + values.specPath + '\nTestcase: ' + values.testcasePath + '\nTest data: ' + values.testDataPath +
        '\nThư mục báo cáo của lần chạy: ' + runPath +
        (report ? '\nQuality Gate · Chạy Playwright với JSON reporter và lưu báo cáo thật tại ' + report + '. Không sao chép báo cáo cũ.' : '') +
        (priorGate ? '\nQuality Gate · ' + gateSummary(priorGate) : '') +
        (nextAction ? '\nViệc cần làm tiếp: ' + nextAction : '') + reference;
      const start = repairEntry?.start ?? clock();
      await patchRun(run.id, (current) => {
        if (repairEntry) {
          current.steps[index].status = 'running';
          delete current.steps[index].end;
          return;
        }
        current.steps[index] = { name: step.name, skill: step.skill,
          ...(reference && { memory: memory.entries }),
          ...(index !== from || continuing ? { preflight: inspection } : {}), history: keep ? 'keep' : 'new', sessionId, status: 'running', start };
      });
      signal.throwIfAborted();
      let result = '';
      let status = 'passed';
      let reportFile = '';
      let gate;
      let tokens = null;
      let sessionStart;
      if (repairEntry) {
        ({ gate, result, tokens, sessionId, sessionStart } = repairEntry);
      } else {
        try {
          if (report && await checkedPath(active.root, report)) throw new Error('Tệp ' + step.gate.report + ' đã tồn tại trước khi trạm bắt đầu. Cần tệp mới.');
          const response = await runner({ workspace: active, configDir: run.configDir, prompt, skill: step.skill, agent: step.agent, sessionId, resume, forkFrom, signal });
          tokens = countTokens(response.usage);
          result = response.text;
          sessionId = response.sessionId;
        } catch (error) {
          signal.throwIfAborted();
          result = error.message;
          status = 'failed';
        }
        signal.throwIfAborted();
        if (step.gate && status === 'passed') {
          let metrics, error;
          if (report) {
            try { metrics = await readGateMetrics(active, report); }
            catch (problem) { error = problem.message; }
          }
          gate = evaluateGate(step.gate, { metrics, tokens, reportFile: metrics ? report : '', error }, randomUUID());
          status = gate.status;
        }
      }
      if (repairEntry || needsFix(step.gate, gate)) {
        const task = 'Work item #' + item.id + ' · ' + run.item + '\nSpec: ' + values.specPath +
          '\nTestcase: ' + values.testcasePath + '\nTest data: ' + values.testDataPath +
          '\nYêu cầu kiểm thử ban đầu: ' + expand(step.prompt, context) + reference;
        const fixed = await runFix({ workspace: active, configDir: run.configDir, step, task, runPath, gate,
          initial: { sessionId, sessionStart, start }, signal, runner, clock,
          save: (snapshot) => patchRun(run.id, (current) => Object.assign(current.steps[index],
            structuredClone(snapshot), { status: 'running', result: result.slice(0, 12000) })) });
        ({ gate, tokens, sessionId, sessionStart } = fixed);
        status = gate.status;
        if (!gate.fixPending) {
          const changes = gate.repair.rounds.map((round) => 'Vòng ' + round.number + ' · ' +
            (round.after ? round.before.failed + ' → ' + round.after.failed + ' ca lỗi' : 'Chưa xác minh') +
            '\n' + (round.phases.find((phase) => phase.key === 'fix')?.result || '')).join('\n');
          result = 'Auto Fix & Verify · ' + gateSummary(gate) + '\n' + changes + '\nKiểm thử ban đầu\n' + result;
        }
      }
      const handoff = (outcome) => expand(step.handoff, { ...context, status: outcome, result });
      if (step.output && !gate?.fixPending) {
        try {
          const relative = runPath + '/' + step.output;
          const output = await checkedPath(active.root, relative, true);
          const body = expand(step.template || '{{result}}', { ...context, status, result, nextAction: handoff(status) });
          if (step.output.toLowerCase().endsWith('.json')) JSON.parse(body);
          await writeFile(output, body + (body.endsWith('\n') ? '' : '\n'), { flag: 'wx', mode: 0o600 });
          reportFile = relative;
        } catch (error) {
          status = 'failed';
          if (gate) {
            gate.status = 'failed';
            gate.reasons.push('Không ghi được báo cáo của trạm.');
            delete gate.reviewId;
          }
          result += '\nKhông ghi được báo cáo ' + step.output + '. ' + error.message;
        }
      }
      priorGate = gate;
      nextAction = status === 'waiting' ? '' : handoff(status);
      if (status === 'waiting' && step.handoff) {
        gate.handoff = { passed: handoff('passed').slice(0, 8000), failed: handoff('failed').slice(0, 8000) };
      }
      previousResult = result.slice(0, 12_000);
      signal.throwIfAborted();
      const waiting = status === 'waiting';
      const { target, skipped } = waiting ? { skipped: [] } : routeAfter(run.flow.steps, index, status);
      await patchRun(run.id, (current) => {
        Object.assign(current.steps[index], { status, sessionId, sessionStart, tokens, ...(gate && { gate }), result: result.slice(0, 12_000),
          reportFile, nextAction: nextAction.slice(0, 8_000), end: clock() });
        current.steps.push(...skipped);
        if (waiting) current.status = 'waiting';
      });
      if (waiting) return 'waiting';
      failed ||= status === 'failed';
      if (target === null) break;
      index = target;
    }

    const final = data.runs.find((entry) => entry.id === run.id);
    const lines = final.steps.map((step, index) => step.status === 'skipped' ?
      '## ' + (index + 1) + '. ' + step.name + '\n\nKhông chạy theo nhánh đã chọn.' : [
      '## ' + (index + 1) + '. ' + step.name, 'Trạng thái ' + (step.reused ? 'Dùng lại kết quả' : step.status === 'passed' ? 'Hoàn tất' : 'Có lỗi'),
      step.gate && 'Quality Gate · ' + gateSummary(step.gate),
      'Session `' + step.sessionId + '`', step.reportFile && 'Tệp `' + path.basename(step.reportFile) + '`',
      step.nextAction && 'Việc tiếp theo\n\n' + step.nextAction, step.result,
    ].filter(Boolean).join('\n\n')).join('\n\n');
    const summary = await checkedPath(active.root, runPath + '/orbit-run.md', true);
    const retryNote = run.retry ? 'Chạy lại từ lần `' + run.retry.of + '`, bắt đầu ở bước ' + (run.retry.from + 1) + '.\n\n' : '';
    await writeFile(summary, '# ' + run.flow.name + ' · #' + item.id + '\n\n' + retryNote + lines + '\n', { flag: 'wx', mode: 0o600 });
    return failed ? 'failed' : 'passed';
  }

  function announceBlock(id) {
    const run = data.runs.find((row) => row.id === id);
    if (!run || run.source === 'manual' || run.status !== 'failed' ||
        !(run.preflight?.blocked || run.steps.some((step) => step.preflight?.blocked))) return;
    try { notifyBlocked(run); } catch (error) { console.error('Orbit Preflight:', error.message); }
  }

  function finishFix(step, status, end) {
    if (!step.gate?.repair) return;
    step.gate.status = status;
    if (step.gate.fixPending) {
      delete step.gate.fixPending;
      delete step.gate.reviewId;
      step.gate.reasons.shift();
    }
    const phase = step.gate.repair.rounds.at(-1)?.phases.at(-1);
    if (phase?.status === 'running') Object.assign(phase, { status, end });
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
        await patchRun(candidate.id, (run) => { run.status = 'running'; run.start ??= clock(); });
        signal.throwIfAborted();
        status = await execute(candidate, signal);
      } catch (problem) {
        status = signal.aborted ? 'stopped' : 'failed';
        error = signal.aborted ? '' : problem.message.slice(0, 12_000);
      } finally {
        if (status === 'waiting') {
          const pending = data.runs.find((run) => run.id === candidate.id && run.status === 'waiting');
          if (pending) {
            try { notifyGate(pending); } catch (error) { console.error('Orbit Quality Gate:', error.message); }
          }
        } else {
          await patchRun(candidate.id, (run, next) => {
            run.status = status;
            run.end = clock();
            if (error) run.error = error;
            for (const step of run.steps) if (step.status === 'running') {
              step.status = status;
              finishFix(step, status, run.end);
            }
            finishTriggers(next, run, clock(), randomUUID, (task) => enqueue(next, task));
          });
          announceBlock(candidate.id);
        }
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
      const collisions = [];
      if (data.jobs.some((job) => job.enabled && job.nextAt <= now)) await store((next) => {
        let count = 0;
        for (const job of next.jobs) {
          if (!job.enabled || job.nextAt > now) continue;
          const pending = next.runs.some((run) => run.source === job.id && ['queued', 'running', 'waiting'].includes(run.status));
          if (!pending) {
            job.lastRun = newRun(next, job, job.id);
            if (next.runs[0].preflight?.blocked) collisions.push(job.lastRun);
          }
          if (job.frequency === 'daily') job.nextAt = nextDaily(job, now);
          else { job.enabled = false; job.nextAt = null; }
          count++;
        }
        return count || undefined;
      });
      collisions.forEach(announceBlock);
      pump();
    } finally { ticking = false; }
  }

  try {
    await store((next) => {
      const unfinished = next.runs.filter((run) => run.status === 'running');
      const missingIds = next.flows.flatMap((flow) => flow.steps.filter((step) => !step.id));
      if (!unfinished.length && !missingIds.length) return;
      for (const step of missingIds) step.id = randomUUID();
      for (const run of unfinished) {
        run.status = 'interrupted';
        run.end = clock();
        for (const step of run.steps) if (['running', 'waiting', 'queued'].includes(step.status)) {
          step.status = 'interrupted';
          finishFix(step, step.status, run.end);
        }
      }
      return true;
    });
  } catch (error) {
    database.close();
    throw error;
  }
  function refresh() {
    void tick().catch((error) => console.error('Orbit SDLC schedule:', error.message));
    automation.scan()?.catch((error) => console.error('Orbit Automation:', error.message));
  }
  const timer = setInterval(refresh, 5000);
  timer.unref();
  refresh();

  function retryTask(source, { runId, mode, edit } = {}) {
    if (mode !== 'step' && mode !== 'full') throw new Error('Chọn cách chạy lại luồng.');
    const original = source.runs.find(({ id }) => id === runId);
    if (!original) throw new Error('Không tìm thấy lần chạy cần thử lại.');
    const issue = checkoutOverview(source.runs, []).issues.find(({ id }) => id === runId);
    if (!issue) throw new Error('Lần chạy này đã có kết quả mới hơn. Mở mục lỗi hiện tại để chạy lại.');
    if (issue.retryPending) throw new Error('Luồng này đã có lần chạy đang chờ hoặc đang thực hiện.');
    if (mode === 'step' && !issue.retryStep) throw new Error('Lỗi xảy ra ngoài một bước cụ thể. Chọn chạy lại cả luồng.');
    const index = issue.retryStep?.index;
    const override = retryOverride(original.flow.steps[index], index, edit);
    return { workspace: original.workspace, item: original.item, flow: original.flow, configDir: original.configDir,
      steps: original.steps, retry: { of: runId, mode, from: mode === 'step' ? index : 0, ...(override && { override }) } };
  }

  async function task(payload) {
    const id = data.active;
    if (payload?.workspace && payload.workspace !== id) throw new Error('Checkout đã thay đổi. Kiểm tra lại trước khi chạy.');
    const found = data.flows.find((flow) => flow.id === payload?.flowId && flow.workspace === id);
    if (!found) throw new Error('Lưu luồng trước khi chạy.');
    await getWorkItem(workspace(id), payload.item);
    return { workspace: id, item: payload.item, flow: structuredClone(found), configDir: config() };
  }

  function requireCheckout(input) {
    if (!data.active || input?.workspace !== data.active) throw new Error('Checkout đã thay đổi. Mở lại Project Memory.');
    return data.active;
  }
  function editMemory(action, input) {
    const id = database.updateMemory(requireCheckout(input), (notes) =>
      changeMemory(notes, data.runs, action, input, randomUUID, clock()));
    memoryVersion++;
    return { id };
  }

  let batch;
  function batchConfig({ workspace: id, flowId }, source) {
    if (!id || id !== source.active) throw new Error('Checkout đã thay đổi. Kiểm tra lại trước khi chạy.');
    const flow = source.flows.find((f) => f.workspace === id && f.id === flowId);
    if (!flow) throw new Error('Chọn luồng đã lưu trong checkout này.');
    return { workspace: id, flow, configDir: config() };
  }

  function batchKeys(items) {
    if (!Array.isArray(items) || !items.length || items.length > batchLimit || new Set(items).size !== items.length ||
      items.some((key) => typeof key !== 'string' || key !== key.trim() || key.includes('\\'))) {
      throw new Error('Chọn từ 1 đến ' + batchLimit + ' work item khác nhau.');
    }
    return items;
  }

  function checkBatch(base, items) {
    let cli;
    return mapLimited(items, async (item) => {
      const record = { ...base, item };
      const check = occupancy(data.runs, record);
      if (check.status !== 'pass') check.status = 'block';
      return inspect(record, { occupancy: check, probe: probe && ((...args) => cli ??= probe(...args)) });
    });
  }

  async function previewBatch(payload) {
    const base = batchConfig(payload, data);
    const keys = batchKeys(payload.items);
    const available = new Set((await scanWorkItems(workspace(base.workspace))).map((row) => row.key));
    if (keys.some((key) => !available.has(key))) throw new Error('Danh sách work item đã thay đổi. Làm mới và chọn lại.');
    const reports = await checkBatch(base, keys);
    const token = randomUUID();
    batch = { token, base, at: clock(), allowed: new Set(reports.filter((r) => !r.blocked).map((r) => r.item)) };
    return { token, reports, flow: base.flow };
  }

  async function runBatch({ token, items }) {
    const plan = batch;
    if (!plan || plan.token !== token || batchKeys(items).some((item) => !plan.allowed.has(item))) {
      throw new Error('Lựa chọn không khớp Preflight. Kiểm tra lại trước khi chạy.');
    }
    batch = null;
    const { base } = plan;
    function validate(source) {
      const current = batchConfig({ workspace: base.workspace, flowId: base.flow.id }, source);
      if (closing || clock() - plan.at > 300000 || JSON.stringify(current) !== JSON.stringify(base)) {
        throw new Error('Preflight hết hạn hoặc cấu hình đã thay đổi. Kiểm tra lại trước khi chạy.');
      }
    }
    validate(data);
    const reports = await checkBatch(base, items);
    const result = await store((next) => {
      validate(next);
      return reports.map((report) => {
        const record = { ...base, item: report.item };
        const check = occupancy(next.runs, record);
        if (report.blocked || check.status !== 'pass') {
          return { item: report.item, reason: report.blocked ? blockReason(report) : check.detail };
        }
        return { item: report.item, id: newRun(next, record, 'manual') };
      });
    });
    pump();
    return result;
  }

  return {
    get active() { return data.active; },
    state, previewBatch, runBatch, ...automation.actions,
    memories: (input) => database.memories(requireCheckout(input)),
    saveMemory: (input) => editMemory('saveMemory', input),
    archiveMemory: (input) => editMemory('archiveMemory', input),
    async release(payload) {
      if (payload?.workspace !== data.active) throw new Error('Checkout đã thay đổi.');
      return releaseEvidence(workspace(), data.runs, payload, database.archivedRun);
    },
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
    async artifacts(key) { return listArtifacts(workspace(), key, true); },
    async read(key, file) { return readArtifact(workspace(), key, file); },
    async testSummary(selection) { return testSummary(workspace(), selection); },
    async testReport(selection) { return testReport(workspace(), selection); },
    async testTraces(selection) { return testTraces(workspace(), selection); },
    async testTraceFile(selection) { return testTraceFile(workspace(), selection); },
    async folder(key, relative) {
      const selected = workspace();
      const item = await getWorkItem(selected, key);
      if (!relative) return item.folder;
      const listing = await listArtifacts(selected, key);
      if (![...listing.documents, ...listing.reports].some((entry) => entry.path === relative)) throw new Error('Đường dẫn tài liệu hoặc báo cáo không hợp lệ.');
      return checkedPath(selected.root, relative);
    },
    async agents() { return agents(workspace(), config()); },
    async preflight(payload) {
      if (payload?.automation) return automation.preflight(payload.automation);
      let record;
      if (payload?.runId) record = retryTask(data, payload);
      else if (payload?.jobId) {
        record = data.jobs.find((job) => job.id === payload.jobId);
        if (!record) throw new Error('Không tìm thấy lịch đã chọn.');
      } else {
        const id = data.active;
        if (payload?.workspace && payload.workspace !== id) throw new Error('Checkout đã thay đổi. Kiểm tra lại trước khi chạy.');
        const flow = payload?.flow || data.flows.find((row) => row.id === payload?.flowId && row.workspace === id);
        record = { workspace: id, item: payload?.item, flow: normalizeFlow(flow), configDir: config() };
      }
      return inspect(record, { occupancy: occupancy(data.runs, record, Boolean(payload.schedule || payload.jobId)) });
    },
    async skills() { return skillNames(workspace(), config()); },
    savePreset(input) { return store((next) => editPreset(next, 'savePreset', input, randomUUID)); },
    pinPreset(input) { return store((next) => editPreset(next, 'pinPreset', input, randomUUID)); },
    removePreset(input) { return store((next) => editPreset(next, 'removePreset', input, randomUUID)); },
    async save(flow) {
      const id = data.active;
      workspace(id);
      const row = { ...normalizeFlow(flow), workspace: id };
      const saved = await store((next) => {
        const old = next.flows.find((item) => item.id === flow.id && item.workspace === id);
        const existing = new Set(old?.steps.map((step) => step.id).filter(Boolean));
        const steps = row.steps.map((step, index) => {
          const id = flow.steps[index].id;
          return { ...step, id: existing.delete(id) ? id : randomUUID() };
        });
        const entry = { ...row, steps, id: old?.id || randomUUID() };
        recordEditorChanges(next, old, entry, randomUUID, clock());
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
    async promoteRetry({ runId, field, expected } = {}) {
      return store((next) => {
        const run = next.runs.find((entry) => entry.id === runId && entry.workspace === next.active);
        const index = next.flows.findIndex((entry) => entry.id === run?.flow.id && entry.workspace === run?.workspace);
        const previous = next.flows[index];
        const updated = promoteRetryInput(run, previous, field, expected);
        const origin = { kind: 'retry', runId: run.id, item: run.item, at: run.createdAt };
        recordStepInput(next, updated.flow, updated.flow.steps[updated.index], field, previous.steps[updated.index][field] ?? '',
          origin, randomUUID(), clock());
        next.flows[index] = updated.flow;
        return updated;
      });
    },
    async stepHistory(payload) { return stepInputHistory(data, payload); },
    async restoreStep(payload) {
      return store((next) => restoreStepInput(next, payload, randomUUID(), clock()));
    },
    async retryOptions(runId) {
      const issue = checkoutOverview(data.runs, []).issues.find(({ id }) => id === runId);
      if (!issue?.retryStep) throw new Error('Không tìm thấy bước lỗi để sửa.');
      const original = data.runs.find(({ id }) => id === runId);
      const { prompt, skill } = original.flow.steps[issue.retryStep.index];
      const skills = await skillNames(workspace(original.workspace), original.configDir ?? config()).catch(() => []);
      return { prompt, skill: skill || '', skills };
    },
    async retry(payload) {
      const original = retryTask(data, payload);
      await getWorkItem(workspace(original.workspace), original.item);
      const id = await store((next) => {
        const record = retryTask(next, payload);
        return newRun(next, record, 'manual', record.retry);
      });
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
    async decide(input) {
      await store((next) => {
        const run = next.runs.find((entry) => entry.id === input?.runId && entry.workspace === next.active);
        decideGate(run, input, clock());
        return true;
      });
      pump();
      return true;
    },
    async stop(id) {
      if (currentRun === id) controller?.abort();
      await patchRun(id, (run) => {
        if (['queued', 'waiting'].includes(run.status)) {
          const last = run.steps.at(-1);
          if (last && ['waiting', 'queued'].includes(last.status)) {
            last.status = 'stopped';
            finishFix(last, last.status, clock());
          }
          run.status = 'stopped';
          run.end = clock();
        }
      });
      return state();
    },
    tick,
    close() {
      if (closed) return closed;
      closing = true;
      clearInterval(timer);
      controller?.abort();
      closed = (async () => {
        try {
          await automation.close();
          await inFlight;
          await queue;
        } finally { database.close(); }
      })();
      return closed;
    },
  };
}

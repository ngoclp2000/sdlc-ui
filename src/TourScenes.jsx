import WorkflowAutomation from './WorkflowAutomation';
import ProjectMemory from './ProjectMemory';
import ReleaseCenter from './ReleaseCenter';
import React from 'react';
import { FileText, FolderOpen } from 'lucide-react';
import Overview from './Overview.jsx';
import { demoQuestion } from './demo-interaction';
import { WorkspaceNav } from './WorkspaceTools.jsx';
import Library from './Library.jsx';
import Conversation from './Conversation.jsx';
import PixelOffice from './PixelOffice.jsx';
import ReplayControls from './ReplayControls.jsx';
import Usage from './Usage.jsx';
import { createDemo, demoUsageEvents } from './model';
import { createDemoRecording } from './replay';
import { summarizeUsage } from '../server/usage.mjs';
import { agentUsageWarnings, usageAlertSettings } from '../server/usage-alerts.mjs';
import { WorkTree } from './SdlcWorkspace.jsx';
import WorkItemCockpit from './WorkItemCockpit.jsx';
import SdlcFactory from './SdlcFactory.jsx';
import SdlcFlow from './SdlcFlow.jsx';
import SdlcOverview from './SdlcOverview.jsx';
import SdlcTestComparison from './SdlcTestComparison.jsx';
import SdlcRunHistory from './SdlcRunHistory.jsx';
import { tourExample as example } from './sdlc-demo';
import { comparePlaywrightCases, summarizeCases } from '../server/sdlc-test-results.mjs';

const sample = createDemo();
sample.usage = summarizeUsage(demoUsageEvents(sample));
const settings = usageAlertSettings();
const recording = createDemoRecording(5);
const catalog = { ready: true, sessions: [], demoOnly: true, source: { origin: 'home', projectsDir: '~/.claude/projects' } };
const { items, flows, skills, runs, files, jobs } = example;
const reports = files.reports.filter((report) => report.group);
const cockpitExample = async (action) => action === 'artifacts' ? files : { ...summarizeCases(example.cases[0]), detailed: true };
const comparison = { before: reports[1], after: reports[0], rows: comparePlaywrightCases(example.cases[1], example.cases[0]) };

function Office({ chat, Inspector, Timeline }) {
  const agent = sample.agents[3];
  const metrics = { usage: sample.usage, limits: settings.limits, now: Date.now(), warnings: agentUsageWarnings(sample.usage, settings) };
  return <div className="office-shell">
    <div className="dashboard">
      <section className="panel visual-panel">
        <div className="panel-heading map-heading"><h2>Văn phòng pixel</h2></div>
        <PixelOffice agents={sample.agents} selected={agent.id} {...metrics} />
      </section>
      <div className="panel observer-panel">
        <div className="observer-toolbar"><div className="observer-tabs">
          <button aria-pressed={!chat}>Agent</button><button aria-pressed={chat}>Hội thoại</button>
        </div></div>
        {chat ? <Conversation sessionId="demo" demoMessages={sample.messages} /> : <Inspector agent={agent} index={3} {...metrics} warnings={metrics.warnings.get(agent.id)} />}
      </div>
    </div>
    <Timeline id="tour-events" session={sample} filter="all" />
  </div>;
}

function Item({ scene }) {
  const item = items[0];
  const tab = scene === 'history' ? 'Lần chạy' : scene === 'tests' ? 'Kết quả' : 'Tài liệu';
  return <div className="sdlc-grid">
    <WorkTree items={items} chosen={item.key} />
    <section className="panel sdlc-item">
      <header className="sdlc-item-top">
        <div className="sdlc-item-path">{item.module} / {item.release}</div>
        <div><h2>#{item.id}</h2></div><p>{item.title}</p>
      </header>
      <div className="sdlc-tabs">{['Tài liệu', 'Kết quả', 'Lần chạy'].map((name) =>
        <button key={name} aria-pressed={tab === name}>{name}</button>)}</div>
      {scene === 'history' ? <SdlcRunHistory runs={runs.filter((run) => ['retry-publish', 'failed-publish'].includes(run.id))} flows={flows} /> :
        scene === 'tests' ? <SdlcTestComparison item={item.key} reports={reports} demo initialComparison={comparison} /> :
        <div className="sdlc-files">{files.documents.map(({ name }) =>
          <button key={name}><FileText size={15} /><span><strong>{name}</strong></span></button>)}</div>}
    </section>
    <SdlcFlow tab={scene === 'schedule' ? 'schedule' : 'flow'} flow={flows[0]} {...{ flows, skills, jobs, item }} />
  </div>;
}

function Factory({ scene }) {
  const run = runs.find(({ id }) => id === ({ factory: 'current-review', gate: 'demo-gate', repair: 'demo-fix' })[scene]);
  const flow = run?.flow || flows.find(({ id }) => id === (scene === 'design' ? 'demo-factory' : scene === 'repairSetup' ? 'demo-repair' : 'demo-qa'));
  return <SdlcFactory {...{ items, flows, flow, skills }} demo canRun initialStation={scene === 'design' ? 1 : scene === 'repairSetup' ? 4 : 0}
    item={items.find((item) => item.key === run?.item) || items[0]} initialRun={run?.id}
    runs={run ? [run] : []} queue={[]} presets={[]} observer={{ catalog, sample, limits: settings.limits }} />;
}

// These surfaces live inside the inert tour stage. Do not mount live routing, polling or command handlers here.
export default function TourScenes({ scene, Inspector, Timeline }) {
  if (scene === 'home') return <Overview catalog={catalog} demoRequest={{ ...demoQuestion(), state: 'waiting' }} demo={sample} demoUsage={sample.usage}
    warningSettings={settings} openSource={() => {}} preferences={{ pinned: [], seen: {} }} tools={<WorkspaceNav />} />;
  if (scene === 'skills' || scene === 'tools') return <Library demo sessions={[]} initialTab={scene} />;
  if (scene === 'office' || scene === 'chat') return <Office chat={scene === 'chat'} {...{ Inspector, Timeline }} />;
  if (scene === 'replay') return <>
    <ReplayControls replay={{ recording, cursor: recording.times[4], speed: 4, snapshot: sample }} />
    <Usage agents={sample.agents} settings={settings} usage={sample.usage} />
  </>;
  const automation = scene === 'automation';
  const memory = scene === 'memory';
  const release = scene === 'release';
  const cockpit = scene === 'cockpit';
  const checkout = scene === 'checkout' || scene === 'retry';
  const factory = ['design', 'factory', 'gateSetup', 'gate', 'repairSetup', 'repair'].includes(scene);
  return <div className="sdlc">
    <header className="sdlc-header">
      <div><div className="sdlc-context">MISA.TaskGov.AI / Luồng SDLC</div>
        <h1>{automation ? 'Workflow Automation' : memory ? 'Project Memory' : release ? 'Release Command Center' : cockpit ? 'Work Item Cockpit' : factory ? 'SDLC Factory 2.0' : 'Luồng SDLC'}</h1></div>
      <div className="sdlc-header-controls"><button data-tour="checkout" className="button secondary"><FolderOpen size={15} /> Chọn checkout</button></div>
    </header>
    <div className="sdlc-tabs sdlc-view-tabs">{['Tổng quan checkout', 'Work items', 'Cockpit', 'Factory', 'Release', 'Memory', 'Automation'].map((label, i) =>
      <button key={label} aria-pressed={i === (automation ? 6 : memory ? 5 : release ? 4 : checkout ? 0 : cockpit ? 2 : factory ? 3 : 1)}>{label}</button>)}</div>
    {automation ? <WorkflowAutomation items={items} state={example} sample={example.automation} demo /> : memory ? <ProjectMemory items={items} state={example} sample={example.memories} /> : release ? <ReleaseCenter items={items} state={example} entry={example.workspaces[0]} demo sample={example.releaseFiles} /> : cockpit ? <WorkItemCockpit items={items} item={items[0]} state={example} available demo picked="current-review"
      api={cockpitExample} observer={{ catalog, sample, limits: settings.limits }} /> : checkout ? <SdlcOverview overview={example.overview} workspaces={example.workspaces}
      retryOptions={async () => ({ ...flows[0].steps[1], skills })} /> :
      factory ? <Factory scene={scene} /> : <Item scene={scene} />}
  </div>;
}

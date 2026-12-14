<p align="center">
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="images/orbit.png">
  <img alt="Orbit SDLC with Claude Code agents moving between rooms in the pixel office" src="images/orbit.gif" width="100%">
</picture>
</p>

<p align="center">
  <strong><a href="https://github.com/ngoclp2000/sdlc-ui/releases/latest">Download Orbit</a></strong> ·
  <a href="../CHANGELOG.md">Release notes</a> ·
  <a href="https://github.com/ngoclp2000/sdlc-ui/issues">Issues</a> ·
  <a href="../README.md">Tiếng Việt</a>
</p>

**Orbit SDLC** is a desktop dashboard for Claude Code. Follow agents in a pixel office, replay a session at the point where a test failed, and turn recurring work into repeatable workflows. The application interface and [full user guide](guide.md) are in Vietnamese.

## Get started

1. [Download the latest release](https://github.com/ngoclp2000/sdlc-ui/releases/latest). Choose the Windows x64 installer, the macOS disk image for Apple Silicon or Intel, or the Linux x64 AppImage. Node.js is bundled with the desktop app.
2. Open Orbit. Pick a local Claude Code session or select **Xem demo** to explore sample sessions with 5 or 96 agents.
3. Press **F1** for an interactive tour. If your session files live in WSL or a custom Claude configuration directory, use **Nguồn dữ liệu** to choose the folder.

The Windows build is unsigned and the macOS build is not notarized. On Linux, make the AppImage executable before opening it.

## Follow work across a project

[![A sample work item with six Spec Kit stages, five agents and Playwright results](images/cockpit.png)](guide.md#work-item-cockpit)

- **Pixel office** — See which file or command each agent is working on, inspect token usage, and pin a session in a floating window. Claude Code and its skills decide when to spawn agents.
- **Factory** — Design project-specific steps, select skills and prompts, choose when to start a fresh session, and route success or failure to different stages.
- **Quality gates** — Check prerequisites, set token and test thresholds, compare Playwright results and review proposed repair attempts.
- **Automation** — Trigger a workflow when a work item appears, a spec changes, tests fail or a previous workflow succeeds. New rules start paused.
- **Work Item Cockpit** — Inspect the session, test evidence and run history for a specific work item across local TFS or Azure DevOps checkouts.

## Local data and execution

Orbit reads Claude Code transcripts from your machine and stores workflow configuration and run history in local SQLite. Synchronize your TFS checkout separately. Interaction hooks are optional. Running workflows requires an authenticated Claude Code CLI, can consume tokens and can change files under your configured permissions.

## Try the demo from source

With Git and Node.js 22.13 or later installed, run the following commands.

```sh
git clone https://github.com/ngoclp2000/sdlc-ui.git
cd sdlc-ui
npm ci
npm run demo
```

Open [localhost:3000](http://127.0.0.1:3000) for sample data. Run `npm run desktop` for the local Electron app. See the [contribution guide](../CONTRIBUTING.md) for tests and packaging.

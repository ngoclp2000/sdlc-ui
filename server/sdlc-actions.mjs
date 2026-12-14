// Explicit allowlist shared by Electron IPC and the local web server.
// Native dialogs, shell, file exports and service lifecycle stay outside this boundary.
export function dispatchSdlc(sdlc, action, payload) {
  if (action === 'configure') return sdlc.configure(payload?.root, payload);
  if (action === 'read') return sdlc.read(payload?.item, payload?.path);
  if (['state', 'automationBoard', 'saveAutomation', 'setAutomation', 'decideAutomation', 'scanAutomation',
    'memories', 'saveMemory', 'archiveMemory', 'release', 'previewBatch', 'runBatch', 'select', 'items', 'artifacts', 'testSummary', 'testReport', 'testTraces', 'skills', 'agents', 'savePreset', 'pinPreset', 'removePreset', 'save', 'preflight', 'run', 'promoteRetry', 'stepHistory', 'restoreStep',
    'retryOptions', 'retry', 'schedule', 'removeSchedule', 'stop', 'decide'].includes(action)) {
    return sdlc[action](payload);
  }
  throw new Error('Thao tác Luồng SDLC không hợp lệ.');
}

import { localRequest } from './api';

export function sdlcClient(workspace, native) {
  const call = async (action, payload) => {
    if (native) {
      const result = await native(action, payload);
      if (result?.error) throw new Error(result.error);
      return result;
    }
    const input = { action, payload, workspace };
    if (action === 'state' && !workspace) delete input.workspace;
    if (action === 'openTestTrace') {
      const blob = await localRequest('sdlc', { ...input, action: 'downloadTrace' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'trace.zip';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      return;
    }
    return localRequest('sdlc', input);
  };
  return {
    call,
    readFile: (item, path) => call('read', { item, path }),
    scanPreflight: (payload) => call('preflight', payload),
    loadStepHistory: (flowId, stepId) => call('stepHistory', { flowId, stepId }),
    loadTestReport: (item, report) => call('testReport', { item, report }),
    loadTestTraces: (selection) => call('testTraces', selection),
  };
}

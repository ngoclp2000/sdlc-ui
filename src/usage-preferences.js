import { usageAlertSettings } from '../server/usage-alerts.mjs';

const thresholdKey = 'orbit.usage-alerts.v1';
const referenceKey = 'orbit.context-reference.v1';

function readJson(key) {
  try { return JSON.parse(localStorage.getItem(key)); }
  catch { return null; }
}

export function readUsagePreferences() {
  return usageAlertSettings({ ...readJson(thresholdKey), limits: readJson(referenceKey) });
}

export function storeUsagePreferences({ limits, ...thresholds }) {
  try {
    localStorage.setItem(thresholdKey, JSON.stringify(thresholds));
    localStorage.setItem(referenceKey, JSON.stringify(limits));
  } catch {
    // Preferences still apply to the current window.
  }
}

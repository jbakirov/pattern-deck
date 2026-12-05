// Small preferences live in localStorage; cards and reviews live in IndexedDB.
const KEY = 'pd-settings';

const DEFAULTS = {
  theme: 'system', // 'system' | 'light' | 'dark'
  sessionSize: 20, // max cards per review session; 0 = all due cards
  showCode: true, // show the solution code on the answer side
  wrapCode: true, // wrap long code lines instead of scrolling sideways
  lastBackup: null, // ms timestamp of the last export
};

export function getSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

export function setSettings(patch) {
  const next = { ...getSettings(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

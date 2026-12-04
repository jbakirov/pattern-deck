import { getSettings } from './settings.js';

const media = window.matchMedia('(prefers-color-scheme: dark)');
const BG = { light: '#F4F5F7', dark: '#0E0F12' };

export function applyTheme() {
  const pref = getSettings().theme;
  const dark = pref === 'dark' || (pref === 'system' && media.matches);
  const theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BG[theme]);
}

export function watchSystemTheme() {
  media.addEventListener('change', applyTheme);
}

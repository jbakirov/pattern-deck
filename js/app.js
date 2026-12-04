import { applyTheme, watchSystemTheme } from './theme.js';
import { esc, icon } from './util.js';
import * as today from './views/today.js';
import * as review from './views/review.js';
import * as edit from './views/edit.js';
import * as library from './views/library.js';
import * as settings from './views/settings.js';

// Hash routes: #/  #/review?pattern=X  #/add  #/edit/<id>  #/library  #/settings
const ROUTES = { '': today, review, add: edit, edit, library, settings };
const FULLSCREEN = new Set(['review', 'add', 'edit']);

const TABS = [
  { route: '', href: '#/', label: 'Today', icon: 'today' },
  { route: 'library', href: '#/library', label: 'Library', icon: 'library' },
  { route: 'add', href: '#/add', label: 'Add problem', icon: 'plus', primary: true },
  { route: 'settings', href: '#/settings', label: 'Settings', icon: 'settings' },
];

let cleanup = null;
let renderId = 0;

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  const [name, ...rest] = path.split('/');
  const params = Object.fromEntries(new URLSearchParams(query));
  if (rest.length) params.id = decodeURIComponent(rest.join('/'));
  return { name: name in ROUTES ? name : '', params };
}

function renderTabbar(active) {
  document.getElementById('tabbar').innerHTML = `<div class="tabbar-inner">${TABS.map((t) =>
    t.primary
      ? `<a class="tab-add" href="${t.href}" aria-label="${t.label}">${icon(t.icon, 24)}</a>`
      : `<a class="tab" href="${t.href}"${t.route === active ? ' aria-current="page"' : ''}>${icon(t.icon, 24)}<span>${t.label}</span></a>`
  ).join('')}</div>`;
}

async function route() {
  if (cleanup) {
    try { cleanup(); } catch (e) { console.error(e); }
    cleanup = null;
  }
  const id = ++renderId;
  const isStale = () => id !== renderId;
  const { name, params } = parseHash();
  const view = document.getElementById('view');

  document.body.classList.toggle('fullscreen', FULLSCREEN.has(name));
  renderTabbar(name);
  view.innerHTML = '';
  window.scrollTo(0, 0);

  try {
    const result = await ROUTES[name].render(view, params, isStale);
    if (typeof result === 'function') {
      if (isStale()) result();
      else cleanup = result;
    }
  } catch (err) {
    console.error(err);
    if (!isStale()) {
      view.innerHTML = `<div class="screen"><h1>Something went wrong</h1><p class="muted">${esc(err.message)}</p><a class="btn primary block" href="#/">Back to Today</a></div>`;
    }
  }
}

applyTheme();
watchSystemTheme();
window.addEventListener('hashchange', route);
route();

// Ask iOS/Android not to evict our storage. Home Screen apps are usually granted this.
navigator.storage?.persist?.().catch(() => {});

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker not registered', e));
}

import { getAllCards, getAllReviews, clearAll } from '../db.js';
import { exportData, importData } from '../data.js';
import { getSettings, setSettings } from '../settings.js';
import { applyTheme } from '../theme.js';
import { daysBetween } from '../srs.js';
import { esc, icon, toast, formatBytes } from '../util.js';
import { APP_VERSION, APP_DATE } from '../version.js';

const THEMES = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']];
const SESSION_SIZES = [10, 15, 20, 30, 50, 100, 0]; // 0 = all

export async function render(root, params, isStale) {
  const [cards, reviews, persisted] = await Promise.all([
    getAllCards(),
    getAllReviews(),
    navigator.storage?.persisted?.().catch(() => false) ?? Promise.resolve(false),
  ]);
  if (isStale()) return;

  const s = getSettings();
  const size = new Blob([JSON.stringify(cards), JSON.stringify(reviews)]).size;
  const backup = s.lastBackup ? relativeDays(s.lastBackup) : 'never';

  root.innerHTML = `
    <div class="screen">
      <h1>Settings</h1>

      <section>
        <h2 class="group-title" id="theme-label">Appearance</h2>
        <div class="segmented" role="group" aria-labelledby="theme-label" id="theme">
          ${THEMES.map(([v, l]) => `<button type="button" data-theme="${v}" aria-pressed="${s.theme === v}">${l}</button>`).join('')}
        </div>
        <p class="footnote">System follows your iPhone’s Light/Dark setting.</p>
      </section>

      <section>
        <h2 class="group-title">Review</h2>
        <div class="group">
          <label class="group-row" for="session-size">
            <span>Cards per session</span>
            <select id="session-size">
              ${SESSION_SIZES.map((n) => `<option value="${n}"${n === s.sessionSize ? ' selected' : ''}>${n || 'All'}</option>`).join('')}
            </select>
          </label>
          <label class="group-row" for="show-code">
            <span>Show code on answer</span>
            <input type="checkbox" role="switch" class="switch" id="show-code"${s.showCode ? ' checked' : ''}>
          </label>
          <label class="group-row" for="wrap-code">
            <span>Wrap long code lines</span>
            <input type="checkbox" role="switch" class="switch" id="wrap-code"${s.wrapCode ? ' checked' : ''}>
          </label>
        </div>
      </section>

      <section>
        <h2 class="group-title">Your data</h2>
        <div class="group">
          <div class="info-row">
            <span class="note-icon accent">${icon('phone', 18)}</span>
            <span class="note-text">
              <b>Stored on this device</b>
              <span>${cards.length} card${cards.length === 1 ? '' : 's'} · ${formatBytes(size)} · last backup ${esc(backup)}</span>
            </span>
          </div>
          <button type="button" class="group-row action" id="export">Export backup (.json)${icon('chevron', 16)}</button>
          <label class="group-row action" for="import-file">Import backup or problem list${icon('chevron', 16)}</label>
          <input type="file" id="import-file" accept="application/json,.json" hidden>
        </div>
        <p class="footnote">${icon('shield', 14)} ${persisted
          ? 'Storage is protected from automatic cleanup.'
          : 'Open the app from your Home Screen so iOS keeps its storage. Export a backup now and then.'}
          Deleting the app from your Home Screen deletes its data.</p>
      </section>

      <section>
        <h2 class="group-title">App</h2>
        <div class="group">
          <div class="group-row"><span>Version</span><span class="muted">${APP_VERSION} · ${esc(formatDate(APP_DATE))}</span></div>
          <div class="info-row update-row" id="update-status" aria-live="polite">
            <span class="muted small">Checking for updates…</span>
          </div>
        </div>
      </section>

      <section>
        <div class="group">
          <button type="button" class="group-row danger" id="erase">Erase all data</button>
        </div>
      </section>

      <p class="footnote center">Pattern Deck v${APP_VERSION} · works offline · no account, no server</p>
    </div>`;

  const $ = (sel) => root.querySelector(sel);
  checkForUpdate($('#update-status'), isStale);

  $('#theme').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-theme]');
    if (!btn) return;
    setSettings({ theme: btn.dataset.theme });
    applyTheme();
    $('#theme').querySelectorAll('[data-theme]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
  });

  $('#session-size').addEventListener('change', (e) => setSettings({ sessionSize: Number(e.target.value) }));
  $('#show-code').addEventListener('change', (e) => setSettings({ showCode: e.target.checked }));
  $('#wrap-code').addEventListener('change', (e) => setSettings({ wrapCode: e.target.checked }));

  $('#export').addEventListener('click', async () => {
    const data = await exportData();
    const name = `pattern-deck-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([JSON.stringify(data, null, 2)], name, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        // iOS: opens the share sheet → "Save to Files" / iCloud Drive.
        await navigator.share({ files: [file], title: 'Pattern Deck backup' });
      } else {
        const url = URL.createObjectURL(file);
        const a = Object.assign(document.createElement('a'), { href: url, download: name });
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (err) {
      if (err.name === 'AbortError') return;
      toast(`Export failed: ${err.message}`);
      return;
    }
    setSettings({ lastBackup: Date.now() });
    toast(`Exported ${data.cards.length} cards`);
    render(root, params, isStale);
  });

  $('#import-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      const { added, updated, reviews: r } = await importData(json);
      toast(`Imported: ${added} new, ${updated} updated${r ? `, ${r} reviews` : ''}`);
      render(root, params, isStale);
    } catch (err) {
      toast(`Import failed: ${err.message}`);
    }
  });

  $('#erase').addEventListener('click', async () => {
    if (!confirm('Erase all cards and review history on this device? Export a backup first if you might want them back.')) return;
    if (!confirm('This cannot be undone. Erase everything?')) return;
    await clearAll();
    toast('All data erased');
    render(root, params, isStale);
  });
}

function relativeDays(t) {
  const d = daysBetween(t, Date.now());
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  return `${d} days ago`;
}

function formatDate(iso) {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

// Compares the running version with the one on the site. A newer one is downloaded by the
// service worker; "Restart now" reloads once it is ready.
async function checkForUpdate(el, isStale) {
  const show = (html) => { if (!isStale()) el.innerHTML = html; };
  let latest = null;
  try {
    const res = await fetch(`sw.js?check=${Date.now()}`, { cache: 'no-store' });
    latest = Number((await res.text()).match(/pattern-deck-v(\d+)/)?.[1]) || null;
  } catch { /* offline */ }
  if (latest == null) return show('<span class="muted small">Offline · can’t check for updates right now</span>');
  if (latest <= APP_VERSION) return show(`<span class="small">${icon('check', 16)} Up to date</span>`);

  show(`<span class="small">Version ${latest} is downloading…</span>`);
  const reg = await navigator.serviceWorker?.getRegistration?.();
  if (!reg) return show(`<span class="small">Version ${latest} is available. Close and reopen the app.</span>`);
  await reg.update().catch(() => {});
  // ready = the new version's files are cached and the old cache is gone (the new worker has taken over)
  const isReady = async () => {
    const keys = await caches.keys();
    return keys.includes(`pattern-deck-v${latest}`) && !keys.includes(`pattern-deck-v${APP_VERSION}`);
  };
  for (let i = 0; i < 60 && !(await isReady()); i++) await new Promise((r) => setTimeout(r, 500));
  if (!(await isReady())) return show(`<span class="small">Version ${latest} is available. Close and reopen the app.</span>`);
  show(`<span class="small">Version ${latest} is ready</span>
        <button type="button" class="btn primary small-btn" id="restart">Restart now</button>`);
  el.querySelector('#restart')?.addEventListener('click', () => location.reload());
}

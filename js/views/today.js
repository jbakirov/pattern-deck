import { getAllCards, getAllReviews } from '../db.js';
import { getSettings } from '../settings.js';
import { DAY, isDue, streakDays, startOfDay, daysBetween, MASTERED_DAYS } from '../srs.js';
import { esc, icon } from '../util.js';
import { isDesign } from '../data.js';

export async function render(root, params, isStale) {
  const [allCards, reviews] = await Promise.all([getAllCards(), getAllReviews()]);
  if (isStale()) return;
  const cards = allCards.filter((c) => !isDesign(c));
  const designCards = allCards.filter(isDesign);

  const now = Date.now();
  const { sessionSize } = getSettings();
  const due = cards.filter((c) => isDue(c, now));
  const session = sessionSize > 0 ? Math.min(due.length, sessionSize) : due.length;
  const doneToday = reviews.filter((r) => r.at >= startOfDay(now)).length;
  const streak = streakDays(reviews, now);
  const dateLabel = new Date(now).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });

  root.innerHTML = `
    <div class="screen">
      <header class="page-head">
        <div>
          <div class="eyebrow">${esc(dateLabel)}</div>
          <h1>Today</h1>
        </div>
        ${streak ? `<div class="pill">${icon('flame', 16)}${streak}-day streak</div>` : ''}
      </header>
      ${cards.length === 0 ? emptyState() : hero(cards, due, session, doneToday, now)}
      ${designSection(designCards, now)}
      ${cards.length ? difficultySection(cards, now) : ''}
      ${cards.length ? decksSection(cards, now) : ''}
      ${weakSpotNote(cards, reviews, now)}
    </div>`;
}

function emptyState() {
  return `
    <section class="card">
      <h2>Add your first solved problem</h2>
      <p class="muted">Each card captures the pattern, key insight and complexity, so you practise recalling <em>how</em> you solved it.</p>
      <a class="btn primary block" href="#/add">Add a problem</a>
      <a class="btn ghost block" href="#/settings">Import a backup or problem list</a>
    </section>`;
}

function hero(cards, due, session, doneToday, now) {
  if (!due.length) {
    const next = Math.min(...cards.map((c) => c.srs.due));
    const days = daysBetween(now, next);
    const when = days <= 0 ? 'later today' : days === 1 ? 'tomorrow' : `in ${days} days`;
    return `
      <section class="card">
        <div>
          <div class="flabel">All caught up</div>
          <div class="big-sub">Nothing due right now</div>
        </div>
        <div class="bar"><div style="width:100%"></div></div>
        <p class="muted small" style="margin:0">Next card is due ${when}${doneToday ? ` · ${doneToday} reviewed today` : ''}.</p>
      </section>`;
  }
  const counts = { Easy: 0, Medium: 0, Hard: 0 };
  for (const c of due) counts[c.difficulty] = (counts[c.difficulty] || 0) + 1;
  const pct = Math.round((doneToday / (doneToday + session)) * 100);
  const minutes = Math.max(1, Math.round((session * 40) / 60));
  return `
    <section class="card">
      <div class="hero-row">
        <div>
          <div class="flabel">Due for review</div>
          <div class="big">${due.length}</div>
        </div>
        <div class="diff-counts">
          <a href="#/review?difficulty=Easy"><b class="t-easy">${counts.Easy}</b> easy</a>
          <a href="#/review?difficulty=Medium"><b class="t-medium">${counts.Medium}</b> med</a>
          <a href="#/review?difficulty=Hard"><b class="t-hard">${counts.Hard}</b> hard</a>
        </div>
      </div>
      <div class="bar" role="progressbar" aria-label="Reviewed today" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><div style="width:${pct}%"></div></div>
      <a class="btn primary block" href="#/review">Start review · ~${minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`}</a>
      ${due.length > session ? `<p class="muted small center" style="margin:-6px 0 0">${session} cards this session · change in Settings</p>` : ''}
    </section>`;
}

function designSection(cards, now) {
  if (!cards.length) return '';
  const due = cards.filter((c) => isDue(c, now));
  const mastery = Math.round((cards.reduce((a, c) => a + Math.min(1, (c.srs.interval || 0) / MASTERED_DAYS), 0) / cards.length) * 100);
  const counts = ['Easy', 'Medium', 'Hard'].map((d) => [d, cards.filter((c) => c.difficulty === d).length]).filter(([, n]) => n);
  return `
    <section class="card design-hero">
      <div class="hero-row">
        <div>
          <div class="flabel">System design</div>
          <div class="big-sub">${due.length ? `${due.length} due` : 'Nothing due'} <span class="muted">· ${cards.length} design${cards.length === 1 ? '' : 's'}</span></div>
        </div>
        <div class="diff-counts">
          ${counts.map(([d, n]) => `<a href="#/review?deck=design&difficulty=${d}"><b class="t-${d.toLowerCase()}">${n}</b> ${d === 'Medium' ? 'med' : d.toLowerCase()}</a>`).join('')}
        </div>
      </div>
      <div class="bar thin" aria-label="Mastery ${mastery}%"><div style="width:${mastery}%"></div></div>
      <div class="design-actions">
        <a class="btn primary block" href="#/review?deck=design">${due.length ? 'Start design review' : 'Practise a design'}</a>
        <a class="btn ghost" href="#/library?deck=design">Browse</a>
      </div>
    </section>`;
}

function deckStats(cards, now) {
  const decks = new Map();
  for (const c of cards) {
    for (const p of c.patterns.length ? c.patterns : ['Unsorted']) {
      const d = decks.get(p) || { name: p, count: 0, due: 0, mastery: 0 };
      d.count++;
      if (isDue(c, now)) d.due++;
      d.mastery += Math.min(1, (c.srs.interval || 0) / MASTERED_DAYS);
      decks.set(p, d);
    }
  }
  return [...decks.values()]
    .map((d) => ({ ...d, mastery: Math.round((d.mastery / d.count) * 100) }))
    .sort((a, b) => b.due - a.due || b.count - a.count || a.name.localeCompare(b.name));
}

const DIFFICULTIES = ['Easy', 'Medium', 'Hard'];

function difficultySection(cards, now) {
  const tiles = DIFFICULTIES.map((name) => {
    const group = cards.filter((c) => c.difficulty === name);
    const due = group.filter((c) => isDue(c, now)).length;
    const mastery = group.length
      ? Math.round((group.reduce((a, c) => a + Math.min(1, (c.srs.interval || 0) / MASTERED_DAYS), 0) / group.length) * 100)
      : 0;
    return { name, count: group.length, due, mastery };
  }).filter((d) => d.count);
  if (!tiles.length) return '';
  return `
    <section class="stack-10">
      <div class="section-head"><h2>Review by difficulty</h2></div>
      <div class="decks decks-3">
        ${tiles.map((d) => `
          <a class="deck deck-${d.name.toLowerCase()}" href="#/review?difficulty=${d.name}">
            <span class="deck-name">${d.name}</span>
            <span class="deck-meta deck-meta-stack"><span>${d.count} card${d.count === 1 ? '' : 's'}</span><span>${d.due ? `${d.due} due` : 'practice'}</span></span>
            <span class="bar thin" aria-label="Mastery ${d.mastery}%"><span style="width:${d.mastery}%"></span></span>
          </a>`).join('')}
      </div>
    </section>`;
}

function decksSection(cards, now) {
  const all = deckStats(cards, now);
  const decks = all.slice(0, 6);
  const rest = [...all].sort((a, b) => a.name.localeCompare(b.name));
  return `
    <section class="stack-10">
      <div class="section-head">
        <h2>Review by pattern</h2>
        <a href="#/library">All</a>
      </div>
      <div class="decks">
        ${decks.map((d) => `
          <a class="deck" href="#/review?pattern=${encodeURIComponent(d.name)}">
            <span class="deck-name">${esc(d.name)}</span>
            <span class="deck-meta"><span>${d.count} card${d.count === 1 ? '' : 's'}</span><span>${d.due ? `${d.due} due` : 'practice'}</span></span>
            <span class="bar thin" aria-label="Mastery ${d.mastery}%"><span style="width:${d.mastery}%"></span></span>
          </a>`).join('')}
      </div>
      ${all.length > decks.length ? `
      <details class="all-patterns">
        <summary>All ${all.length} patterns</summary>
        <div class="pattern-list">
          ${rest.map((d) => `
            <a class="pattern-row" href="#/review?pattern=${encodeURIComponent(d.name)}">
              <span class="pattern-row-name">${esc(d.name)}</span>
              <span class="pattern-row-meta">${d.count} card${d.count === 1 ? '' : 's'}${d.due ? ` · <b>${d.due} due</b>` : ''}</span>
            </a>`).join('')}
        </div>
      </details>` : ''}
    </section>`;
}

function weakSpotNote(cards, reviews, now) {
  const byId = new Map(cards.map((c) => [c.id, c]));
  const since = now - 14 * DAY;
  const agg = new Map();
  for (const r of reviews) {
    if (r.at < since) continue;
    const c = byId.get(r.cardId);
    if (!c) continue;
    for (const p of c.patterns) {
      const a = agg.get(p) || { pattern: p, n: 0, again: 0 };
      a.n++;
      if (r.grade === 0) a.again++;
      agg.set(p, a);
    }
  }
  let worst = null;
  for (const a of agg.values()) {
    if (a.n >= 3 && a.again >= 2 && (!worst || a.again / a.n > worst.again / worst.n)) worst = a;
  }
  if (!worst) return '';
  return `
    <a class="note" href="#/review?pattern=${encodeURIComponent(worst.pattern)}">
      <span class="note-icon">${icon('clock', 18)}</span>
      <span class="note-text">
        <b>Weak spot: ${esc(worst.pattern)}</b>
        <span>${worst.again} of your last ${worst.n} ${esc(worst.pattern)} reviews were “Again”</span>
      </span>
    </a>`;
}

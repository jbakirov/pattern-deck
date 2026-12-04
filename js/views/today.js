import { getAllCards, getAllReviews } from '../db.js';
import { getSettings } from '../settings.js';
import { DAY, isDue, streakDays, startOfDay, daysBetween, MASTERED_DAYS } from '../srs.js';
import { esc, icon } from '../util.js';

export async function render(root, params, isStale) {
  const [cards, reviews] = await Promise.all([getAllCards(), getAllReviews()]);
  if (isStale()) return;

  const now = Date.now();
  const { sessionSize } = getSettings();
  const due = cards.filter((c) => isDue(c, now));
  const session = Math.min(due.length, sessionSize);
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
          <span><b class="t-easy">${counts.Easy}</b> easy</span>
          <span><b class="t-medium">${counts.Medium}</b> med</span>
          <span><b class="t-hard">${counts.Hard}</b> hard</span>
        </div>
      </div>
      <div class="bar" role="progressbar" aria-label="Reviewed today" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><div style="width:${pct}%"></div></div>
      <a class="btn primary block" href="#/review">Start review · ~${minutes} min</a>
      ${due.length > session ? `<p class="muted small center" style="margin:-6px 0 0">${session} cards this session · change in Settings</p>` : ''}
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

function decksSection(cards, now) {
  const decks = deckStats(cards, now).slice(0, 6);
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

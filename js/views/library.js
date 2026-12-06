import { getAllCards, getAllReviews } from '../db.js';
import { DAY, addDays, startOfDay, daysBetween, isDue, isMastered } from '../srs.js';
import { esc, icon, diffClass, cardLabel } from '../util.js';
import { isDesign } from '../data.js';

const FILTERS = [
  ['all', 'All'],
  ['due', 'Due soon'],
  ['struggling', 'Struggling'],
  ['hard', 'Hard'],
];
const WEEKS = 15;

export async function render(root, params, isStale) {
  const [allCards, reviews] = await Promise.all([getAllCards(), getAllReviews()]);
  if (isStale()) return;

  const now = Date.now();
  let query = '';
  let filter = 'all';
  const hasDesign = allCards.some(isDesign);
  let deck = hasDesign && params.deck === 'design' ? 'design' : 'coding';
  const deckCards = () => allCards.filter((c) => isDesign(c) === (deck === 'design'));
  const cards = allCards;

  const recent = reviews.filter((r) => r.at >= now - 30 * DAY);
  const recall = recent.length ? `${Math.round((recent.filter((r) => r.grade > 0).length / recent.length) * 100)}%` : '—';

  root.innerHTML = `
    <div class="screen">
      <h1>Library</h1>
      ${hasDesign ? `
      <div class="segmented deck-switch" role="group" aria-label="Deck">
        <button type="button" data-deck="coding" aria-pressed="${deck === 'coding'}">Coding</button>
        <button type="button" data-deck="design" aria-pressed="${deck === 'design'}">System design</button>
      </div>` : ''}
      <div class="input-icon">${icon('search', 18)}
        <input id="q" type="search" placeholder="Search title, #, pattern…" aria-label="Search problems" autocomplete="off" autocapitalize="off">
      </div>

      <div class="stats">
        <div class="stat-tile"><b>${cards.length}</b><span>cards</span></div>
        <div class="stat-tile"><b class="t-easy">${cards.filter(isMastered).length}</b><span>mastered</span></div>
        <div class="stat-tile"><b>${recall}</b><span>recall, 30 days</span></div>
      </div>

      <section class="card tight">
        <div class="section-head small">
          <b>Review activity</b><span class="muted">last ${WEEKS} weeks</span>
        </div>
        ${heatmap(reviews, now)}
      </section>

      <div class="filters" role="group" aria-label="Filter">
        ${FILTERS.map(([id, label]) => `<button type="button" data-filter="${id}" aria-pressed="${id === filter}">${label}</button>`).join('')}
      </div>

      <div class="list" id="list"></div>
    </div>`;

  const list = root.querySelector('#list');

  function matches(c) {
    if (filter === 'due' && c.srs.due > addDays(startOfDay(now), 3)) return false;
    if (filter === 'struggling' && !((c.srs.lapses || 0) >= 2 || (c.srs.ease || 2.5) < 2.0)) return false;
    if (filter === 'hard' && c.difficulty !== 'Hard') return false;
    if (!query) return true;
    const hay = `${c.number ?? ''} ${c.title} ${c.patterns.join(' ')} ${c.insight}`.toLowerCase();
    return query.split(/\s+/).every((w) => hay.includes(w));
  }

  function drawList() {
    const shown = deckCards().filter(matches).sort((a, b) => a.srs.due - b.srs.due || (a.order ?? 1e9) - (b.order ?? 1e9));
    if (!cards.length) {
      list.innerHTML = `<div class="empty-list">No cards yet. <a href="#/add">Add your first problem</a>.</div>`;
      return;
    }
    if (!shown.length) {
      list.innerHTML = `<div class="empty-list">No cards match.</div>`;
      return;
    }
    list.innerHTML = shown.map((c) => {
      const due = dueLabel(c, now);
      return `
        <a class="list-item" href="${isDesign(c) ? `#/review?card=${encodeURIComponent(c.id)}` : `#/edit/${encodeURIComponent(c.id)}`}">
          <span class="dot ${diffClass(c.difficulty)}" aria-hidden="true"></span>
          <span class="li-main">
            <span class="li-title">${esc(cardLabel(c))}</span>
            <span class="li-meta">${esc([c.patterns.join(', '), c.difficulty].filter(Boolean).join(' · '))}</span>
          </span>
          <span class="li-due${isDue(c, now) ? ' now' : ''}">${due}</span>
        </a>`;
    }).join('');
  }

  root.querySelector('.deck-switch')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-deck]');
    if (!btn) return;
    deck = btn.dataset.deck;
    root.querySelectorAll('[data-deck]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    drawList();
  });
  root.querySelector('#q').addEventListener('input', (e) => {
    query = e.target.value.trim().toLowerCase();
    drawList();
  });
  root.querySelector('.filters').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-filter]');
    if (!btn) return;
    filter = btn.dataset.filter;
    root.querySelectorAll('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    drawList();
  });
  drawList();
}

function dueLabel(card, now) {
  if (isDue(card, now)) return 'due now';
  const days = daysBetween(now, card.srs.due);
  if (days <= 0) return 'later today';
  if (days === 1) return 'tomorrow';
  if (days < 30) return `in ${days} d`;
  return `in ${Math.round(days / 30)} mo`;
}

function heatmap(reviews, now) {
  const counts = new Map();
  for (const r of reviews) {
    const d = startOfDay(r.at);
    counts.set(d, (counts.get(d) || 0) + 1);
  }
  const today = startOfDay(now);
  const weekStart = addDays(today, -new Date(today).getDay()); // Sunday of this week
  const start = addDays(weekStart, -(WEEKS - 1) * 7);
  const cells = [];
  for (let i = 0; i < WEEKS * 7; i++) {
    const day = addDays(start, i);
    if (day > today) {
      cells.push('<span class="heat future"></span>');
      continue;
    }
    const n = counts.get(day) || 0;
    const level = n === 0 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : n <= 10 ? 3 : 4;
    const label = `${new Date(day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}: ${n} review${n === 1 ? '' : 's'}`;
    cells.push(`<span class="heat l${level}" title="${label}"></span>`);
  }
  const total = [...counts.entries()].filter(([d]) => d >= start).reduce((s, [, n]) => s + n, 0);
  return `<div class="heatmap" role="img" aria-label="${total} reviews in the last ${WEEKS} weeks">${cells.join('')}</div>`;
}

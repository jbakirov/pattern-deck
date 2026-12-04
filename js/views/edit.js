import { getAllCards, putCard, deleteCard } from '../db.js';
import { blankCard, cardIdFor, loadCatalog } from '../data.js';
import { newSrs } from '../srs.js';
import { esc, icon, DIFFICULTIES, titleFromSlug, toast } from '../util.js';

const PRESET_PATTERNS = [
  'Arrays & Hashing', 'Two Pointers', 'Sliding Window', 'Stack', 'Binary Search',
  'Linked List', 'Trees', 'Tries', 'Heap', 'Backtracking', 'Graphs',
  'Dynamic Programming', 'Greedy', 'Intervals', 'Math', 'Bit Manipulation',
];

const LANGUAGES = [
  ['python', 'Python'], ['javascript', 'JavaScript'], ['typescript', 'TypeScript'], ['java', 'Java'],
  ['cpp', 'C++'], ['csharp', 'C#'], ['go', 'Go'], ['kotlin', 'Kotlin'], ['swift', 'Swift'], ['rust', 'Rust'],
];

const CONFIDENCE = [['help', 'Needed help'], ['struggled', 'Struggled'], ['solo', 'Solved solo']];

export async function render(root, params, isStale) {
  const [cards, catalog] = await Promise.all([getAllCards(), loadCatalog()]);
  if (isStale()) return;

  const isEdit = !!params.id;
  const existing = isEdit ? cards.find((c) => c.id === params.id) : null;
  if (isEdit && !existing) {
    root.innerHTML = `<div class="screen"><h1>Card not found</h1><a class="btn primary block" href="#/library">Back to Library</a></div>`;
    return;
  }

  const card = existing ? structuredClone(existing) : blankCard(null);
  const selected = new Set(card.patterns);
  const allPatterns = [...new Set([...PRESET_PATTERNS, ...cards.flatMap((c) => c.patterns), ...card.patterns])];
  let confidence = 'struggled';
  let titleWasAutoFilled = false;
  const backHref = isEdit ? '#/library' : '#/';

  root.innerHTML = `
    <form class="screen edit" novalidate>
      <header class="nav-head">
        <a class="link-btn" href="${backHref}">Cancel</a>
        <h1 class="nav-title">${isEdit ? 'Edit card' : 'New card'}</h1>
        <button type="submit" class="link-btn strong">Save</button>
      </header>

      <div class="field">
        <label for="f-ref">Problem number or link</label>
        <div class="input-icon">${icon('search', 18)}
          <input id="f-ref" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
            placeholder="e.g. 3, or paste the problem link" value="${esc(card.url || card.number || '')}">
        </div>
        <div id="lookup" class="lookup" hidden></div>
      </div>

      <div class="field">
        <label for="f-title">Title</label>
        <input id="f-title" required value="${esc(card.title)}" placeholder="Longest Substring Without Repeating Characters">
      </div>

      <div class="field">
        <span class="flabel" id="diff-label">Difficulty</span>
        <div class="segmented" role="group" aria-labelledby="diff-label" id="diff">
          ${DIFFICULTIES.map((d) => `<button type="button" data-diff="${d}" aria-pressed="${card.difficulty === d}">${d}</button>`).join('')}
        </div>
      </div>

      <div class="field">
        <span class="flabel" id="pat-label">Pattern</span>
        <div class="chips" id="patterns" role="group" aria-labelledby="pat-label"></div>
        <div class="add-pattern">
          <input id="f-newpat" placeholder="Add another pattern" aria-label="New pattern name" autocomplete="off">
          <button type="button" class="btn secondary small" id="addpat">Add</button>
        </div>
      </div>

      <div class="field">
        <label for="f-statement">Problem in a sentence <span class="opt">(optional)</span></label>
        <textarea id="f-statement" rows="2" placeholder="Given a string s, find the length of the longest substring without repeating characters.">${esc(card.statement)}</textarea>
      </div>

      <div class="field">
        <label for="f-example">Example <span class="opt">(optional)</span></label>
        <input id="f-example" class="mono" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(card.example)}" placeholder='s = "abcabcbb" → 3'>
      </div>

      <div class="field">
        <label for="f-insight">Key insight — one or two sentences</label>
        <textarea id="f-insight" rows="3" placeholder="Grow the right edge; on a repeat, jump left past the char’s last seen index.">${esc(card.insight)}</textarea>
      </div>

      <div class="field">
        <div class="label-row">
          <label for="f-code">Solution <span class="opt">(optional)</span></label>
          <select id="f-lang" aria-label="Language">
            ${LANGUAGES.map(([v, l]) => `<option value="${v}"${card.language === v ? ' selected' : ''}>${l}</option>`).join('')}
          </select>
        </div>
        <textarea id="f-code" class="mono code-input" rows="7" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Paste your solution">${esc(card.code)}</textarea>
      </div>

      <div class="grid2">
        <div class="field">
          <label for="f-time">Time</label>
          <input id="f-time" class="mono" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(card.time)}" placeholder="O(n)">
        </div>
        <div class="field">
          <label for="f-space">Space</label>
          <input id="f-space" class="mono" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(card.space)}" placeholder="O(1)">
        </div>
      </div>

      <div class="field">
        <label for="f-gotcha">My gotcha <span class="opt">(optional)</span></label>
        <input id="f-gotcha" value="${esc(card.gotcha)}" placeholder="The mistake you made, or almost made">
      </div>

      ${isEdit ? '' : `
      <div class="field">
        <span class="flabel" id="conf-label">How hard was it to solve?</span>
        <div class="segmented" role="group" aria-labelledby="conf-label" id="confidence">
          ${CONFIDENCE.map(([v, l]) => `<button type="button" data-conf="${v}" aria-pressed="${v === confidence}">${l}</button>`).join('')}
        </div>
        <span class="muted small">Sets when you first see this card: harder means sooner.</span>
      </div>`}

      <button type="submit" class="btn primary block">Save card</button>
      ${isEdit ? `<button type="button" class="btn danger block" id="delete">Delete card</button>` : ''}
    </form>`;

  const $ = (sel) => root.querySelector(sel);
  const form = $('form');

  // ---- Patterns ----
  function drawPatterns() {
    $('#patterns').innerHTML = allPatterns.map((p) =>
      `<button type="button" class="chip" data-pattern="${esc(p)}" aria-pressed="${selected.has(p)}">${esc(p)}</button>`
    ).join('');
  }
  drawPatterns();
  $('#patterns').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pattern]');
    if (!btn) return;
    const p = btn.dataset.pattern;
    selected.has(p) ? selected.delete(p) : selected.add(p);
    btn.setAttribute('aria-pressed', String(selected.has(p)));
  });
  const addPattern = () => {
    const name = $('#f-newpat').value.trim();
    if (!name) return;
    if (!allPatterns.includes(name)) allPatterns.push(name);
    selected.add(name);
    $('#f-newpat').value = '';
    drawPatterns();
  };
  $('#addpat').addEventListener('click', addPattern);
  $('#f-newpat').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addPattern(); }
  });

  // ---- Segmented controls ----
  function bindSegmented(container, attr, onPick) {
    container?.addEventListener('click', (e) => {
      const btn = e.target.closest(`[${attr}]`);
      if (!btn) return;
      container.querySelectorAll(`[${attr}]`).forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      onPick(btn.getAttribute(attr));
    });
  }
  bindSegmented($('#diff'), 'data-diff', (d) => { card.difficulty = d; });
  bindSegmented($('#confidence'), 'data-conf', (c) => { confidence = c; });
  const setDifficulty = (d) => {
    card.difficulty = d;
    $('#diff').querySelectorAll('[data-diff]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.diff === d)));
  };

  // ---- Number / link lookup ----
  const lookup = $('#lookup');
  function showLookup(kind, html) {
    lookup.hidden = false;
    lookup.className = `lookup ${kind}`;
    lookup.innerHTML = html;
  }
  function parseRef(value) {
    const v = value.trim();
    if (/^https?:\/\//i.test(v)) {
      const link = v.match(/\/problems\/([a-z0-9-]+)/i);
      return { url: v, slug: link ? link[1].toLowerCase() : '' };
    }
    const num = v.match(/^#?(\d{1,5})$/);
    if (num) return { number: Number(num[1]) };
    return null;
  }
  function onRefInput() {
    const ref = parseRef($('#f-ref').value);
    if (!ref) {
      lookup.hidden = true;
      if (!$('#f-ref').value.trim()) { card.number = null; card.slug = ''; card.url = ''; }
      return;
    }
    if (ref.url) card.url = ref.url;
    const hit = ref.url
      ? (ref.slug ? catalog.find((p) => p.slug === ref.slug) || { slug: ref.slug, title: titleFromSlug(ref.slug) } : null)
      : catalog.find((p) => Number(p.number) === ref.number);

    card.number = hit?.number ? Number(hit.number) : ref.number ?? null;
    card.slug = hit?.slug || '';

    if (hit?.title && (!$('#f-title').value.trim() || titleWasAutoFilled)) {
      $('#f-title').value = hit.title;
      titleWasAutoFilled = true;
    }
    if (hit?.difficulty) setDifficulty(hit.difficulty);

    const dupId = card.number ? `p-${card.number}` : card.slug ? `slug-${card.slug}` : null;
    if (!isEdit && dupId && cards.some((c) => c.id === dupId)) {
      showLookup('warn', `${icon('warn', 16)}<span class="grow">Already in your library</span><a href="#/edit/${encodeURIComponent(dupId)}">Open</a>`);
    } else if (hit?.title) {
      showLookup('ok', `${icon('check', 16)}<span class="grow">${esc(hit.title)}</span>${hit.difficulty ? `<span class="t-${hit.difficulty.toLowerCase()} small"><b>${esc(hit.difficulty)}</b></span>` : ''}`);
    } else {
      showLookup('info', `<span class="grow">${ref.url ? 'Link saved' : `#${ref.number}`}: type the title below</span>`);
    }
  }
  $('#f-ref').addEventListener('input', onRefInput);
  $('#f-title').addEventListener('input', () => { titleWasAutoFilled = false; });

  // ---- Save / delete ----
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = $('#f-title').value.trim();
    if (!title) {
      toast('Add a title first');
      $('#f-title').focus();
      return;
    }
    const value = (id) => $(id).value.trim();
    Object.assign(card, {
      title,
      patterns: allPatterns.filter((p) => selected.has(p)),
      statement: value('#f-statement'),
      example: value('#f-example'),
      insight: value('#f-insight'),
      code: $('#f-code').value.replace(/\s+$/, ''),
      language: $('#f-lang').value,
      time: value('#f-time'),
      space: value('#f-space'),
      gotcha: value('#f-gotcha'),
      updatedAt: Date.now(),
    });

    if (!isEdit) {
      card.id = cardIdFor(card);
      const prev = cards.find((c) => c.id === card.id);
      if (prev && !confirm('This problem is already in your library. Replace it? Its review history is kept.')) return;
      card.srs = prev?.srs || newSrs(confidence);
      card.createdAt = prev?.createdAt || Date.now();
    }

    try {
      await putCard(card);
    } catch (err) {
      toast(`Could not save: ${err.message}`);
      return;
    }
    toast(isEdit ? 'Card updated' : 'Card added');
    location.hash = backHref;
  });

  $('#delete')?.addEventListener('click', async () => {
    if (!confirm(`Delete “${card.title}” and its review history?`)) return;
    await deleteCard(card.id);
    toast('Card deleted');
    location.hash = '#/library';
  });

  if (!isEdit) $('#f-ref').focus({ preventScroll: true });
}

import { getAllCards, putCard, deleteCard } from '../db.js';
import { blankCard, blankSolution, cardIdFor, getSolutions, loadCatalog, SOLUTION_LABELS } from '../data.js';
import { newSrs } from '../srs.js';
import { esc, icon, DIFFICULTIES, LANGUAGES, titleFromSlug, toast } from '../util.js';

const PRESET_PATTERNS = [
  'Arrays & Hashing', 'Two Pointers', 'Sliding Window', 'Stack', 'Binary Search',
  'Linked List', 'Trees', 'Tries', 'Heap', 'Backtracking', 'Graphs',
  'Dynamic Programming', 'Greedy', 'Intervals', 'Math', 'Bit Manipulation',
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
  const solutions = getSolutions(card).map((s) => ({ ...s }));
  if (!solutions.length) solutions.push(blankSolution('Brute force'));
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
        <label for="f-signature">Method signature <span class="opt">(optional)</span></label>
        <textarea id="f-signature" class="mono" rows="3" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="class Solution {&#10;    public int lengthOfLongestSubstring(String s) { }&#10;}">${esc(card.signature || '')}</textarea>
      </div>

      <div class="field">
        <label for="f-constraints">Constraints <span class="opt">(optional, one per line)</span></label>
        <textarea id="f-constraints" rows="3" placeholder="0 ≤ s.length ≤ 5 · 10⁴">${esc(card.constraints || '')}</textarea>
      </div>

      <div class="field">
        <label for="f-insight">Key insight — one or two sentences</label>
        <textarea id="f-insight" rows="3" placeholder="Grow the right edge; on a repeat, jump left past the char’s last seen index.">${esc(card.insight)}</textarea>
      </div>

      <div class="field">
        <div class="label-row">
          <span class="flabel">Solutions</span>
          <span class="muted small">brute force → optimized</span>
        </div>
        <div id="solutions" class="stack-10"></div>
        <datalist id="sol-labels">${SOLUTION_LABELS.map((l) => `<option value="${l}"></option>`).join('')}</datalist>
        <button type="button" class="btn secondary block" id="add-sol">${icon('plus', 18)}Add another solution</button>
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

  // ---- Solutions ----
  const NO_AUTOCORRECT = 'autocapitalize="off" autocorrect="off" spellcheck="false"';
  function drawSolutions() {
    $('#solutions').innerHTML = solutions.map((s, i) => `
      <fieldset class="sol-edit" data-i="${i}">
        <legend class="visually-hidden">Solution ${i + 1}</legend>
        <div class="sol-edit-head">
          <input data-f="label" list="sol-labels" value="${esc(s.label)}" aria-label="Solution ${i + 1} name" placeholder="Brute force">
          <select data-f="language" aria-label="Solution ${i + 1} language">
            ${LANGUAGES.map(([v, l]) => `<option value="${v}"${s.language === v ? ' selected' : ''}>${l}</option>`).join('')}
          </select>
          ${solutions.length > 1 ? `<button type="button" class="icon-btn" data-remove aria-label="Remove solution ${i + 1}">${icon('close', 16)}</button>` : ''}
        </div>
        <textarea data-f="code" class="mono code-input" rows="8" ${NO_AUTOCORRECT} aria-label="Solution ${i + 1} code" placeholder="Paste the code">${esc(s.code)}</textarea>
        <div class="grid2">
          <input data-f="time" class="mono" ${NO_AUTOCORRECT} value="${esc(s.time)}" aria-label="Solution ${i + 1} time complexity" placeholder="Time: O(n)">
          <input data-f="space" class="mono" ${NO_AUTOCORRECT} value="${esc(s.space)}" aria-label="Solution ${i + 1} space complexity" placeholder="Space: O(1)">
        </div>
        <textarea data-f="explanation" rows="2" aria-label="Solution ${i + 1} explanation" placeholder="How it works, in a sentence or two">${esc(s.explanation)}</textarea>
        <textarea data-f="timeWhy" rows="2" aria-label="Solution ${i + 1} why this time" placeholder="Why this time, e.g. each index enters and leaves the window once">${esc(s.timeWhy)}</textarea>
        <textarea data-f="spaceWhy" rows="2" aria-label="Solution ${i + 1} why this space" placeholder="Why this space, e.g. the map holds at most k characters">${esc(s.spaceWhy)}</textarea>
      </fieldset>`).join('');
  }
  drawSolutions();
  $('#solutions').addEventListener('input', (e) => {
    const field = e.target.dataset.f;
    const box = e.target.closest('[data-i]');
    if (field && box) solutions[Number(box.dataset.i)][field] = e.target.value;
  });
  $('#solutions').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove]');
    if (!btn) return;
    const i = Number(btn.closest('[data-i]').dataset.i);
    const s = solutions[i];
    if ((s.code.trim() || s.explanation.trim()) && !confirm(`Remove “${s.label || 'this solution'}”?`)) return;
    solutions.splice(i, 1);
    drawSolutions();
  });
  $('#add-sol').addEventListener('click', () => {
    const used = new Set(solutions.map((s) => s.label));
    solutions.push(blankSolution(SOLUTION_LABELS.find((l) => !used.has(l)) || 'Alternative'));
    drawSolutions();
    $('#solutions').lastElementChild.querySelector('[data-f="code"]').focus();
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
      signature: $('#f-signature').value.replace(/\s+$/, ''),
      constraints: value('#f-constraints'),
      insight: value('#f-insight'),
      solutions: solutions
        .map((s) => ({
          ...s,
          label: s.label.trim() || 'Solution',
          code: s.code.replace(/\s+$/, ''),
          time: s.time.trim(),
          space: s.space.trim(),
          explanation: s.explanation.trim(),
          timeWhy: (s.timeWhy || '').trim(),
          spaceWhy: (s.spaceWhy || '').trim(),
        }))
        .filter((s) => s.code || s.explanation || s.time || s.space),
      code: '', // older single-solution fields, now kept in solutions
      time: '',
      space: '',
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

import { getAllCards, saveReview } from '../db.js';
import { getSettings, setSettings } from '../settings.js';
import { isDesign, getSolutions } from '../data.js';
import { GRADES, applyGrade, nextInterval, formatInterval, isDue } from '../srs.js';
import { esc, icon, diffClass, renderCode, langName, haptic, toast, shuffle, mdLite, inlineMd } from '../util.js';

export async function render(root, params, isStale) {
  const cards = await getAllCards();
  if (isStale()) return;

  const settings = getSettings();
  const now = Date.now();
  const pattern = params.pattern;
  const difficulty = params.difficulty;
  const designDeck = params.deck === 'design';
  const inDeck = (c) => isDesign(c) === designDeck;
  const inPattern = (c) => !pattern
    || (pattern === 'Unsorted' ? c.patterns.length === 0 : c.patterns.includes(pattern));
  const inDifficulty = (c) => !difficulty || c.difficulty === difficulty;
  const single = params.card ? cards.find((c) => c.id === params.card) : null;
  const filterLabel = single ? single.title : [designDeck ? 'System design' : '', pattern, difficulty].filter(Boolean).join(' · ');

  const pool = single ? [single] : cards.filter((c) => inDeck(c) && inPattern(c) && inDifficulty(c));
  const chipBase = pattern ? `#/review?${designDeck ? 'deck=design&' : ''}pattern=${encodeURIComponent(pattern)}` : designDeck ? '#/review?deck=design' : '';
  const diffChips = chipBase && !single ? difficultyChips(cards.filter((c) => inDeck(c) && inPattern(c)), chipBase, difficulty, now) : '';
  // Cards due at the same time (e.g. just imported) keep their curated order, easy → hard.
  let queue = pool.filter((c) => isDue(c, now)).sort((a, b) => a.srs.due - b.srs.due || (a.order ?? 1e9) - (b.order ?? 1e9));
  let practice = false;
  if (!queue.length && filterLabel) {
    // Nothing due in this group: practise all of it in random order.
    queue = shuffle(pool);
    practice = true;
  }
  if (settings.sessionSize > 0) queue = queue.slice(0, settings.sessionSize);

  let total = queue.length;
  let done = 0;
  let flipped = false;
  let hint = false;
  let busy = false;
  let solIndex = null; // which solution tab is open; null = the last (most optimized)
  let lastGrade = null; // { g, when } of the card just graded, shown briefly over the next one
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let sizeWatch = null; // ResizeObserver for the current card

  // A front side taller than the card scrolls (touch-action: pan-y); one that fits keeps
  // swipe-up-to-flip. Content can grow after drawing (slide-in, pictures, the hint), so this
  // is re-checked whenever the card or anything in it changes size.
  function watchScrollable(el) {
    sizeWatch?.disconnect();
    sizeWatch = null;
    if (!el || flipped) return;
    const check = () => el.classList.toggle('scrollable', el.scrollHeight > el.clientHeight + 2);
    check();
    if ('ResizeObserver' in window) {
      sizeWatch = new ResizeObserver(check);
      sizeWatch.observe(el);
      for (const child of el.children) sizeWatch.observe(child);
    }
    el.querySelectorAll('img').forEach((img) => img.addEventListener('load', check, { once: true }));
    requestAnimationFrame(check);
    setTimeout(check, 400);
  }
  const tally = [0, 0, 0, 0];

  const onKey = (e) => {
    if (e.target.closest?.('input, textarea, select')) return;
    if (e.key === 'Escape') { location.hash = '#/'; return; }
    if (!queue.length) return;
    if (!flipped && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); flip(); }
    else if (!flipped && e.key.toLowerCase() === 'h') { hint = true; draw(); }
    else if (flipped && /^[1-4]$/.test(e.key)) grade(Number(e.key) - 1);
  };
  document.addEventListener('keydown', onKey);
  draw();
  return () => {
    document.removeEventListener('keydown', onKey);
    sizeWatch?.disconnect();
  };

  function draw(animate = false, entering = false) {
    if (!queue.length) return drawDone();
    const c = queue[0];
    const pill = lastGrade
      ? `<div class="grade-pill grade-${GRADES[lastGrade.g].key}" role="status">${GRADES[lastGrade.g].label} · ${esc(lastGrade.when)}</div>`
      : '';
    lastGrade = null;
    const pct = Math.round((done / total) * 100);
    root.innerHTML = `
      <div class="review">
        <div class="review-head">
          <a class="icon-btn" href="#/" aria-label="Close review">${icon('close', 18)}</a>
          <div class="bar" role="progressbar" aria-label="Session progress" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><div style="width:${pct}%"></div></div>
          <span class="mono muted small">${Math.min(done + 1, total)}/${total}</span>
        </div>
        ${diffChips}
        ${practice ? `<div class="practice-note">Practice · ${esc(filterLabel)} · nothing due, grading still updates the schedule</div>` : ''}
        <div class="card-stage">
        ${pill}
        <article class="flashcard${flipped ? ' is-back' : ''}${entering ? ' card-enter' : animate ? ' flip-in' : ''}" aria-live="polite">
          ${isDesign(c) ? (flipped ? designBack(c) : designFront(c)) : flipped ? back(c) : front(c)}
        </article>
        </div>
        <div class="review-foot">${flipped ? gradeBar(c) : frontBar()}</div>
      </div>`;
    bind();
  }

  function front(c) {
    return `
      <div class="fc-top">
        <span class="mono muted small">${c.number ? `Problem #${c.number}` : 'Problem'}</span>
        <span class="tag ${diffClass(c.difficulty)}">${esc(c.difficulty)}</span>
      </div>
      <h1 class="fc-title">${esc(c.title)}</h1>
      ${c.statement ? `<p class="fc-statement">${esc(c.statement)}</p>` : ''}
      ${(c.figures || []).map((src) => `<img class="fc-img" src="${esc(src)}" alt="Illustration for ${esc(c.title)}" loading="lazy">`).join('')}
      ${c.examples?.length ? examplesBlock(c) : c.example ? `<div class="code-chip mono">${esc(c.example)}</div>` : ''}
      ${c.signature ? `<section class="stack-6 fc-signature"><div class="label">Signature</div>${renderCode(c.signature, { wrap: settings.wrapCode })}</section>` : ''}
      ${c.constraints ? `<section class="stack-6"><div class="label">Constraints</div><ul class="constraints">${c.constraints.split('\n').filter((l) => l.trim()).map((l) => `<li>${esc(l)}</li>`).join('')}</ul></section>` : ''}
      ${hint ? `<div class="hint-box">${icon('bulb', 18)}<span>Pattern: <b>${esc(c.patterns.join(', ') || 'not set')}</b></span></div>` : ''}
      <div class="recall">
        <div class="label">Recall before you flip</div>
        <ul>
          <li>Which pattern?</li>
          <li>What’s the key insight?</li>
          <li>Time &amp; space complexity?</li>
        </ul>
      </div>`;
  }

  // ---- system design cards
  function designFront(c) {
    return `
      <div class="fc-top">
        <span class="mono muted small">System design</span>
        <span class="tag ${diffClass(c.difficulty)}">${esc(c.difficulty)}</span>
      </div>
      <h1 class="fc-title">${esc(c.title)}</h1>
      ${c.statement ? `<div class="fc-statement md">${mdLite(c.statement)}</div>` : ''}
      ${hint ? `<div class="hint-box">${icon('bulb', 18)}<span>Topics: <b>${esc(c.patterns.join(', ') || 'not set')}</b></span></div>` : ''}
      <div class="recall">
        <div class="label">Walk through it before you flip</div>
        <ul>
          <li>Requirements and scale: what must it do, how big, how fast?</li>
          <li>API and data model</li>
          <li>High-level components and the request path</li>
          <li>Bottlenecks, failure modes, and the key trade-offs</li>
        </ul>
      </div>`;
  }

  function designBack(c) {
    const d = c.design || {};
    const n = (x) => (x?.length || 0);
    const meta = (s) => [n(s.options) && `${n(s.options)} option${n(s.options) > 1 ? 's' : ''}`, n(s.followUps) && `${n(s.followUps)} follow-up${n(s.followUps) > 1 ? 's' : ''}`].filter(Boolean).join(' · ');
    const sec = (title, inner, sub = '') => `
      <details class="sd-sec">
        <summary><span class="sd-sec-title">${esc(title)}</span>${sub ? `<span class="sd-sec-meta">${esc(sub)}</span>` : ''}</summary>
        <div class="sd-sec-body md">${inner}</div>
      </details>`;
    const list = (items) => `<ul class="md-list">${items.map((x) => `<li>${inlineMd(x)}</li>`).join('')}</ul>`;
    return `
      <div class="fc-top">
        <span class="fc-mini">System design · ${esc(c.title)}</span>
        <button type="button" class="link-btn" data-act="unflip">Flip back</button>
      </div>
      ${c.patterns.length ? `<div class="chips">${c.patterns.map((p, i) => `<span class="chip${i === 0 ? ' chip-accent' : ''}">${esc(p)}</span>`).join('')}</div>` : ''}
      ${d.summary ? `<section class="stack-6"><div class="label">The design in one paragraph</div><div class="md">${mdLite(d.summary)}</div></section>` : ''}
      ${n(d.keyDecisions) ? `
        <section class="stack-6">
          <div class="label">Key decisions</div>
          <ol class="sd-decisions">${d.keyDecisions.map((k) => `<li><b>${inlineMd(k.title)}</b><div class="md">${mdLite(k.why)}</div></li>`).join('')}</ol>
        </section>` : ''}
      <div class="sd-toolbar">
        <span class="label">Walkthrough</span>
        <button type="button" class="link-btn small" data-act="expand-all">Expand all</button>
      </div>
      <div class="sd-walk">
        ${n(d.functional) || n(d.nonFunctional) ? sec('Requirements', `
          ${n(d.functional) ? `<div class="sd-h">Functional</div>${list(d.functional)}` : ''}
          ${n(d.nonFunctional) ? `<div class="sd-h">Non-functional</div>${list(d.nonFunctional)}` : ''}`) : ''}
        ${n(d.estimates) ? sec('Back-of-the-envelope estimates', list(d.estimates)) : ''}
        ${n(d.flow) ? sec('High-level architecture', `<ol class="sd-flow">${d.flow.map((f) => `<li>${inlineMd(f)}</li>`).join('')}</ol>`) : ''}
        ${(d.sections || []).map((s) => sec(s.title, `
          ${s.body ? mdLite(s.body) : ''}
          ${s.options.map((o) => `
            <div class="sd-opt">
              <div class="sd-opt-name">${inlineMd(o.name)}</div>
              ${o.summary ? `<div class="md">${mdLite(o.summary)}</div>` : ''}
              ${o.pros.length ? `<ul class="sd-pros">${o.pros.map((p, k) => `<li>${inlineMd(p)}${o.prosWhy[k] ? `<span class="sd-why">${inlineMd(o.prosWhy[k])}</span>` : ''}</li>`).join('')}</ul>` : ''}
              ${o.cons.length ? `<ul class="sd-cons">${o.cons.map((p, k) => `<li>${inlineMd(p)}${o.consWhy[k] ? `<span class="sd-why">${inlineMd(o.consWhy[k])}</span>` : ''}</li>`).join('')}</ul>` : ''}
              ${o.tradeoff ? `<p class="sd-tradeoff"><b>Trade-off</b> ${inlineMd(o.tradeoff)}</p>` : ''}
            </div>`).join('')}
          ${s.choice ? `<div class="sd-choice"><div class="sd-h">What we choose and why</div>${mdLite(s.choice)}</div>` : ''}
          ${s.followUps.length ? `
            <div class="sd-h">Follow-ups</div>
            ${s.followUps.map((f) => `
              <details class="followup">
                <summary>${inlineMd(f.question)}</summary>
                <div class="followup-body md">${mdLite(f.answer)}</div>
              </details>`).join('')}` : ''}`, meta(s))).join('')}
        ${n(d.tech) ? sec('Technology choices', d.tech.map((t) => `
          <div class="sd-tech">
            <div class="sd-tech-head"><span class="sd-tech-comp">${inlineMd(t.component)}</span><b>${inlineMd(t.choice)}</b></div>
            ${t.why ? mdLite(t.why) : ''}
            ${t.alternatives ? `<p class="muted small">Alternatives: ${inlineMd(t.alternatives)}</p>` : ''}
          </div>`).join(''), `${d.tech.length} components`) : ''}
        ${n(d.pitfalls) ? sec('Common mistakes', list(d.pitfalls)) : ''}
      </div>`;
  }

  function back(c) {
    return `
      <div class="fc-top">
        <span class="fc-mini">${c.number ? `#${c.number} · ` : ''}${esc(c.title)}</span>
        <button type="button" class="link-btn" data-act="unflip">Flip back</button>
      </div>
      ${c.patterns.length ? `<div class="chips">${c.patterns.map((p, i) => `<span class="chip${i === 0 ? ' chip-accent' : ''}">${esc(p)}</span>`).join('')}</div>` : ''}
      <section class="stack-6">
        <div class="label">Key insight</div>
        <p class="insight">${c.insight ? esc(c.insight) : '<span class="muted">No insight written yet. Add one with Edit card.</span>'}</p>
      </section>
      ${solutionsHTML(c)}
      ${followUpsHTML(c)}
      ${c.gotcha ? `<div class="gotcha">${icon('warn', 16)}<span><b>My gotcha:</b> ${esc(c.gotcha)}</span></div>` : ''}
      <div class="fc-links">
        ${c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener">Open problem</a> · ` : ''}<a href="#/edit/${encodeURIComponent(c.id)}">Edit card</a>
      </div>`;
  }

  function solutionsHTML(c) {
    const sols = getSolutions(c);
    if (!sols.length) return '';
    const i = Math.min(solIndex ?? sols.length - 1, sols.length - 1);
    return `
      <section class="solutions">
        ${sols.length > 1
          ? `<div class="segmented sol-tabs" role="tablist" aria-label="Solutions">${sols.map((s, k) =>
            `<button type="button" role="tab" data-sol="${k}" aria-selected="${k === i}" aria-pressed="${k === i}">${esc(s.label)}</button>`).join('')}</div>`
          : `<div class="label">${esc(sols[0].label === 'Solution' ? 'Solution' : sols[0].label)}</div>`}
        <div class="sol-body" role="tabpanel">${solutionBody(sols[i])}</div>
      </section>`;
  }

  // follow-up questions, collapsed so they don't take space until opened
  function followUpsHTML(c) {
    const items = c.followUps || [];
    if (!items.length) return '';
    const sols = getSolutions(c);
    return `
      <section class="stack-6 followups">
        <div class="label">Follow-up${items.length > 1 ? 's' : ''}</div>
        ${items.map((f) => {
          const tabIndex = f.tab ? sols.findIndex((s) => s.label === f.tab) : -1;
          return `
          <details class="followup">
            <summary>${esc(f.question)}</summary>
            <div class="followup-body">
              <p>${esc(f.answer)}</p>
              ${complexity(f)}
              ${f.code && settings.showCode ? renderCode(f.code, { wrap: settings.wrapCode }) : ''}
              ${tabIndex >= 0 && sols.length > 1 ? `<button type="button" class="link-btn small" data-show-sol="${tabIndex}">Show the ${esc(f.tab)} solution ↑</button>` : ''}
              ${tabIndex >= 0 && sols.length === 1 ? `<p class="muted small">The solution above already does this.</p>` : ''}
            </div>
          </details>`;
        }).join('')}
      </section>`;
  }

  /** Time and space, each with the reason when the card has one. */
  function complexity(x) {
    if (!x.time && !x.space) return '';
    if (!x.timeWhy && !x.spaceWhy) {
      return `
        <div class="grid2">
          <div class="stat"><span>Time</span><span class="mono">${esc(x.time || '—')}</span></div>
          <div class="stat"><span>Space</span><span class="mono">${esc(x.space || '—')}</span></div>
        </div>`;
    }
    const row = (name, value, why) => `
      <div class="cx-row">
        <div class="cx-head"><span>${name}</span><span class="mono">${esc(value || '—')}</span></div>
        ${why ? `<p class="cx-why">${esc(why)}</p>` : ''}
      </div>`;
    return `<div class="cx">${row('Time', x.time, x.timeWhy)}${row('Space', x.space, x.spaceWhy)}</div>`;
  }

  function solutionBody(s) {
    const source = s.source && s.source !== 'mine' ? ` · ${esc(s.source)}` : '';
    return `
      ${s.explanation ? `<p class="sol-why">${esc(s.explanation)}</p>` : ''}
      ${complexity(s)}
      ${settings.showCode && s.code ? `
        <div class="code-head">
          <span class="muted small">${esc(langName(s.language))}${source}</span>
          <button type="button" class="link-btn small" data-act="wrap" aria-pressed="${settings.wrapCode}">${settings.wrapCode ? 'Wrap: on' : 'Wrap: off'}</button>
        </div>
        ${renderCode(s.code, { wrap: settings.wrapCode })}` : ''}`;
  }

  function frontBar() {
    return `
      <div class="row">
        <button type="button" class="btn secondary" data-act="hint"${hint ? ' disabled' : ''}>${icon('bulb', 18)}Hint</button>
        <button type="button" class="btn primary grow" data-act="flip">Show answer</button>
      </div>
      <p class="muted small center">Tap to see the answer<span class="swipe-tip">Know it? Swipe → Easy · ← Again</span></p>`;
  }

  function gradeBar(c) {
    return `
      <p class="muted small center">How well did you recall it? <span class="swipe-tip">Swipe ← Again · Good →</span></p>
      <div class="grades">
        ${GRADES.map((g) => `
          <button type="button" class="grade grade-${g.key}" data-grade="${g.id}">
            <span>${g.label}</span><small>${formatInterval(nextInterval(c.srs, g.id))}</small>
          </button>`).join('')}
      </div>`;
  }

  function drawDone() {
    root.innerHTML = `
      <div class="screen done">
        <div class="done-icon">${icon('check', 36)}</div>
        <h1>${total ? 'Session complete' : 'Nothing due'}</h1>
        <p class="muted">${total
          ? `You reviewed ${done} card${done === 1 ? '' : 's'}.`
          : designDeck
            ? 'No system design cards are due. Import the system design file in Settings, or practise one from the Library.'
            : 'No cards are due right now. Come back later, or practise a pattern or difficulty from Today.'}</p>
        ${total ? `<div class="tally">${GRADES.map((g) => `<div class="tally-item grade-${g.key}"><b>${tally[g.id]}</b><span>${g.label}</span></div>`).join('')}</div>` : ''}
        <a class="btn primary block" href="#/">Back to Today</a>
      </div>`;
  }

  function bind() {
    root.querySelector('[data-act="hint"]')?.addEventListener('click', () => { hint = true; draw(); });
    root.querySelector('[data-act="flip"]')?.addEventListener('click', flip);
    root.querySelector('[data-act="unflip"]')?.addEventListener('click', () => { flipped = false; draw(true); });
    root.querySelectorAll('[data-grade]').forEach((b) => b.addEventListener('click', () => grade(Number(b.dataset.grade))));
    root.querySelector('[data-act="expand-all"]')?.addEventListener('click', (e) => {
      const secs = [...root.querySelectorAll('.sd-sec')];
      const open = !secs.every((d) => d.open);
      secs.forEach((d) => { d.open = open; });
      e.currentTarget.textContent = open ? 'Collapse all' : 'Expand all';
    });
    root.querySelectorAll('[data-show-sol]').forEach((b) => b.addEventListener('click', () => {
      const tab = root.querySelector(`[data-sol="${b.dataset.showSol}"]`);
      tab?.click();
      root.querySelector('.solutions')?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    }));
    root.querySelector('.solutions')?.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-sol]');
      const wrap = e.target.closest('[data-act="wrap"]');
      if (!tab && !wrap) return;
      const sols = getSolutions(queue[0]);
      if (tab) {
        solIndex = Number(tab.dataset.sol);
        root.querySelectorAll('[data-sol]').forEach((b) => {
          const on = b === tab;
          b.setAttribute('aria-selected', String(on));
          b.setAttribute('aria-pressed', String(on));
        });
      } else {
        settings.wrapCode = !settings.wrapCode;
        setSettings({ wrapCode: settings.wrapCode });
      }
      const i = Math.min(solIndex ?? sols.length - 1, sols.length - 1);
      root.querySelector('.sol-body').innerHTML = solutionBody(sols[i]);
    });
    const cardEl = root.querySelector('.flashcard');
    watchScrollable(cardEl);
    attachGestures(cardEl);
  }

  function flip() {
    flipped = true;
    haptic();
    draw(true);
  }

  async function grade(g, fromSwipe = false) {
    if (busy || !queue.length) return;
    busy = true;
    haptic();
    const card = queue[0];
    const when = formatInterval(nextInterval(card.srs, g));
    await flyOut(g, fromSwipe);
    const at = Date.now();
    const updated = { ...card, srs: applyGrade(card.srs, g, at) };
    try {
      await saveReview(updated, { cardId: card.id, grade: g, at, interval: updated.srs.interval });
    } catch (e) {
      busy = false;
      toast(`Could not save: ${e.message}`);
      return;
    }
    if (isStale()) return;
    tally[g]++;
    done++;
    queue.shift();
    if (g === 0) {
      // Show it again at the end of this session.
      queue.push(updated);
      total++;
    }
    flipped = false;
    hint = false;
    solIndex = null;
    busy = false;
    lastGrade = { g, when };
    draw(false, !reduceMotion);
  }

  // The graded card leaves the screen: left for Again, right for the others.
  function flyOut(g, fromSwipe) {
    const el = root.querySelector('.flashcard');
    if (!el || reduceMotion) return Promise.resolve();
    const dir = g === 0 ? -1 : 1;
    el.dataset.swipe = g === 0 ? 'again' : g === 3 ? 'easy' : 'good';
    if (!fromSwipe) el.style.transform = 'none';
    void el.offsetWidth; // start from where the card is now
    el.classList.add('fly-out');
    el.style.transform = `translateX(${dir * 120}vw) rotate(${dir * 14}deg)`;
    el.style.opacity = '0';
    return new Promise((resolve) => setTimeout(resolve, 240));
  }

  // Front: tap or swipe up to flip. Back: swipe right = Good, left = Again.
  function attachGestures(el) {
    if (!el) return;
    let sx = 0, sy = 0, dx = 0, dy = 0, tracking = false, startScroll = 0;
    let axis = null; // 'x' = sideways swipe to grade (front or back), 'y' = scroll / swipe up to flip
    const reset = () => {
      tracking = false;
      axis = null;
      el.classList.remove('dragging');
      el.style.transform = '';
      delete el.dataset.swipe;
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target.closest('a, button, .code, input, textarea, summary, details')) return;
      tracking = true;
      axis = null;
      sx = e.clientX; sy = e.clientY; dx = 0; dy = 0;
      startScroll = el.scrollTop;
      el.classList.add('dragging');
    });
    el.addEventListener('pointermove', (e) => {
      if (!tracking) return;
      dx = e.clientX - sx;
      dy = e.clientY - sy;
      // lock to one direction after the first few pixels, so a scroll never grades
      if (!axis && Math.hypot(dx, dy) > 10) axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
      if (axis === 'x') {
        el.style.transform = `translateX(${dx * 0.6}px) rotate(${dx * 0.02}deg)`;
        el.dataset.swipe = dx > 60 ? (flipped ? 'good' : 'easy') : dx < -60 ? 'again' : '';
      } else if (axis === 'y' && !flipped && !el.classList.contains('scrollable')) {
        el.style.transform = `translateY(${Math.min(0, dy) * 0.4}px)`;
      }
    });
    el.addEventListener('pointerup', () => {
      if (!tracking) return;
      const wasTap = Math.abs(dx) < 8 && Math.abs(dy) < 8;
      const x = dx, y = dy;
      if (axis === 'x' && Math.abs(x) > 90) {
        tracking = false;
        el.classList.remove('dragging');
        grade(x > 0 ? (flipped ? 2 : 3) : 0, true);   // right = Easy on the front, Good on the back; left = Again
        return;
      }
      const scrolled = Math.abs(el.scrollTop - startScroll) > 2;
      const lockedX = axis === 'x';
      reset();
      if (scrolled || lockedX) return;   // a scroll or a short sideways drag: nothing to do
      const canSwipeUp = !el.classList.contains('scrollable');
      if (!flipped && (wasTap || (canSwipeUp && y < -60))) flip();
    });
    el.addEventListener('pointercancel', reset);
  }
}

// Easy / Medium / Hard filter inside a pattern; the number is what's due (or the card count when nothing is due)
function difficultyChips(patternCards, base, active, now) {
  const anyDue = patternCards.some((c) => isDue(c, now));
  const count = (list) => (anyDue ? list.filter((c) => isDue(c, now)).length : list.length);
  const href = (d) => `${base}${d ? `&difficulty=${d}` : ''}`;
  const chips = [{ label: 'All', d: '', n: count(patternCards) }];
  for (const d of ['Easy', 'Medium', 'Hard']) {
    const group = patternCards.filter((c) => c.difficulty === d);
    if (group.length) chips.push({ label: d, d, n: count(group) });
  }
  if (chips.length <= 2) return '';   // only one difficulty in this pattern: nothing to choose
  return `
    <nav class="diff-chips" aria-label="Difficulty">
      ${chips.map((c) => `
        <a class="diff-chip${c.d ? ` diff-chip-${c.d.toLowerCase()}` : ''}" href="${href(c.d)}"
           ${(active || '') === c.d ? 'aria-current="true"' : ''}>${c.label} <span>${c.n}</span></a>`).join('')}
    </nav>`;
}

function examplesBlock(c) {
  return `
    <section class="stack-10">
      ${c.examples.map((e, i) => `
        <div class="example">
          <div class="label">Example ${i + 1}</div>
          ${e.image ? `<img class="fc-img" src="${esc(e.image)}" alt="Example ${i + 1} for ${esc(c.title)}" loading="lazy"${e.imageWidth ? ` style="width:${Math.min(100, Math.round((e.imageWidth / 640) * 100))}%"` : ''}>` : ''}
          <div class="code-chip mono">${e.input ? `<span class="io-label">Input</span> ${esc(e.input)}` : ''}${e.input && e.output ? '\n' : ''}${e.output ? `<span class="io-label">Output</span> ${esc(e.output)}` : ''}</div>
          ${e.explanation ? (looksLikeCode(e.explanation)
            ? `<div class="code-chip mono example-code">${esc(e.explanation)}</div>`
            : `<p class="example-expl">${esc(e.explanation)}</p>`) : ''}
        </div>`).join('')}
    </section>`;
}

// Design problems explain their example as a list of calls: show those as code.
function looksLikeCode(text) {
  const lines = text.split('\n').filter((l) => l.trim());
  const code = lines.filter((l) => /;\s*(\/\/.*)?$/.test(l) || /^\s*\/\//.test(l)).length;
  return lines.length > 1 && code / lines.length >= 0.6;
}

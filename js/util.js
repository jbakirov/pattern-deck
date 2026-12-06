export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

const ICONS = {
  today: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 12l2 2 4-4"/>',
  library: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  flame: '<path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-10z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>',
  warn: '<path d="M12 9v4M12 17h.01M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z"/>',
};

export function icon(name, size = 20) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

export const DIFFICULTIES = ['Easy', 'Medium', 'Hard'];

export function diffClass(difficulty) {
  return (DIFFICULTIES.includes(difficulty) ? difficulty : 'Medium').toLowerCase();
}

export function slugify(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-');
}

const SMALL_WORDS = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'to', 'for', 'by', 'at', 'from', 'with']);

export function titleFromSlug(slug) {
  return String(slug || '')
    .split('-')
    .filter(Boolean)
    .map((w, i) => (i > 0 && SMALL_WORDS.has(w) ? w : w[0].toUpperCase() + w.slice(1)))
    .join(' ');
}

/** **bold** and `code` inside one line of already-plain text. */
export function inlineMd(text) {
  return esc(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
}

/** Paragraphs, "- " lists, "1. " lists and ``` blocks. Everything is escaped first. */
export function mdLite(text) {
  const lines = String(text ?? '').split('\n');
  const isBullet = (l) => /^\s*[-•] /.test(l);
  const isNumbered = (l) => /^\s*\d+[.)] /.test(l);
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      const buf = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push(`<pre class="md-pre">${esc(buf.join('\n'))}</pre>`);
    } else if (isBullet(line) || isNumbered(line)) {
      const numbered = isNumbered(line);
      const items = [];
      while (i < lines.length && (numbered ? isNumbered(lines[i]) : isBullet(lines[i]))) {
        items.push(lines[i++].replace(/^\s*(?:[-•]|\d+[.)]) /, ''));
      }
      const tag = numbered ? 'ol' : 'ul';
      out.push(`<${tag} class="md-list">${items.map((x) => `<li>${inlineMd(x)}</li>`).join('')}</${tag}>`);
    } else if (!line.trim()) {
      i++;
    } else {
      const buf = [];
      while (i < lines.length && lines[i].trim() && !/^\s*```/.test(lines[i]) && !isBullet(lines[i]) && !isNumbered(lines[i])) buf.push(lines[i++].trim());
      out.push(`<p>${inlineMd(buf.join(' '))}</p>`);
    }
  }
  return out.join('');
}

export function cardLabel(card) {
  return card.number ? `${card.number} · ${card.title}` : card.title;
}

let toastTimer;
export function toast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

export function haptic() {
  // Android only; iOS Safari ignores it.
  navigator.vibrate?.(10);
}

export function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---- Languages ----

export const LANGUAGES = [
  ['java', 'Java'], ['python', 'Python'], ['cpp', 'C++'], ['javascript', 'JavaScript'], ['typescript', 'TypeScript'],
  ['csharp', 'C#'], ['go', 'Go'], ['kotlin', 'Kotlin'], ['swift', 'Swift'], ['rust', 'Rust'],
];

export function langName(id) {
  return LANGUAGES.find(([v]) => v === id)?.[1] || id || '';
}

/** "Python3" → "python", "C++" → "cpp", "Java" → "java" */
export function normalizeLang(name) {
  const n = String(name || '').trim().toLowerCase();
  if (!n) return 'java';
  if (n === 'c++') return 'cpp';
  if (n === 'c#') return 'csharp';
  if (n === 'golang') return 'go';
  const base = n.replace(/\d+$/, '');
  return LANGUAGES.some(([v]) => v === base) ? base : n;
}

// ---- Syntax highlighting (comments, strings, annotations, numbers, keywords, types) ----

const KEYWORDS = new Set((
  'abstract assert boolean break byte case catch char class const continue default do double else enum ' +
  'extends final finally float for if implements import instanceof int interface long native new null ' +
  'package private protected public return short static super switch synchronized this throw throws ' +
  'transient try var void volatile while true false record yield ' +
  'def elif in not and or is None True False from as with except raise lambda pass global nonlocal self ' +
  'function let typeof of async await undefined ' +
  'auto struct using namespace template nullptr func range defer go chan fn mut impl pub use match loop fun val when'
).split(' '));

const TOKEN = /(\/\/.*|#.*|\/\*[\s\S]*?(?:\*\/|$))|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(@[A-Za-z_]\w*)|(\b\d+(?:\.\d+)?[LlFfDd]?\b)|([A-Za-z_]\w*)/g;
const TYPE = /^[A-Z][A-Za-z0-9_]*$/;

/** Highlights one line (no newlines). Returns { html, open } where open = an unclosed block comment. */
function highlightLine(text) {
  let out = '';
  let last = 0;
  let open = false;
  TOKEN.lastIndex = 0;
  let m;
  while ((m = TOKEN.exec(text))) {
    const [t, com, str, ann, num, word] = m;
    out += esc(text.slice(last, m.index));
    let cls = '';
    if (com) {
      cls = 'tok-com';
      if (t.startsWith('/*') && !(t.length >= 4 && t.endsWith('*/'))) open = true;
    } else if (str) cls = 'tok-str';
    else if (ann) cls = 'tok-ann';
    else if (num) cls = 'tok-num';
    else if (KEYWORDS.has(word)) cls = 'tok-kw';
    else if (TYPE.test(word)) cls = 'tok-type';
    out += cls ? `<span class="${cls}">${esc(t)}</span>` : esc(t);
    last = m.index + t.length;
  }
  return { html: out + esc(text.slice(last)), open };
}

/** Highlights each line, carrying block comments across lines. */
function highlightLines(lines) {
  let inBlock = false;
  return lines.map((line) => {
    let html = '';
    let rest = line;
    if (inBlock) {
      const end = rest.indexOf('*/');
      if (end === -1) return `<span class="tok-com">${esc(rest)}</span>`;
      html = `<span class="tok-com">${esc(rest.slice(0, end + 2))}</span>`;
      rest = rest.slice(end + 2);
      inBlock = false;
    }
    const h = highlightLine(rest);
    inBlock = h.open;
    return html + h.html;
  });
}

export function highlight(code) {
  return highlightLines(String(code).split('\n')).join('\n');
}

/**
 * Renders code for reading on a phone.
 * wrap = true: long lines wrap, and continuation lines are indented past the line's own
 * indentation so the structure stays visible. wrap = false: one line per line, scroll sideways.
 */
export function renderCode(code, { wrap = true } = {}) {
  const raw = String(code || '').replace(/\t/g, '    ').replace(/\s+$/, '').split('\n');
  if (!wrap) return `<pre class="code"><code>${highlight(raw.join('\n'))}</code></pre>`;
  const indents = raw.map((l) => l.match(/^ */)[0].length);
  // Allow a line break right after "(" (tags and entities never contain one), and forbid one
  // right after "-" (browsers break there by default, splitting "--" and "->"). The word
  // joiner (U+2060) goes only into text, never inside a tag's class name.
  const html = highlightLines(raw.map((l) => l.trimStart())).map((h) => h
    .replace(/\(/g, '(<wbr>')
    .replace(/(^|>)([^<]*)/g, (_, gt, text) => gt + text.replace(/-/g, '-⁠')));
  return `<div class="code wrap">${html.map((h, i) =>
    `<div class="cl" style="--i:${indents[i]}">${h || '​'}</div>`).join('')}</div>`;
}

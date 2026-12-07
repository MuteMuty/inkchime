// A tolerant HTML tag scanner for check (Review Focus 4): it reads the pages
// sites really ship (upper-case tags, unquoted attributes, comments with tags in
// them) well enough to find tags, their attributes and the visible text, and it
// never throws. It is not a full HTML parser: no tree, no implied end tags.

const NAMED = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®',
  trade: '™', middot: '·', mdash: '—', ndash: '–', hellip: '…', times: '×',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bull: '•', rarr: '→', larr: '←',
};

export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return NAMED[body.toLowerCase()] ?? whole;
  });
}

// Elements whose content is raw text: returned as `text` on the open tag.
const RAW = ['script', 'style'];

// Tokens in source order:
//   { type: 'open', name, attrs, start, end, text? }  (text: a <script>/<style> body)
//   { type: 'close', name, start, end }
//   { type: 'text', start, end }
// Comments, doctypes and processing instructions produce nothing.
function tokenize(html) {
  const tokens = [];
  const lower = html.toLowerCase();
  let i = 0;
  let textStart = 0;
  const flushText = (upTo) => {
    if (upTo > textStart) tokens.push({ type: 'text', start: textStart, end: upTo });
  };
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) break;
    const next = html[lt + 1] ?? '';
    if (html.startsWith('<!--', lt)) {
      flushText(lt);
      // "<!-->" and "<!--->" are complete (empty) comments, as browsers read them.
      const abrupt = html.startsWith('>', lt + 4) ? lt + 5 : html.startsWith('->', lt + 4) ? lt + 6 : -1;
      const close = abrupt === -1 ? html.indexOf('-->', lt + 4) : abrupt - 3;
      i = textStart = close === -1 ? html.length : close + 3;
    } else if (next === '!' || next === '?') {
      flushText(lt);
      const close = html.indexOf('>', lt);
      i = textStart = close === -1 ? html.length : close + 1;
    } else if (next === '/' && /[a-z]/i.test(html[lt + 2] ?? '')) {
      flushText(lt);
      const close = html.indexOf('>', lt);
      const end = close === -1 ? html.length : close + 1;
      const name = /^[a-z][^\s/>]*/i.exec(html.slice(lt + 2))[0].toLowerCase();
      tokens.push({ type: 'close', name, start: lt, end });
      i = textStart = end;
    } else if (/[a-z]/i.test(next)) {
      flushText(lt);
      const tag = readTag(html, lt);
      tokens.push(tag);
      i = textStart = tag.end;
      if (RAW.includes(tag.name)) {
        const close = lower.indexOf(`</${tag.name}`, tag.end);
        const bodyEnd = close === -1 ? html.length : close;
        tag.text = html.slice(tag.end, bodyEnd);
        if (close === -1) {
          i = textStart = html.length;
        } else {
          const gt = html.indexOf('>', close);
          const end = gt === -1 ? html.length : gt + 1;
          tokens.push({ type: 'close', name: tag.name, start: close, end });
          i = textStart = end;
        }
      }
    } else {
      i = lt + 1; // a lone "<" is text
    }
  }
  flushText(html.length);
  return tokens;
}

// One open tag starting at `start` (html[start] === '<').
function readTag(html, start) {
  let i = start + 1;
  const nameMatch = /^[^\s/>]+/.exec(html.slice(i));
  const name = nameMatch[0].toLowerCase();
  i += nameMatch[0].length;
  const attrs = {};
  const n = html.length;
  while (i < n) {
    while (i < n && (/\s/.test(html[i]) || html[i] === '/')) i++;
    if (i >= n || html[i] === '>') break;
    let j = i;
    while (j < n && !/[\s=>]/.test(html[j]) && !(html[j] === '/' && html[j + 1] === '>')) j++;
    if (j === i) j++; // a stray "=" or similar: skip one character
    const key = html.slice(i, j).toLowerCase();
    i = j;
    while (i < n && /\s/.test(html[i])) i++;
    let value = '';
    if (html[i] === '=') {
      i++;
      while (i < n && /\s/.test(html[i])) i++;
      const q = html[i];
      if (q === '"' || q === "'") {
        const close = html.indexOf(q, i + 1);
        const end = close === -1 ? n : close;
        value = html.slice(i + 1, end);
        i = end + 1;
      } else {
        let k = i;
        while (k < n && !/[\s>]/.test(html[k])) k++;
        value = html.slice(i, k);
        i = k;
      }
    } else if (key === '=') {
      continue;
    }
    if (key && !Object.hasOwn(attrs, key)) attrs[key] = decodeEntities(value);
  }
  return { type: 'open', name, attrs, start, end: Math.min(i + 1, n) };
}

// Every opening (or self-closing) tag: {name, attrs, start, end, text?}.
// Names and attribute keys are lower-cased; attribute values are entity-decoded.
export function scanTags(html) {
  return tokenize(html)
    .filter((t) => t.type === 'open')
    .map(({ type, ...tag }) => tag);
}

// Tags that do not break a run of text; every other tag counts as a gap.
const INLINE = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'cite', 'code', 'data', 'dfn', 'em', 'i', 'kbd', 'mark', 'q', 's', 'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr']);

// The text a reader sees between `from` and `to` (offsets into html): no tags,
// scripts, styles or comments; entities decoded; whitespace collapsed to single
// spaces (a non-breaking space counts as a space). <title> text is included.
export function visibleText(html, from = 0, to = html.length) {
  let out = '';
  for (const t of tokenize(html)) {
    if (t.end <= from || t.start >= to) continue;
    if (t.type === 'text') out += decodeEntities(html.slice(Math.max(t.start, from), Math.min(t.end, to)));
    else if (!INLINE.has(t.name)) out += ' ';
  }
  return out.replace(/\s+/g, ' ').trim();
}

// Each `name` element with where it starts and ends and its content's range:
// {tag, start, end, innerStart, innerEnd}. Nested elements of the same name are
// paired by depth; an element never closed runs to the end of the page.
export function elements(html, name) {
  const out = [];
  const open = [];
  for (const t of tokenize(html)) {
    if (t.name !== name) continue;
    if (t.type === 'open') {
      const { type, ...tag } = t;
      const el = { tag, start: t.start, end: html.length, innerStart: t.end, innerEnd: html.length };
      out.push(el);
      open.push(el);
    } else if (t.type === 'close' && open.length) {
      const el = open.pop();
      el.innerEnd = t.start;
      el.end = t.end;
    }
  }
  return out;
}

export const hasClass = (tag, cls) => (tag.attrs.class ?? '').split(/\s+/).includes(cls);

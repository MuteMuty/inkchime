// Nothing loads from another origin unless the site allows it (`allowOrigins`
// in bl.config.json, which its privacy note must cover). Looks at every src,
// poster, srcset and imagesrcset candidate, <object data>, <base href>, SVG
// <image>/<use>/<feImage> href and xlink:href, <link> href for rels that load
// something or contact the origin ahead of time (stylesheet, preload,
// modulepreload, icon, apple-touch-icon, manifest, mask-icon, and the resource
// hints prefetch, prerender, preconnect, dns-prefetch), and at url(), image-set()
// strings and @import in CSS files, <style> bodies and style attributes.
// CSS is scanned in linear time (no backtracking regex), so a hostile
// stylesheet can't stall check.
// The site's own origin is not another origin: `siteOrigin` from bl.config.json
// when set, else (for a page) that page's own canonical link.

const LOADING_RELS = [
  'stylesheet', 'preload', 'modulepreload', 'icon', 'apple-touch-icon', 'manifest', 'mask-icon',
  'prefetch', 'prerender', 'preconnect', 'dns-prefetch',
];
const SVG_LOADERS = ['image', 'use', 'feimage'];

// The origin a URL loads from, or null for a relative or data: URL. Browsers
// drop tabs and newlines and read "\" as "/" in http(s) URLs, so "\\host/x"
// loads from host just like "//host/x".
export function originOf(url) {
  const u = url.replace(/[\t\n\r]/g, '').trim();
  if (!/^(https?:)?[\\/]{2}/i.test(u)) return null;
  try {
    return new URL(u, 'https://site.invalid/').origin.toLowerCase();
  } catch {
    return null;
  }
}

// CSS with its comments blanked to spaces (newlines kept, so offsets and line
// numbers still hold). Strings are copied as they are: "/*" in a string is not a comment.
export function blankCssComments(css) {
  let out = '';
  let i = 0;
  while (i < css.length) {
    const c = css[i];
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== c && css[j] !== '\n') j += css[j] === '\\' ? 2 : 1;
      out += css.slice(i, j + 1);
      i = j + 1;
    } else if (c === '/' && css[i + 1] === '*') {
      const close = css.indexOf('*/', i + 2);
      const end = close === -1 ? css.length : close + 2;
      out += css.slice(i, end).replace(/[^\n]/g, ' ');
      i = end;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

// For each "(" in `text`, the index of its matching ")" (or text.length when it
// never closes), in one pass with a stack.
export function parenEnds(text) {
  const ends = new Map();
  const open = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') open.push(i);
    else if (text[i] === ')' && open.length) ends.set(open.pop(), i);
  }
  for (const i of open) ends.set(i, text.length);
  return ends;
}

const isSpace = (c) => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f';

// Every url(...) in CSS text as {start, end, url}, in one pass. A quoted URL
// runs to its closing quote; an unquoted one to ")" and may hold no whitespace
// or "(" (CSS reads those as a bad URL). Each scan stops where the next url(
// could start, so the whole pass is linear.
export function urlCalls(text) {
  const lower = text.toLowerCase();
  const n = text.length;
  const skip = (i) => {
    while (i < n && isSpace(text[i])) i++;
    return i;
  };
  const calls = [];
  for (let at = lower.indexOf('url('); at !== -1; at = lower.indexOf('url(', at + 4)) {
    const i = skip(at + 4);
    const q = text[i];
    let url = null;
    let close = -1;
    if (q === '"' || q === "'") {
      const end = text.indexOf(q, i + 1);
      close = end === -1 ? -1 : skip(end + 1);
      if (close !== -1 && text[close] === ')') url = text.slice(i + 1, end);
    } else {
      let end = i;
      while (end < n && text[end] !== ')' && text[end] !== '(' && !isSpace(text[end])) end++;
      close = skip(end);
      if (text[close] === ')') url = text.slice(i, end);
    }
    if (url !== null) calls.push({ start: at, end: close + 1, url });
  }
  return calls;
}

// URLs a stylesheet loads: url(...), plain strings in image-set(), and @import "...".
export function cssUrls(css) {
  const text = blankCssComments(css);
  const calls = urlCalls(text);
  const urls = calls.map((c) => c.url);
  for (const m of text.matchAll(/@import\s*(?:"([^"]*)"|'([^']*)')/gi)) urls.push(m[1] ?? m[2]);
  // Strings in image-set(): outermost calls only (their spans never overlap, so
  // this stays linear), with the url() calls inside blanked (counted above).
  const ends = parenEnds(text);
  let next = 0; // the first url() call not yet passed
  let done = 0; // the end of the last image-set() scanned
  for (const m of text.matchAll(/(?<![\w-])(?:-webkit-)?image-set\(/gi)) {
    const open = m.index + m[0].length - 1;
    if (open < done) continue;
    const close = ends.get(open);
    let args = '';
    let at = open + 1;
    while (next < calls.length && calls[next].start < at) next++;
    for (; next < calls.length && calls[next].end <= close; next++) {
      args += `${text.slice(at, calls[next].start)} `;
      at = calls[next].end;
    }
    args += text.slice(at, close);
    for (const str of args.matchAll(/"([^"]*)"|'([^']*)'/g)) urls.push(str[1] ?? str[2]);
    done = close;
  }
  return urls;
}

const srcsetUrls = (srcset) => srcset.split(',').map((c) => c.trim().split(/\s+/)[0]).filter(Boolean);

// URLs a page loads, as [url, where].
function pageUrls(tags) {
  const urls = [];
  for (const tag of tags) {
    const { name, attrs } = tag;
    if (attrs.src) urls.push([attrs.src, `<${name} src>`]);
    if (attrs.poster) urls.push([attrs.poster, `<${name} poster>`]);
    for (const key of ['srcset', 'imagesrcset']) {
      if (attrs[key]) for (const url of srcsetUrls(attrs[key])) urls.push([url, `<${name} ${key}>`]);
    }
    if (name === 'object' && attrs.data) urls.push([attrs.data, '<object data>']);
    if (name === 'base' && attrs.href) urls.push([attrs.href, '<base href>']);
    if (SVG_LOADERS.includes(name)) {
      for (const key of ['href', 'xlink:href']) if (attrs[key]) urls.push([attrs[key], `<${name} ${key}>`]);
    }
    if (name === 'link' && attrs.href && (attrs.rel ?? '').toLowerCase().split(/\s+/).some((r) => LOADING_RELS.includes(r))) {
      urls.push([attrs.href, `<link rel="${attrs.rel}">`]);
    }
    if (attrs.style) for (const url of cssUrls(attrs.style)) urls.push([url, `<${name} style>`]);
    if (name === 'style' && tag.text) for (const url of cssUrls(tag.text)) urls.push([url, '<style>']);
  }
  return urls;
}

// The origin of a page's own <link rel="canonical">, or null.
export const canonicalOrigin = (tags) => {
  const link = tags.find((t) => t.name === 'link' && (t.attrs.rel ?? '').toLowerCase().split(/\s+/).includes('canonical'));
  return link ? originOf(link.attrs.href ?? '') : null;
};

export default {
  id: 'origins',
  run({ config, pages, css }) {
    const findings = [];
    const check = (file, urls, own) => {
      for (const [url, where] of urls) {
        const origin = originOf(url);
        if (origin && origin !== own && !config.allowOrigins.includes(origin)) {
          findings.push({ file, message: `${where} loads ${url} from ${origin}, which is not this site and not in allowOrigins` });
        }
      }
    };
    for (const { file, tags } of pages) check(file, pageUrls(tags), config.siteOrigin ?? canonicalOrigin(tags));
    for (const { file, text } of css) check(file, cssUrls(text).map((url) => [url, 'CSS']), config.siteOrigin);
    return findings;
  },
};

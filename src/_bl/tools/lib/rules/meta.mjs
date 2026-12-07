// Every tag in GUIDELINES §8 "Meta and Open Graph tags" is on every page, the
// <title> reads "Name: description", and og:image is an absolute URL.
//
// The colour tags follow the site's vendored theme (_bl/theme.css). A theme that
// follows the device wants color-scheme and a theme-color for each mode (light
// and dark, by media query). A fixed theme ("light" or "dark": one look in every
// mode, such as the dark-only studio) wants color-scheme equal to that mode and
// one theme-color, without media, equal to the theme's own themeColor (the build
// writes it as --c-theme-color; Breza's is its forest #22302A, the studio's its
// paper). A theme.css from before --c-theme-color falls back to the paper.
// Without a readable theme.css the rule asks for both modes (the vendored rule
// reports the file).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { elements, visibleText } from '../html.mjs';

// [what to look for, how to name it when missing]
const metaName = (name, media) => [
  (t) => t.name === 'meta' && t.attrs.name?.toLowerCase() === name && (!media || squash(t.attrs.media) === squash(media)) && t.attrs.content,
  `<meta name="${name}"${media ? ` media="${media}"` : ''}>`,
];
const metaProperty = (property) => [
  (t) => t.name === 'meta' && t.attrs.property?.toLowerCase() === property && t.attrs.content,
  `<meta property="${property}">`,
];
const link = (rel) => [(t) => t.name === 'link' && rels(t).includes(rel) && t.attrs.href, `<link rel="${rel}">`];
const squash = (s = '') => s.toLowerCase().replace(/\s+/g, '');
const rels = (t) => (t.attrs.rel ?? '').toLowerCase().split(/\s+/);

const REQUIRED = [
  [(t) => t.name === 'html' && t.attrs.lang, '<html lang>'],
  metaName('description'),
  link('canonical'),
  ...['og:type', 'og:site_name', 'og:title', 'og:description', 'og:url', 'og:image', 'og:image:width', 'og:image:height', 'og:image:alt'].map(metaProperty),
  metaName('twitter:card'),
  link('icon'),
];

// A theme that follows the device: both modes.
const BOTH_MODES = [
  metaName('color-scheme'),
  metaName('theme-color', '(prefers-color-scheme: light)'),
  metaName('theme-color', '(prefers-color-scheme: dark)'),
];

// "Name: description": a name, a colon and a space, then words.
const TITLE_FORM = /^[^:]+: \S/;

// The vendored theme's fixed mode and theme-color, read from its first :root
// block (bin/build.mjs writes `color-scheme: dark;` or `light;` and
// `--c-theme-color` there for a fixed theme, and `color-scheme: light dark;` for
// one that follows the device).
// → { mode: 'light' | 'dark', themeColor } | null
export function fixedTheme(bl) {
  if (!bl?.exists) return null;
  let css;
  try {
    css = readFileSync(join(bl.path, 'theme.css'), 'utf8');
  } catch {
    return null;
  }
  const root = /(?:^|[}\s]):root\s*\{([^}]*)\}/.exec(css.replace(/\/\*[\s\S]*?\*\//g, ''));
  const scheme = root && /(?:^|[;\s])color-scheme\s*:\s*([^;]+);/.exec(root[1]);
  const mode = scheme?.[1].trim().toLowerCase();
  if (mode !== 'light' && mode !== 'dark') return null;
  const value = (name) => new RegExp(`--${name}\\s*:\\s*([^;]+);`).exec(root[1])?.[1].trim() ?? null;
  return { mode, themeColor: value('c-theme-color') ?? value('c-paper') };
}

// The colour tags for a fixed theme.
function fixedColourTags(tags, { mode, themeColor }, say) {
  const scheme = tags.find((t) => t.name === 'meta' && t.attrs.name?.toLowerCase() === 'color-scheme' && t.attrs.content);
  if (!scheme) say(`missing <meta name="color-scheme" content="${mode}">`);
  else if (squash(scheme.attrs.content) !== mode) say(`<meta name="color-scheme"> is "${scheme.attrs.content}"; the theme is fixed ${mode}, so it must be "${mode}"`);

  const want = `<meta name="theme-color" content="${themeColor ?? '…'}">`;
  const colours = tags.filter((t) => t.name === 'meta' && t.attrs.name?.toLowerCase() === 'theme-color');
  for (const t of colours) {
    if (t.attrs.media !== undefined) say(`<meta name="theme-color" media="${t.attrs.media}">: the theme is fixed ${mode}, so use one ${want} without media`);
  }
  const plain = colours.filter((t) => t.attrs.media === undefined);
  if (!colours.length) say(`missing ${want}`);
  else if (plain.length > 1) say(`${plain.length} <meta name="theme-color">; the theme is fixed ${mode}, so use one`);
  for (const t of plain) {
    if (themeColor && squash(t.attrs.content) !== squash(themeColor)) say(`<meta name="theme-color"> is "${t.attrs.content ?? ''}", not the theme's theme-color ${themeColor}`);
  }
}

export default {
  id: 'meta',
  run({ pages, bl }) {
    const findings = [];
    const fixed = fixedTheme(bl);
    for (const { file, html, tags } of pages) {
      const say = (message) => findings.push({ file, message });
      const [title] = elements(html, 'title');
      const titleText = title ? visibleText(html, title.innerStart, title.innerEnd) : '';
      if (!titleText) say('missing <title>');
      else if (!TITLE_FORM.test(titleText)) say(`<title> "${titleText}" is not in "Name: description" form`);
      for (const [has, label] of fixed ? REQUIRED : [...REQUIRED, ...BOTH_MODES]) if (!tags.some(has)) say(`missing ${label}`);
      if (fixed) fixedColourTags(tags, fixed, say);
      const image = tags.find(metaProperty('og:image')[0]);
      if (image && !/^https:\/\/[^/]/i.test(image.attrs.content)) say(`og:image "${image.attrs.content}" is not an absolute https:// URL`);
    }
    return findings;
  },
};

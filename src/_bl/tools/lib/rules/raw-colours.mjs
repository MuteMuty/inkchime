// Colour literals in the site's own CSS (outside _bl/): its CSS files, and the
// <style> bodies and style attributes of its pages. Site CSS should use the
// theme's tokens (var(--c-*)), so a theme change reaches it. A warning: a human
// decides whether the literal is a real exception. Scanning is linear in the
// input, so a hostile stylesheet can't stall check.

import { blankCssComments, parenEnds } from './origins.mjs';

const HEX = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/gi;
const FUNCTIONS = /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/gi;
// CSS named colours (CSS Color 4), checked only in colour-bearing properties.
const NAMED = new Set(
  ('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood ' +
    'cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray ' +
    'darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen ' +
    'darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue ' +
    'firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew ' +
    'hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan ' +
    'lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray ' +
    'lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue ' +
    'mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred ' +
    'midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid ' +
    'palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple ' +
    'rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue ' +
    'slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white ' +
    'whitesmoke yellow yellowgreen').split(' '),
);
const COLOUR_PROPERTY = /color|background|border|outline|fill|stroke|shadow|caret|column-rule|text-decoration|^--/;

// For each offset into `value`, 1 when it sits inside an open url( (where a
// file name or #fragment is not a colour), in one pass.
function urlMask(value) {
  const lower = value.toLowerCase();
  const mask = new Uint8Array(value.length + 1);
  let open = 0;
  for (let i = 0; i <= value.length; i++) {
    mask[i] = open;
    if (value[i] === ')') open = 0;
    else if (value[i] === '(' && i >= 3 && lower.startsWith('url', i - 3)) open = 1;
  }
  return mask;
}

// index → 1-based line number, by binary search over the line starts.
function lineIndex(text) {
  const starts = [0];
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  return (index) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= index) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

// Declarations as {property, value, offset}: comments blanked out (offsets
// kept; "/*" inside a string is not a comment), selectors and at-rule preludes skipped.
function declarations(css) {
  const text = blankCssComments(css);
  const out = [];
  let segStart = 0;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (c !== '{' && c !== '}' && i !== text.length) continue;
    let body = text.slice(segStart, i);
    // A segment ending in "{" is a selector, after any declarations before it (nesting).
    if (c === '{') body = body.slice(0, body.lastIndexOf(';') + 1);
    let offset = segStart;
    for (const decl of body.split(';')) {
      const colon = decl.indexOf(':');
      if (colon !== -1) out.push({ property: decl.slice(0, colon).trim().toLowerCase(), value: decl.slice(colon + 1), offset: offset + colon + 1 });
      offset += decl.length + 1;
    }
    segStart = i + 1;
  }
  return { text, out };
}

export function colourLiterals(css) {
  const { text, out } = declarations(css);
  const found = [];
  const lineOf = lineIndex(text);
  for (const { property, value, offset } of out) {
    if (property.startsWith('@')) continue; // an at-rule like @import, not a declaration
    const inUrl = urlMask(value);
    const hits = [];
    for (const m of value.matchAll(HEX)) if (!inUrl[m.index]) hits.push([m.index, m[0]]);
    // A colour function, whole; one nested inside another is part of it.
    const ends = parenEnds(value);
    let done = -1;
    for (const m of value.matchAll(FUNCTIONS)) {
      const open = m.index + m[0].length - 1;
      if (open < done) continue;
      done = ends.get(open);
      hits.push([m.index, m[0].slice(0, -1) + value.slice(open, done + 1)]);
    }
    if (COLOUR_PROPERTY.test(property)) {
      for (const m of value.matchAll(/(?<![\w-])[a-z]+(?![\w-])/gi)) {
        if (NAMED.has(m[0].toLowerCase()) && !inUrl[m.index]) hits.push([m.index, m[0]]);
      }
    }
    for (const [index, literal] of hits.sort((a, b) => a[0] - b[0])) found.push({ line: lineOf(offset + index), literal, property });
  }
  return found;
}

const finding = (file, { line, literal, property }, where = '') => ({
  file,
  message: `line ${line}: ${literal} in ${property}${where}; use a theme token (var(--c-*)) instead`,
});

export default {
  id: 'raw-colours',
  level: 'warning',
  run({ css, pages = [] }) {
    const findings = css.flatMap(({ file, text }) => colourLiterals(text).map((hit) => finding(file, hit)));
    for (const { file, html, tags } of pages) {
      const lineOf = lineIndex(html);
      for (const tag of tags) {
        // Lines inside the page: a <style> body starts where its open tag ends.
        if (tag.name === 'style' && tag.text) {
          const first = lineOf(tag.end);
          for (const hit of colourLiterals(tag.text)) findings.push(finding(file, { ...hit, line: first + hit.line - 1 }, ' (<style>)'));
        }
        if (tag.attrs.style) {
          const first = lineOf(tag.start);
          for (const hit of colourLiterals(tag.attrs.style)) findings.push(finding(file, { ...hit, line: first + hit.line - 1 }, ` (<${tag.name} style>)`));
        }
      }
    }
    return findings;
  },
};

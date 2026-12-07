// Names are spelled as GUIDELINES §4 writes them, and a catalog one-liner that
// appears on a page appears unaltered. Looks at what a visitor reads: page text
// (not scripts, styles or comments) and the alt, title, aria-label and <meta>
// content attributes.

import { visibleText } from '../html.mjs';

// GUIDELINES §4 "Never" spellings, as [wrong, write instead]. Matched as whole
// words, case-sensitively (so "DockPup" is caught and "Dockpup" is not).
// test/check.test.mjs keeps this list in step with GUIDELINES.
export const NEVER = [
  ['BrightLoop Apps', 'BrightLoopApps'],
  ['Brightloop Apps', 'BrightLoopApps'],
  ['Bright Loop', 'BrightLoopApps'],
  ['BLA', 'BrightLoopApps'],
  ['BrightLoopLab', 'BrightLoop Lab'],
  ['Brightloop Lab', 'BrightLoop Lab'],
  ['BrightLoopApps Lab', 'BrightLoop Lab'],
  ['the Labs', 'the Lab'],
  ['Night Shift', 'the night shift'],
  ['NightShift', 'the night shift'],
  ['BREZA', 'Breza'],
  ['Breza Pro', 'Breza Plus'],
  ['Premium', 'the app\'s Plus name'],
  ['DockPup', 'Dockpup'],
  ['Dock Pup', 'Dockpup'],
  ['Dockpuppy', 'Dockpup'],
  ['Dockpup Pro', 'Dockpup Plus'],
  ['BurrowLight', 'Burrowlight'],
  ['Burrow Light', 'Burrowlight'],
  ['Underfoot', 'Burrowlight'],
  ['Burrowlight Pro', 'Burrowlight Plus'],
  ['ShrinkLing', 'Shrinkling'],
  ['Shrinkly', 'Shrinkling'],
  ['Shrinkling Pro', 'Shrinkling Plus'],
  ['AfterStep', 'Afterstep'],
  ['After Step', 'Afterstep'],
  ['InkChime', 'Inkchime'],
  ['Ink Chime', 'Inkchime'],
  ['SayFold', 'Sayfold'],
  ['Say Fold', 'Sayfold'],
  ['Slovene', 'Slovenian'],
  ['Play Store', 'Google Play'],
];
// §4 "Never" entries this rule leaves alone, and why:
// - CleanPath: Breza's old name lives on in repo and folder names (controller ruling).
// - "subscription": pages rightly say "no subscription".
// - "while I sleep", "AI-built": banned phrases; the banned-words rule warns on them.
// - "As a name for the studio": a usage note for bare "BrightLoop", not a spelling.
export const NOT_CHECKED = ['CleanPath', 'subscription', 'while I sleep', 'AI-built', 'As a name for the studio'];

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wholeWord = (s, flags = 'gu') => new RegExp(`(?<![\\p{L}\\p{N}_])${escape(s)}(?![\\p{L}\\p{N}_])`, flags);
const NEVER_RE = NEVER.map(([wrong, write]) => [wrong, write, wholeWord(wrong)]);
const ATTRS = ['alt', 'title', 'aria-label'];

// What a visitor reads on a page, as separate strings.
function readable({ html, tags }) {
  const out = [visibleText(html)];
  for (const { name, attrs } of tags) {
    for (const a of ATTRS) if (attrs[a]) out.push(attrs[a]);
    if (name === 'meta' && attrs.content) out.push(attrs.content);
  }
  return out;
}

// Compare with apostrophes straightened, the first letter's case and the final full stop ignored.
const loose = (s) => s.replace(/[‘’]/g, "'").replace(/[.!?]$/, '');
const sameStart = (text, phrase) => text.length >= phrase.length && text[0].toLowerCase() === phrase[0].toLowerCase() && text.slice(1, phrase.length) === phrase.slice(1);

// Places in `text` that start like a catalog one-liner (or its short form) but
// then say something else. → [{excerpt, phrase}]
export function alteredLines(text, phrases) {
  const t = loose(text);
  const found = [];
  const claimed = []; // ranges already accounted for (exact or reported)
  const free = (i) => !claimed.some(([a, b]) => i >= a && i < b);
  const forms = phrases.map((p) => loose(p));
  for (const form of forms) {
    const lower = t.toLowerCase();
    let i = lower.indexOf(form.toLowerCase());
    while (i !== -1) {
      if (sameStart(t.slice(i), form)) claimed.push([i, i + form.length]);
      i = lower.indexOf(form.toLowerCase(), i + 1);
    }
  }
  for (const [k, form] of forms.entries()) {
    const words = form.split(' ');
    const prefix = words.slice(0, Math.max(2, Math.min(4, words.length - 1))).join(' ').toLowerCase();
    const lower = t.toLowerCase();
    for (let i = lower.indexOf(prefix); i !== -1; i = lower.indexOf(prefix, i + 1)) {
      if (!free(i) || sameStart(t.slice(i), form)) continue;
      const end = t.slice(i + prefix.length).search(/[.!?](\s|$)/);
      const excerpt = t.slice(i, end === -1 ? Math.min(t.length, i + form.length + 20) : i + prefix.length + end + 1);
      found.push({ excerpt, phrase: phrases[k] });
      claimed.push([i, i + Math.max(excerpt.length, form.length)]);
    }
  }
  return found;
}

export default {
  id: 'names',
  run({ pages, catalog }) {
    const findings = [];
    for (const page of pages) {
      const texts = readable(page);
      for (const [wrong, write, re] of NEVER_RE) {
        if (texts.some((s) => s.match(re))) findings.push({ file: page.file, message: `"${wrong}" (write ${write}; GUIDELINES §4)` });
      }
      for (const entry of Object.values(catalog ?? {})) {
        const phrases = [entry.oneLiner, entry.short].filter((p) => typeof p === 'string' && p);
        for (const s of texts) {
          for (const { excerpt, phrase } of alteredLines(s, phrases)) {
            findings.push({ file: page.file, level: 'warning', message: `${entry.name}'s one-liner looks altered: "${excerpt}" (catalog.json: "${phrase}")` });
          }
        }
      }
    }
    return findings;
  },
};

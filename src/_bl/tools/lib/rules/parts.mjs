// Every bl-* class a page uses is a part the vendored bl.css defines: a class
// it doesn't define is a removed part (bl-card, bl-status) or a misspelled one
// (bl-feture). Known classes are the .bl-* selectors in _bl/bl.css, comments
// left out; that includes the store row renderStoreRow() writes (store.css) and
// the state classes motion.js adds (bl-js, bl-watch, bl-lit; motion.css). Classes without
// the bl- prefix are the site's own. Without a readable bl.css there is nothing
// to compare against, and the vendored rule already reports it.
//
// Lab-only parts (the toy button) are parts everywhere, but on a studio or
// product site they break the one-button rule (bl-button is the only button
// style there), so they warn on those sites.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PREFIX = 'bl-';
const SELECTOR = /\.(bl-[a-z0-9_-]+)/g;
const LAB_ONLY = ['bl-toy-button'];
const LAB_SITES = ['lab-hub', 'lab-project'];

// A class of a part only Lab sites use: the part itself, its elements and modifiers.
export const isLabOnly = (cls) => LAB_ONLY.some((part) => cls === part || cls.startsWith(`${part}--`) || cls.startsWith(`${part}__`));

// The bl-* classes a stylesheet defines.
export function definedParts(css) {
  return new Set([...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(SELECTOR)].map((m) => m[1]));
}

export default {
  id: 'parts',
  level: 'warning',
  run({ pages, bl, config }) {
    if (!bl.exists) return [];
    let css;
    try {
      css = readFileSync(join(bl.path, 'bl.css'), 'utf8');
    } catch {
      return [];
    }
    const known = definedParts(css);
    const lab = LAB_SITES.includes(config?.siteType);
    const findings = [];
    for (const { file, tags } of pages) {
      const seen = new Set();
      for (const tag of tags) {
        for (const cls of (tag.attrs.class ?? '').split(/\s+/)) {
          if (!cls.startsWith(PREFIX) || seen.has(cls)) continue;
          if (known.has(cls) && (lab || !isLabOnly(cls))) continue;
          seen.add(cls);
          findings.push({
            file,
            message: known.has(cls)
              ? `"${cls}" is a Lab part: studio and product pages keep the one button style (bl-button); see the brightloop-design skill`
              : `"${cls}" is not a part of the design system (removed or misspelled); see the brightloop-design skill`,
          });
        }
      }
    }
    return findings;
  },
};

// Every bl-* class a page uses is a part the vendored bl.css defines: a class
// it doesn't define is a removed part (bl-card, bl-status) or a misspelled one
// (bl-feture). Known classes are the .bl-* selectors in _bl/bl.css, comments
// left out; that includes the store row renderStoreRow() writes (store.css) and
// the state classes motion.js adds (bl-js, bl-watch, bl-lit; motion.css). Classes without
// the bl- prefix are the site's own. Without a readable bl.css there is nothing
// to compare against, and the vendored rule already reports it.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PREFIX = 'bl-';
const SELECTOR = /\.(bl-[a-z0-9_-]+)/g;

// The bl-* classes a stylesheet defines.
export function definedParts(css) {
  return new Set([...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(SELECTOR)].map((m) => m[1]));
}

export default {
  id: 'parts',
  level: 'warning',
  run({ pages, bl }) {
    if (!bl.exists) return [];
    let css;
    try {
      css = readFileSync(join(bl.path, 'bl.css'), 'utf8');
    } catch {
      return [];
    }
    const known = definedParts(css);
    const findings = [];
    for (const { file, tags } of pages) {
      const seen = new Set();
      for (const tag of tags) {
        for (const cls of (tag.attrs.class ?? '').split(/\s+/)) {
          if (!cls.startsWith(PREFIX) || known.has(cls) || seen.has(cls)) continue;
          seen.add(cls);
          findings.push({
            file,
            message: `"${cls}" is not a part of the design system (removed or misspelled); see the brightloop-design skill`,
          });
        }
      }
    }
    return findings;
  },
};

// The banned words and phrases of GUIDELINES §5, in a page's visible text
// (not scripts, styles, comments or attributes). A warning: a human reads the
// context and rewrites the sentence to say the concrete thing.

import { visibleText } from '../html.mjs';

// test/check.test.mjs keeps this list in step with GUIDELINES §5.
export const BANNED = [
  'innovative', 'cutting-edge', 'state-of-the-art', 'next-generation', 'revolutionary', 'game-changing', 'world-class',
  'best-in-class', 'robust', 'seamless', 'powerful', 'leverage', 'utilize', 'empower', 'unlock', 'supercharge', 'synergy',
  'passionate', 'ninja', 'rockstar', 'guru', '10x', 'boasts', 'showcases', 'delve', "in today's world", 'AI-powered',
  'AI-built', 'built with AI at the speed of thought', 'while I sleep', 'join thousands', 'seamless user experience',
  'intuitive, visually appealing',
];

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PATTERNS = BANNED.map((w) => [
  w,
  new RegExp(`(?<![\\p{L}\\p{N}_-])${escape(w).replace(/'/g, "['’]").replace(/ /g, '\\s+')}(?![\\p{L}\\p{N}_-])`, 'giu'),
]);

export default {
  id: 'banned-words',
  level: 'warning',
  run({ pages }) {
    const findings = [];
    for (const { file, html } of pages) {
      const text = visibleText(html);
      for (const [word, re] of PATTERNS) {
        const count = text.match(re)?.length ?? 0;
        if (count) findings.push({ file, message: `"${word}"${count > 1 ? ` (${count} times)` : ''}: say the concrete thing instead (GUIDELINES §5)` });
      }
    }
    return findings;
  },
};

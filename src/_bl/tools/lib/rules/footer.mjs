// The footer holds the exact phrases and links GUIDELINES §8 ("Footer") asks of
// the site's type. "<year>" in a phrase stands for any four-digit year.

import { elements, visibleText } from '../html.mjs';
import { canonicalOrigin } from './origins.mjs';

const GITHUB = 'https://github.com/MuteMuty';
const LAB = 'https://lab.brightloopapps.com';
const STUDIO = 'https://brightloopapps.com';

// Per siteType: phrases the footer text must contain, and links it must have
// ({text?, href}: an href starting with "/" is a page of the site itself, so it
// matches that path relative or on the site's own origin: `siteOrigin`, else
// the page's canonical origin).
const ERIK_AT_LAB = {
  phrases: ['Made by Erik Pahor at BrightLoop Lab'],
  links: [
    { text: 'Erik Pahor', href: GITHUB },
    { text: 'BrightLoop Lab', href: LAB },
  ],
};
export const FOOTERS = {
  studio: {
    phrases: ['© <year> BrightLoopApps', 'Made by Erik Pahor'],
    links: [{ text: 'Erik Pahor', href: GITHUB }, { href: '/privacy/' }, { href: '/terms/' }],
  },
  'lab-project': ERIK_AT_LAB,
  'lab-hub': { phrases: ERIK_AT_LAB.phrases, links: [...ERIK_AT_LAB.links, { href: STUDIO }] },
  'product-site': {
    phrases: ['© <year> Breza · Made by BrightLoopApps in Slovenia', 'support@breza-app.com'],
    links: [{ text: 'BrightLoopApps', href: STUDIO }],
  },
};

const phraseRegExp = (phrase) =>
  new RegExp(phrase.split('<year>').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\d{4}'));

// Relative hrefs resolve against this placeholder, so they keep its origin.
const HERE = 'https://own.invalid';

// An href's origin and path (no trailing slash); null when it is not a URL.
function parseHref(href) {
  try {
    const url = new URL(href, `${HERE}/`);
    return { origin: url.origin.toLowerCase(), path: url.pathname.replace(/\/+$/, '') };
  } catch {
    return null;
  }
}
function linkMatches(want, href, own) {
  const got = parseHref(href);
  const wanted = parseHref(want);
  if (!got || got.path !== wanted.path) return false;
  if (want.startsWith('/')) return got.origin === HERE || (own !== null && got.origin === own);
  return got.origin === wanted.origin;
}

export default {
  id: 'footer',
  run({ config, pages }) {
    const rule = FOOTERS[config.siteType];
    const findings = [];
    for (const { file, html, tags } of pages) {
      const say = (message) => findings.push({ file, message });
      const own = config.siteOrigin ?? canonicalOrigin(tags);
      const footers = elements(html, 'footer');
      if (!footers.length) {
        say('no <footer> on the page');
        continue;
      }
      const text = footers.map((f) => visibleText(html, f.innerStart, f.innerEnd)).join(' ');
      const anchors = footers.flatMap((f) =>
        elements(html, 'a')
          .filter((a) => a.start >= f.innerStart && a.end <= f.innerEnd)
          .map((a) => ({ href: a.tag.attrs.href ?? '', text: visibleText(html, a.innerStart, a.innerEnd) })),
      );
      for (const phrase of rule.phrases) {
        if (!phraseRegExp(phrase).test(text)) say(`footer is missing "${phrase}" (GUIDELINES §8, ${config.siteType})`);
      }
      for (const want of rule.links) {
        const ok = anchors.some((a) => linkMatches(want.href, a.href, own) && (!want.text || a.text === want.text));
        if (!ok) say(`footer is missing ${want.text ? `"${want.text}" linked to ${want.href}` : `a link to ${want.href}`} (GUIDELINES §8, ${config.siteType})`);
      }
    }
    return findings;
  },
};

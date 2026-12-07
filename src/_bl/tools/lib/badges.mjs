// Store badges and the trademark credit line from catalog.json (spec §8.2).
// The markup matches css/components/store.css.

import { STORES, SHOWS_BADGE, badgeFile, storeUrl } from './catalog.mjs';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Per artwork (file name without colour): the badge's own words (alt), the verb
// and store name for aria-label, and the intrinsic size. The Google Play PNG has built-in
// transparent padding, so it carries the --padded modifier (store.css).
const ART = {
  'app-store': { alt: 'Download on the App Store', verb: 'Download', store: 'the App Store', w: 120, h: 40 },
  'mac-app-store': { alt: 'Download on the Mac App Store', verb: 'Download', store: 'the Mac App Store', w: 156, h: 40 },
  'app-store-preorder': { alt: 'Pre-order on the App Store', verb: 'Pre-order', store: 'the App Store', w: 120, h: 40 },
  'mac-app-store-preorder': { alt: 'Pre-order on the Mac App Store', verb: 'Pre-order', store: 'the Mac App Store', w: 156, h: 40 },
  'google-play': { alt: 'Get it on Google Play', verb: 'Get', store: 'Google Play', w: 646, h: 250, padded: true },
};
// An artwork file name without its colour and extension ('mac-app-store-preorder').
export const artKey = (file) => file.replace(/\.(svg|png)$/, '').replace(/-(black|white)$/, '');
const creditKind = (file) => (file.startsWith('mac-app-store') ? 'mac-app-store' : file.startsWith('app-store') ? 'app-store' : 'google-play');

// The badges a row shows, in order (App Store first), as [store, file] pairs.
function shown(entry, opts) {
  return STORES.map((store) => [store, badgeFile(store, entry, opts)]).filter(([, file]) => file);
}

// The badge kinds a row shows ('app-store' | 'mac-app-store' | 'google-play'),
// the input creditLine() takes.
export function badgesShown(entry) {
  return shown(entry).map(([, file]) => creditKind(file));
}

// HTML for an entry's store row (.bl-store): a badge for every live (or
// pre-order) store, App Store first, then the status line as plain text while
// any store is still coming soon (or when there is no badge at all).
// `white`: white Apple artwork, honoured only when it is the only badge.
export function renderStoreRow(entry, { assetBase = '/_bl/badges/', white = false } = {}) {
  const items = shown(entry, { white }).map(([store, file]) => {
    const art = ART[artKey(file)];
    const cls = art.padded ? 'bl-store__badge bl-store__badge--padded' : 'bl-store__badge';
    const label = `${art.verb} ${entry.name} on ${art.store}`;
    return (
      `  <a class="${cls}" href="${esc(storeUrl(store, entry))}" aria-label="${esc(label)}">\n` +
      `    <img src="${esc(assetBase + file)}" alt="${art.alt}" width="${art.w}" height="${art.h}">\n` +
      '  </a>'
    );
  });
  const waiting = Object.values(entry.stores ?? {}).some((s) => !(s.id && SHOWS_BADGE.includes(s.status)));
  if (!items.length || waiting) items.push(`  <p class="bl-store__status">${esc(entry.statusLine)}</p>`);
  return `<div class="bl-store">\n${items.join('\n')}\n</div>`;
}

// The trademark line for a page's legal footer, for the badges it shows:
// the matching subset of spec §8.2's text. [] → ''.
// Throws on any other name (e.g. the catalog's store keys appStore/googlePlay),
// so a page can't show badges with a silently empty credit.
const CREDIT_KINDS = ['app-store', 'mac-app-store', 'google-play'];
export function creditLine(storesShown) {
  const unknown = storesShown.find((k) => !CREDIT_KINDS.includes(k));
  if (unknown !== undefined) throw new Error(`creditLine: unknown badge "${unknown}" (expected ${CREDIT_KINDS.join(', ')}; badgesShown() gives these)`);
  const has = (k) => storesShown.includes(k);
  const appStore = has('app-store');
  const mac = has('mac-app-store');
  const parts = [];
  if (appStore || mac) {
    parts.push(
      mac
        ? 'Apple, the Apple logo and Mac are trademarks of Apple Inc., registered in the U.S. and other countries.'
        : 'Apple and the Apple logo are trademarks of Apple Inc., registered in the U.S. and other countries.',
    );
    if (appStore && mac) parts.push('App Store and Mac App Store are service marks of Apple Inc.');
    else parts.push(`${appStore ? 'App Store' : 'Mac App Store'} is a service mark of Apple Inc.`);
  }
  if (has('google-play')) parts.push('Google Play and the Google Play logo are trademarks of Google LLC.');
  return parts.join(' ');
}

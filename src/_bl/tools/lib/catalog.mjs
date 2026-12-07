// catalog.json: every product's name, wording, status and store ids in one place,
// the machine copy of GUIDELINES §3 (spec §6.2). Sites render badges and status
// lines from it, so a launch is one edit here plus a rebuild.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const KINDS = ['app', 'lab-project', 'site'];
export const PLATFORMS = ['iphone', 'android', 'mac', 'web'];
export const STATUSES = ['coming-soon', 'pre-order', 'live'];
// Google Play has no pre-order (its nearest state, pre-registration, has its own badge).
const STORE_STATUSES = { appStore: STATUSES, googlePlay: ['coming-soon', 'live'] };
const ID_FORMAT = {
  appStore: [/^\d+$/, 'is not all digits'],
  googlePlay: [/^[a-zA-Z]\w*(\.[a-zA-Z]\w*)+$/, 'is not a package name'],
};
export const APPLE_BADGES = ['app-store', 'mac-app-store'];
export const STORES = ['appStore', 'googlePlay'];
// Statuses that show a badge (spec §8.2); anything else shows the status line.
export const SHOWS_BADGE = ['live', 'pre-order'];
// An entry's glow colour (spec 2026-12-05 §7): the light its screens give off,
// set on a section with data-app="<id>". Decoration only, never text.
export const GLOW = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
export const glowProblem = (glow) => `glow ${JSON.stringify(glow)} is not a hex colour (#rgb or #rrggbb)`;

export function loadCatalog(root) {
  return JSON.parse(readFileSync(join(root, 'catalog.json'), 'utf8'));
}

export function storeUrl(store, entry) {
  const id = entry.stores?.[store]?.id;
  if (STORES.includes(store) && !id) throw new Error(`${entry.name ?? 'entry'}: ${store} has no id`);
  if (store === 'appStore') return `https://apps.apple.com/app/id${id}`;
  if (store === 'googlePlay') return `https://play.google.com/store/apps/details?id=${id}`;
  throw new Error(`unknown store "${store}"`);
}

// The artwork file for a store, or null when that store shows no badge.
// Apple artwork is black unless `white` is asked for and it is the only badge.
export function badgeFile(store, entry, { white = false } = {}) {
  const s = entry.stores?.[store];
  if (!s?.id || !SHOWS_BADGE.includes(s.status)) return null;
  if (store === 'googlePlay') return 'google-play.png';
  const alone = !STORES.some((other) => other !== store && badgeFile(other, entry));
  const kind = s.badge === 'mac-app-store' ? 'mac-app-store' : 'app-store';
  if (s.status === 'pre-order') return `${kind}-preorder-black.svg`;
  return `${kind}-${white && alone ? 'white' : 'black'}.svg`;
}

// What a status line must not say once that store is live.
const COMING_SOON = {
  'app-store': 'Coming soon to the App Store',
  'mac-app-store': 'Coming soon to the Mac App Store',
  googlePlay: 'Coming soon to Google Play',
};

// Problems with a catalog, as "<id>: <what>" lines; [] when it is fine.
// `themes`: theme names that exist (checked when given).
// `badges`: file names in assets/badges (checked when given): every badge the
// catalog would show today must have its artwork.
export function validateCatalog(cat, { themes, badges } = {}) {
  const errors = [];
  for (const [id, e] of Object.entries(cat)) {
    const err = (msg) => errors.push(`${id}: ${msg}`);
    for (const field of ['name', 'oneLiner', 'statusLine', 'page', 'theme']) {
      if (typeof e[field] !== 'string' || !e[field]) err(`missing ${field}`);
    }
    if (!Array.isArray(e.platforms) || !e.platforms.length) err('missing platforms');
    if (themes && e.theme && !themes.includes(e.theme)) err(`unknown theme "${e.theme}"`);
    if (!KINDS.includes(e.kind)) err(`unknown kind "${e.kind}"`);
    for (const p of e.platforms ?? []) if (!PLATFORMS.includes(p)) err(`unknown platform "${p}"`);
    if (e.glow === undefined || e.glow === '') {
      if (e.kind === 'app') err('missing glow');
    } else if (typeof e.glow !== 'string' || !GLOW.test(e.glow)) err(glowProblem(e.glow));
    if (!e.stores) continue;
    if (KINDS.includes(e.kind) && e.kind !== 'app') err('only an app has stores');
    for (const [store, s] of Object.entries(e.stores)) {
      if (!STORES.includes(store)) {
        err(`unknown store "${store}"`);
        continue;
      }
      if (!STORE_STATUSES[store].includes(s.status)) err(`${store} has unknown status "${s.status}"`);
      if (store === 'appStore' && !APPLE_BADGES.includes(s.badge)) err(`${store} has unknown badge "${s.badge}"`);
      if (SHOWS_BADGE.includes(s.status) && !s.id) err(`${store} is "${s.status}" but has no id`);
      const [format, problem] = ID_FORMAT[store];
      if (s.id !== undefined && !format.test(String(s.id))) err(`${store} id "${s.id}" ${problem}`);
      const said = COMING_SOON[store === 'appStore' ? s.badge : store];
      if (s.status === 'live' && said && e.statusLine?.includes(said)) err(`statusLine says "${said}" but ${store} is live`);
      const file = badges && badgeFile(store, e);
      if (file && !badges.includes(file)) err(`badge artwork ${file} is not in assets/badges (see SOURCES.md)`);
    }
  }
  return errors;
}

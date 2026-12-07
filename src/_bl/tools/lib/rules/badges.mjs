// Store badges follow spec §8.2: a badge only for a store the catalog says is
// live (or pre-order), with the artwork its catalog entry calls for, App Store
// first, no white Apple badge beside another badge, and the trademark credit
// line on any page that shows one.
//
// A badge is any <a> with the bl-store__badge class, any <a> around store badge
// artwork, and any link to a store listing around an <img>, <picture> or <svg>.
// A plain text link to a store is not a badge. Badges without the class were
// typed by hand; renderStoreRow() writes them.

import { elements, hasClass, visibleText } from '../html.mjs';
import { SHOWS_BADGE, badgeFile } from '../catalog.mjs';
import { artKey, creditLine } from '../badges.mjs';

const STORE_NAMES = { appStore: 'App Store', googlePlay: 'Google Play' };
const STORE_HOSTS = { 'apps.apple.com': 'appStore', 'play.google.com': 'googlePlay' };
const BADGE = 'bl-store__badge';
const ROW = 'bl-store';

// The store a URL points at by its host (any path), or null.
function storeOf(href) {
  try {
    return STORE_HOSTS[new URL(href).hostname.toLowerCase()] ?? null;
  } catch {
    return null;
  }
}

// The store and id a badge links to, or null when it is not a store listing.
function listing(href) {
  const store = storeOf(href);
  if (!store) return null;
  const url = new URL(href);
  const id = store === 'appStore' ? /\/id(\d+)/.exec(url.pathname)?.[1] : url.searchParams.get('id');
  return id ? { store, id } : null;
}

// The credit-line kind of a badge's artwork file name ('app-store' | 'mac-app-store' | 'google-play').
const creditKind = (file) => ['mac-app-store', 'app-store', 'google-play'].find((k) => file.startsWith(k)) ?? null;

// Why `artwork` (on a badge for `entry`'s `store`) is not the artwork the
// catalog calls for, or null when it fits.
function artworkProblem(entry, store, artwork) {
  const expected = badgeFile(store, entry);
  if (!expected || artKey(artwork) === artKey(expected)) return null;
  const said = `${entry.name}'s ${STORE_NAMES[store]} badge is ${artwork}`;
  const mac = (file) => file.startsWith('mac-app-store');
  if (mac(artwork) !== mac(expected)) {
    return `${said}; the catalog calls for ${mac(expected) ? 'Mac App Store' : 'App Store (iPhone)'} artwork (its App Store badge is "${entry.stores[store].badge}"): ${expected}`;
  }
  const status = entry.stores[store].status;
  if (status === 'pre-order') return `${said}; its ${STORE_NAMES[store]} status is pre-order, so it shows the pre-order artwork: ${expected}`;
  return `${said}; pre-order artwork only while the store status is pre-order (it is "${status}"): ${expected}`;
}

export default {
  id: 'badges',
  run({ pages, catalog }) {
    const findings = [];
    for (const { file, html, tags } of pages) {
      const say = (message) => findings.push({ file, message });
      const within = (el) => (x) => x.start >= el.innerStart && x.start < el.innerEnd;
      const [imgs, pictures, svgs] = ['img', 'picture', 'svg'].map((name) => elements(html, name));
      const badges = elements(html, 'a')
        .map((a) => {
          const src = imgs.find(within(a))?.tag.attrs.src ?? '';
          const href = a.tag.attrs.href ?? '';
          const artwork = src.split(/[?#]/)[0].split('/').pop();
          const pictured = [imgs, pictures, svgs].some((list) => list.some(within(a)));
          const isBadge = hasClass(a.tag, BADGE) || creditKind(artwork) !== null || (storeOf(href) !== null && pictured);
          return isBadge && { start: a.start, href, artwork, typed: !hasClass(a.tag, BADGE) };
        })
        .filter(Boolean);
      if (!badges.length) continue;

      const kinds = new Set();
      for (const badge of badges) {
        if (badge.typed) {
          say(`a store badge typed by hand (no bl-store__badge class) links to "${badge.href}"; render store badges with renderStoreRow() from _bl/tools/lib/badges.mjs`);
        }
        const kind = creditKind(badge.artwork);
        if (!kind) say(`a badge shows "${badge.artwork || '(no image)'}", which is not store badge artwork`);
        else kinds.add(kind);
        const where = listing(badge.href);
        if (!where) {
          say(`a badge links to "${badge.href}", which is not an App Store or Google Play listing`);
          continue;
        }
        badge.store = where.store;
        if (kind && (kind === 'google-play') !== (where.store === 'googlePlay')) {
          say(`${kind === 'google-play' ? 'Google Play' : 'Apple'} artwork ${badge.artwork} links to ${where.store === 'googlePlay' ? 'Google Play' : 'the App Store'}`);
          continue;
        }
        if (!catalog) continue; // no catalog: the vendored rule reports it
        const entry = Object.values(catalog).find((e) => String(e.stores?.[where.store]?.id ?? '') === where.id);
        if (!entry) {
          say(`a badge links to ${badge.href}, which is not a store listing in catalog.json`);
          continue;
        }
        const status = entry.stores[where.store].status;
        if (!SHOWS_BADGE.includes(status)) {
          say(`${entry.name}'s ${STORE_NAMES[where.store]} status is "${status}", so it shows the status line, not a badge`);
        } else if (kind) {
          const problem = artworkProblem(entry, where.store, badge.artwork);
          if (problem) say(problem);
        }
      }

      // Order and colour within each group: each .bl-store row, and one
      // page-level group for the badges outside any row.
      const containers = elementsWithClass(html, tags, ROW);
      const groups = containers.map((c) => badges.filter(within(c)));
      groups.push(badges.filter((b) => !containers.some((c) => within(c)(b))));
      for (const group of groups) {
        const firstPlay = group.findIndex((b) => b.store === 'googlePlay');
        if (firstPlay !== -1 && group.slice(firstPlay).some((b) => b.store === 'appStore')) {
          say('an App Store badge comes after the Google Play badge; the App Store badge goes first');
        }
        const white = group.find((b) => /-white\.\w+$/.test(b.artwork));
        if (white && group.length > 1) say(`white Apple badge ${white.artwork} next to another badge; two badges are both black`);
      }

      if (kinds.size) {
        const credit = creditLine([...kinds]);
        if (!visibleText(html).includes(credit)) say(`a page with store badges is missing the credit line: "${credit}"`);
      }
    }
    return findings;
  },
};

// Every element (any tag name) carrying `cls`, with its content range.
function elementsWithClass(html, tags, cls) {
  const names = new Set(tags.filter((t) => hasClass(t, cls)).map((t) => t.name));
  return [...names].flatMap((name) => elements(html, name).filter((el) => hasClass(el.tag, cls)));
}

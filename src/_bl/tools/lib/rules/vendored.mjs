// _bl/ is exactly what sync wrote: every file matches the manifest's hash, its
// VERSION matches the manifest's version, its catalog.json is valid (with the
// badge artwork that came with it), and the theme is the one bl.config.json
// names. Every href and src a page points into _bl/ must exist there (a dropped
// scoped theme, say). Hidden files in _bl/ are a warning; .DS_Store is ignored.

import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { kindOf, localEdits, walk } from '../manifest.mjs';
import { validateCatalog } from '../catalog.mjs';
import { canonicalOrigin } from './origins.mjs';

// Dotfiles and dot folders under `dir` (forward-slash, a folder ending in "/"),
// without following symlinks or looking inside a dot folder.
function hiddenFiles(dir, base = dir, out = []) {
  for (const f of readdirSync(dir).sort()) {
    const path = join(dir, f);
    const kind = kindOf(path);
    const rel = relative(base, path).split(sep).join('/');
    if (f.startsWith('.')) {
      if (f !== '.DS_Store') out.push(kind === 'dir' ? `${rel}/` : rel);
    } else if (kind === 'dir') hiddenFiles(path, base, out);
  }
  return out;
}

// Links from pages into _bl/ (absolute, relative, or on the site's own origin)
// that name a file _bl/ does not have. Names are compared case-exactly, as
// servers do.
function missingLinks({ config, pages, bl }, tree) {
  const findings = [];
  const SITE = 'https://site.invalid';
  for (const { file, url, tags } of pages) {
    const own = config.siteOrigin ?? canonicalOrigin(tags);
    for (const tag of tags) {
      for (const key of ['href', 'src']) {
        const value = tag.attrs[key];
        if (!value) continue;
        let path;
        try {
          const u = new URL(value.trim(), `${SITE}${url}`);
          if (u.origin !== SITE && u.origin !== own) continue;
          path = decodeURIComponent(u.pathname);
        } catch {
          continue;
        }
        if (!path.startsWith(`${bl.url}/`)) continue;
        const rel = path.slice(bl.url.length + 1);
        if (!rel || ['file', 'hardlink'].includes(tree.get(rel))) continue;
        findings.push({
          file,
          message: `<${tag.name} ${key}> "${value}" points to ${rel}, which is not in ${bl.dir}; sync it (a scoped theme: re-sync with --scoped) or fix the link`,
        });
      }
    }
  }
  return findings;
}

export default {
  id: 'vendored',
  run(ctx) {
    const { config, bl, blManifest, catalog } = ctx;
    const file = bl.dir;
    if (!bl.exists) return [{ file, message: `no _bl/ folder at ${bl.dir}; sync one from the design repo (node bin/sync.mjs)` }];
    const findings = [];
    const say = (message) => findings.push({ file, message });
    const tree = walk(bl.path);
    if (blManifest.problem) {
      say(`${blManifest.problem}; re-sync _bl/ from the design repo`);
    } else {
      const { manifest } = blManifest;
      const { changed, added, missing } = localEdits(bl.path, tree, manifest.files);
      const lists = [['changed', changed], ['added', added], ['missing', missing]].filter(([, list]) => list.length);
      if (lists.length) {
        say(`_bl/ does not match its manifest (sites never edit files under _bl/): ${lists.map(([label, list]) => `${label}: ${list.join(', ')}`).join('; ')}`);
      }
      let version = null;
      try {
        version = readFileSync(join(bl.path, 'VERSION'), 'utf8').trim();
      } catch {
        // a missing VERSION is already reported above
      }
      if (version !== null && version !== manifest.version) {
        say(`_bl/VERSION says ${version} but the manifest was written for ${manifest.version}`);
      }
      if (config.theme != null && config.theme !== manifest.theme) {
        findings.push({
          file: 'bl.config.json',
          message: `config says theme "${config.theme}", _bl/ has "${manifest.theme}"; re-sync (node bin/sync.mjs --theme ${config.theme} --switch-theme) or fix bl.config.json`,
        });
      }
    }
    const hidden = hiddenFiles(bl.path).filter((rel) => !Object.hasOwn(blManifest.manifest?.files ?? {}, rel));
    if (hidden.length) {
      findings.push({ level: 'warning', file, message: `hidden files sync did not write: ${hidden.join(', ')}; remove them` });
    }
    if (bl.catalogProblem) say(bl.catalogProblem);
    if (catalog) for (const problem of validateCatalog(catalog, { badges: bl.badges })) say(`catalog.json: ${problem}`);
    findings.push(...missingLinks(ctx, tree));
    return findings;
  },
};

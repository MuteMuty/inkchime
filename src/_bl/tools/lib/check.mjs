// checkSite(): run every brand rule over a site (spec §6.5). It runs inside
// sites from _bl/tools/, so it reads only the site: its bl.config.json, its pages
// and CSS, and its vendored _bl/ (catalog.json, badges/, manifest.json).

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { scanTags } from './html.mjs';
import { MANIFEST, kindOf, readManifest } from './manifest.mjs';
import vendored from './rules/vendored.mjs';
import rawColours from './rules/raw-colours.mjs';
import meta from './rules/meta.mjs';
import footer from './rules/footer.mjs';
import images from './rules/images.mjs';
import origins from './rules/origins.mjs';
import badges from './rules/badges.mjs';
import names from './rules/names.mjs';
import bannedWords from './rules/banned-words.mjs';
import parts from './rules/parts.mjs';

export const RULES = [vendored, rawColours, meta, footer, images, origins, badges, names, bannedWords, parts];
export const CONFIG = 'bl.config.json';
export const SITE_TYPES = ['studio', 'product-site', 'lab-hub', 'lab-project'];

const toPosix = (p) => p.split(sep).join('/');
const isStringList = (v) => Array.isArray(v) && v.every((s) => typeof s === 'string');

export const CONFIG_KEYS = ['siteType', 'theme', 'publicDir', 'blDir', 'cssGlobs', 'allowOrigins', 'skipPages', 'siteOrigin'];

// bl.config.json with defaults filled in. Throws on anything check can't use;
// keys it doesn't know are listed in `unknownKeys` (check warns about them).
export function loadConfig(siteRoot) {
  const path = join(siteRoot, CONFIG);
  if (!existsSync(path)) throw new Error(`check: no ${CONFIG} in ${siteRoot}`);
  let raw;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    throw new Error(`check: ${path} is not valid JSON (${err.message})`);
  }
  const publicDir = raw.publicDir ?? 'public';
  const config = {
    siteType: raw.siteType,
    theme: raw.theme,
    publicDir,
    blDir: raw.blDir ?? `${publicDir}/_bl`,
    cssGlobs: raw.cssGlobs ?? [`${publicDir}/**/*.css`],
    allowOrigins: raw.allowOrigins ?? [],
    skipPages: raw.skipPages ?? [],
    siteOrigin: raw.siteOrigin ?? null,
    unknownKeys: raw && typeof raw === 'object' && !Array.isArray(raw) ? Object.keys(raw).filter((k) => k !== '$schema' && !CONFIG_KEYS.includes(k)) : [],
  };
  const problems = [];
  if (!SITE_TYPES.includes(config.siteType)) problems.push(`siteType "${config.siteType}" is not one of ${SITE_TYPES.join(', ')}`);
  for (const key of ['publicDir', 'blDir']) if (typeof config[key] !== 'string' || !config[key]) problems.push(`${key} must be a path`);
  for (const key of ['cssGlobs', 'allowOrigins', 'skipPages']) if (!isStringList(config[key])) problems.push(`${key} must be a list of strings`);
  if (config.siteOrigin !== null) {
    let origin = null;
    try {
      origin = typeof config.siteOrigin === 'string' && /^https?:\/\//i.test(config.siteOrigin) ? new URL(config.siteOrigin).origin.toLowerCase() : null;
    } catch {
      // reported below
    }
    if (origin) config.siteOrigin = origin;
    else problems.push(`siteOrigin "${config.siteOrigin}" is not an http(s) origin like "https://example.com"`);
  }
  if (problems.length) throw new Error(`check: ${path}: ${problems.join('; ')}`);
  config.allowOrigins = config.allowOrigins.map((o) => o.replace(/\/+$/, '').toLowerCase());
  return config;
}

// A glob ("public/**/*.css") as a RegExp over forward-slash relative paths.
function globRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      i++;
      if (glob[i + 1] === '/') {
        i++;
        re += '(?:.*/)?';
      } else re += '.*';
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

// Files under `dir` (forward-slash paths relative to `base`), skipping dot
// folders, node_modules and symlinks.
function files(dir, base, out = []) {
  if (kindOf(dir) !== 'dir') return out;
  for (const f of readdirSync(dir).sort()) {
    if (f.startsWith('.') || f === 'node_modules') continue;
    const path = join(dir, f);
    const kind = kindOf(path);
    if (kind === 'dir') files(path, base, out);
    else if (kind === 'file' || kind === 'hardlink') out.push(toPosix(relative(base, path)));
  }
  return out;
}

// Paths matching any glob, searched from each glob's fixed leading folders.
function matchGlobs(root, globs) {
  const found = new Set();
  for (const glob of globs) {
    const fixed = [];
    for (const part of glob.split('/').slice(0, -1)) {
      if (/[*?]/.test(part)) break;
      fixed.push(part);
    }
    const re = globRegExp(glob);
    for (const rel of files(join(root, ...fixed), root)) if (re.test(rel)) found.add(rel);
  }
  return [...found].sort();
}

const inside = (rel, dir) => rel === dir || rel.startsWith(`${dir}/`);

// Everything the rules read, gathered once.
export function loadSite(siteRoot) {
  const root = resolve(siteRoot);
  const config = loadConfig(root);
  // Both as clean forward-slash paths relative to the site root ("public", "public/_bl").
  const blDir = toPosix(relative(root, resolve(root, config.blDir)));
  const publicDir = toPosix(relative(root, resolve(root, config.publicDir)));
  const skip = config.skipPages.map(globRegExp);
  const fromPublic = (rel) => toPosix(relative(join(root, publicDir), join(root, rel)));

  // Each page with its URL path on the site ("/about/index.html").
  const pages = files(join(root, publicDir), root)
    .filter((rel) => rel.endsWith('.html') && !inside(rel, blDir))
    .filter((rel) => !skip.some((re) => re.test(fromPublic(rel))))
    .map((file) => {
      const html = readFileSync(join(root, file), 'utf8');
      return { file, url: `/${fromPublic(file)}`, html, tags: scanTags(html) };
    });
  const css = matchGlobs(root, config.cssGlobs)
    .filter((rel) => !inside(rel, blDir))
    .map((file) => ({ file, text: readFileSync(join(root, file), 'utf8') }));

  // The vendored copy: present (a real folder), its manifest, its catalog and badge list.
  // url: where pages find it ("/_bl"), from its place in publicDir (else by its name).
  const blFromPublic = fromPublic(blDir);
  const bl = {
    dir: blDir,
    path: join(root, blDir),
    url: blFromPublic.startsWith('../') || blFromPublic === '..' ? `/${blDir.split('/').pop()}` : `/${blFromPublic}`,
    exists: kindOf(join(root, blDir)) === 'dir',
  };
  let catalog = null;
  let blManifest = null;
  if (bl.exists) {
    blManifest = kindOf(join(bl.path, MANIFEST)) === 'file' ? readManifest(join(bl.path, MANIFEST)) : { problem: `${blDir}/${MANIFEST} is missing` };
    try {
      catalog = JSON.parse(readFileSync(join(bl.path, 'catalog.json'), 'utf8'));
    } catch (err) {
      bl.catalogProblem = `catalog.json could not be read (${err.code === 'ENOENT' ? 'missing' : err.message})`;
    }
    bl.badges = kindOf(join(bl.path, 'badges')) === 'dir' ? readdirSync(join(bl.path, 'badges')).filter((f) => !f.startsWith('.')) : [];
  }
  return { root, config, bl, pages, css, catalog, blManifest };
}

// Run every rule. → {errors, warnings}, each Finding = {rule, file, message},
// sorted by file, then rule.
export function checkSite(siteRoot) {
  const ctx = loadSite(siteRoot);
  const errors = [];
  const warnings = ctx.config.unknownKeys.map((key) => ({
    rule: 'config',
    file: CONFIG,
    message: `unknown key "${key}" (known: ${CONFIG_KEYS.join(', ')}); check its spelling`,
  }));
  for (const rule of RULES) {
    for (const { level = rule.level ?? 'error', ...finding } of rule.run(ctx)) {
      (level === 'warning' ? warnings : errors).push({ rule: rule.id, file: finding.file, message: finding.message });
    }
  }
  const order = (a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.rule < b.rule ? -1 : a.rule > b.rule ? 1 : 0);
  return { errors: errors.sort(order), warnings: warnings.sort(order) };
}

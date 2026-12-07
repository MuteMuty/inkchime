// The `_bl/manifest.json` sync writes, and how to tell whether `_bl/` still
// matches it. Shared by sync (refuses to overwrite local edits) and by check's
// `vendored` rule (reports them), so check can ship without sync.mjs.

import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';

export const MANIFEST = 'manifest.json';
const SHA256 = /^[0-9a-f]{64}$/;

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

// What is at `path`, without following a symlink:
// 'dir' | 'file' | 'hardlink' (a file with other names, maybe outside _bl/) | 'link' | 'other' | null.
export function kindOf(path) {
  let st;
  try {
    st = lstatSync(path);
  } catch {
    return null;
  }
  if (st.isSymbolicLink()) return 'link';
  if (st.isDirectory()) return 'dir';
  if (!st.isFile()) return 'other';
  return st.nlink > 1 ? 'hardlink' : 'file';
}

// Everything under `dir` as {forward-slash relPath: kind}. Symlinks are listed,
// never followed (so a link loop or a link out of the folder is just an entry).
// Dotfiles (.DS_Store and the like) are skipped.
export function walk(dir, base = dir, out = new Map()) {
  for (const f of readdirSync(dir).sort()) {
    if (f.startsWith('.')) continue;
    const path = join(dir, f);
    const kind = kindOf(path);
    out.set(relative(base, path).split(sep).join('/'), kind);
    if (kind === 'dir') walk(path, base, out);
  }
  return out;
}

const isPlainObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

// Only a manifest sync itself wrote counts: anything else (a PWA manifest.json,
// a corrupt file, paths that leave _bl/) is reported as a problem, never trusted.
// → { manifest } | { problem }
export function readManifest(path) {
  let m;
  try {
    m = JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    return { problem: `${path} is not valid JSON (${err.message})` };
  }
  const shapeOk =
    isPlainObject(m) &&
    typeof m.version === 'string' &&
    typeof m.theme === 'string' &&
    Array.isArray(m.scopedThemes) &&
    m.scopedThemes.every((s) => typeof s === 'string') &&
    isPlainObject(m.files);
  if (!shapeOk) return { problem: `${path} is not a sync manifest (needs version, theme, scopedThemes and files)` };
  for (const [rel, hash] of Object.entries(m.files)) {
    const parts = rel.split(/[\\/]/);
    if (isAbsolute(rel) || parts.some((p) => p === '..' || p === '.' || p === '') || rel === MANIFEST) {
      return { problem: `${path} lists "${rel}", which is not a file inside _bl/` };
    }
    if (typeof hash !== 'string' || !SHA256.test(hash)) return { problem: `${path} has no sha256 hash for "${rel}"` };
  }
  return { manifest: m };
}

// Compare _bl/ (`to`, already walked into `tree`) with its last manifest's
// `files`: files edited (or replaced by a link or folder), files added by hand,
// files deleted.
export function localEdits(to, tree, listed) {
  const changed = [];
  const missing = [];
  for (const [rel, hash] of Object.entries(listed)) {
    const kind = tree.get(rel);
    if (!kind) missing.push(rel);
    else if (kind !== 'file' || sha256(readFileSync(join(to, rel))) !== hash) changed.push(rel);
  }
  const added = [...tree]
    .filter(([rel, kind]) => kind !== 'dir' && rel !== MANIFEST && !Object.hasOwn(listed, rel))
    .map(([rel]) => rel);
  return { changed: changed.sort(), added: added.sort(), missing: missing.sort() };
}

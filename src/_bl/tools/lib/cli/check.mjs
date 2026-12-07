// The check command (spec §6.5). Shared by bin/check.mjs in this repo and by
// _bl/tools/check.mjs in a site, so it may only import from lib/ (relative paths).

import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG, checkSite } from '../check.mjs';

const USAGE = `Usage: node check.mjs [siteRoot] [--json]

Checks a site (or its built output) against the BrightLoop rules.
siteRoot is the folder holding bl.config.json. Without it, check uses the
nearest bl.config.json above itself (when it runs from a site's _bl/tools/),
else above the working folder.

  --json   print {errors, warnings} as JSON

Exits 1 when it finds errors, 2 when it cannot run.`;

// The nearest folder at or above `dir` holding bl.config.json, or null.
function findSiteRoot(dir) {
  for (let d = resolve(dir); ; d = dirname(d)) {
    if (existsSync(join(d, CONFIG))) return d;
    if (dirname(d) === d) return null;
  }
}

function report({ errors, warnings }) {
  const byFile = new Map();
  for (const [level, list] of [['error', errors], ['warning', warnings]]) {
    for (const f of list) {
      if (!byFile.has(f.file)) byFile.set(f.file, []);
      byFile.get(f.file).push(`  ${level.padEnd(7)} ${f.rule}: ${f.message}`);
    }
  }
  const lines = [];
  for (const file of [...byFile.keys()].sort()) lines.push(file, ...byFile.get(file), '');
  const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  lines.push(`${count(errors.length, 'error')}, ${count(warnings.length, 'warning')}`);
  return lines.join('\n');
}

export async function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(USAGE);
    return 0;
  }
  const json = argv.includes('--json');
  const unknown = argv.filter((a) => a.startsWith('-') && a !== '--json');
  const positional = argv.filter((a) => !a.startsWith('-'));
  if (unknown.length || positional.length > 1) {
    console.error(`check: unexpected ${[...unknown, ...positional.slice(1)].join(' ')}\n\n${USAGE}`);
    return 2;
  }
  const siteRoot = positional[0]
    ? resolve(positional[0])
    : (findSiteRoot(dirname(fileURLToPath(import.meta.url))) ?? findSiteRoot(process.cwd()));
  if (!siteRoot) {
    console.error(`check: no ${CONFIG} found above ${process.cwd()}; pass the site folder`);
    return 2;
  }
  let result;
  try {
    result = checkSite(siteRoot);
  } catch (err) {
    console.error(err.message.startsWith('check:') ? err.message : `check: ${err.message}`);
    return 2;
  }
  console.log(json ? JSON.stringify(result, null, 2) : report(result));
  return result.errors.length ? 1 : 0;
}

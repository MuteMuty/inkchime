// Crawlers and unknown addresses: a real robots.txt and sitemap, and the 404 page (not the app with a 200)
// for an address that isn't there. Inkchime is one page; a song lives in the hash, so no path needs the app.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("unknown paths get the 404 page, not the app", () => {
  const wrangler = read("wrangler.jsonc");
  assert.match(wrangler, /"not_found_handling":\s*"404-page"/);
  assert.doesNotMatch(wrangler, /single-page-application/);
  const page = read("404.html");
  assert.match(page, /<meta name="robots" content="noindex" \/>/);
  assert.match(page, /class="bl-nav bl-nav--flow"/);
  assert.match(page, /class="bl-footer bl-footer--compact"/);
  assert.match(page, /Nothing here\./);
  assert.match(read("package.json"), /vite build --config vite\.404\.config\.ts/);
});

test("robots.txt points at the sitemap, which lists the app", () => {
  assert.equal(read("public/robots.txt"), "User-agent: *\nAllow: /\nSitemap: https://inkchime.brightloopapps.com/sitemap.xml\n");
  assert.match(read("public/sitemap.xml"), /<loc>https:\/\/inkchime\.brightloopapps\.com\/<\/loc>/);
});

test("the footer keeps Source and Privacy apart", () => {
  for (const file of ["index.html", "404.html"]) assert.match(read(file), /Source<\/a> · <a href="https:\/\/lab\.brightloopapps\.com\/privacy">Privacy<\/a>/, file);
});

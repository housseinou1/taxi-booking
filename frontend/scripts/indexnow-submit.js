#!/usr/bin/env node
/**
 * IndexNow submission helper (Bing / Yandex / Seznam).
 *
 * PREPARED ONLY — it does nothing without --submit.
 *
 * An IndexNow key is a PUBLIC file: `<key>.txt` hosted at the site root and containing the key
 * itself. It is not a secret and must never be treated like a password. This script never reads
 * or stores any credential other than that public key file.
 *
 * Usage
 *   node scripts/indexnow-submit.js                 # dry run: shows the URLs that would be sent
 *   node scripts/indexnow-submit.js --submit        # sends them (needs public/<key>.txt to exist)
 *   node scripts/indexnow-submit.js --key <key> --submit
 *
 * Prerequisites (one-time, owner of Bing Webmaster Tools):
 *   1. generate a key, e.g.  node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"
 *   2. save it as frontend/public/<key>.txt containing exactly <key>
 *   3. rebuild the frontend so the file is served at https://www.yalataxi.live/<key>.txt
 *   4. verify: curl -s https://www.yalataxi.live/<key>.txt   → prints the key
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const SITEMAP = path.join(PUBLIC_DIR, "sitemap.xml");
const company = require(path.join(ROOT, "src", "website", "seo", "company.json"));

const args = process.argv.slice(2);
const submit = args.includes("--submit");
const keyFlagIndex = args.indexOf("--key");
const explicitKey = keyFlagIndex > -1 ? args[keyFlagIndex + 1] : null;

function readKey() {
  if (explicitKey) return explicitKey;
  const candidates = fs
    .readdirSync(PUBLIC_DIR)
    .filter((name) => /^[a-f0-9]{8,128}\.txt$/i.test(name))
    .map((name) => ({ name, key: name.replace(/\.txt$/, "") }));
  if (candidates.length === 0) return null;
  return candidates[0].key;
}

function sitemapUrls() {
  if (!fs.existsSync(SITEMAP)) {
    throw new Error(`sitemap not found at ${SITEMAP} — run "npm run seo:head" first`);
  }
  return [...fs.readFileSync(SITEMAP, "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => match[1])
    .filter((url) => url.startsWith(company.site.origin));
}

async function main() {
  const key = readKey();
  const urls = sitemapUrls();
  const host = new URL(company.site.origin).host;

  console.log(`host      : ${host}`);
  console.log(`key       : ${key || "<none — see prerequisites>"}`);
  console.log(`urls      : ${urls.length}`);
  urls.forEach((url) => console.log(`  ${url}`));

  if (!submit) {
    console.log("\nDRY RUN — nothing sent. Re-run with --submit once public/<key>.txt is live.");
    return 0;
  }
  if (!key) {
    console.error("\nNo IndexNow key found. Add frontend/public/<key>.txt first.");
    return 1;
  }

  const response = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      host,
      key,
      keyLocation: `${company.site.origin}/${key}.txt`,
      urlList: urls,
    }),
  });

  console.log(`\nIndexNow responded: HTTP ${response.status}`);
  return response.ok || response.status === 202 ? 0 : 1;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    console.error(`IndexNow submission failed: ${error.message}`);
    process.exitCode = 1;
  });

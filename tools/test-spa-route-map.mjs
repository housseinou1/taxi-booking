#!/usr/bin/env node
/**
 * Simulates the generated nginx `map $uri $yala_spa_allowed` so the 404 rule is
 * verified before it ever reaches a server. Mirrors nginx semantics: `default 0`,
 * then the first matching regex wins.
 *
 * Usage: node tools/test-spa-route-map.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MAP = path.join(ROOT, "nginx/snippets/spa-routes.map");

const rules = [];
for (const raw of fs.readFileSync(MAP, "utf8").split("\n")) {
  const line = raw.trim();
  if (!line || line.startsWith("#") || line.startsWith("map ") || line === "}") continue;
  const lit = line.match(/^"(\/[^"]*)"\s+(\d+);$/);
  if (lit) {
    rules.push({ exact: lit[1], value: Number(lit[2]) });
    continue;
  }
  const re = line.match(/^~\^(\S+)\s+(\d+);$/);
  if (re) rules.push({ regex: new RegExp(re[1]), value: Number(re[2]) });
}

function evaluate(uri) {
  for (const rule of rules) {
    if (rule.exact !== undefined) {
      if (rule.exact === uri) return rule.value;
    } else if (rule.regex.test(uri)) {
      return rule.value;
    }
  }
  return 0; // default
}

const CITIES = [
  "nouakchott", "nouadhibou", "rosso", "atar", "kaedi", "kiffa", "nema",
  "aioun-el-atrouss", "aleg", "tidjikja", "selibaby", "zouerat", "akjoujt",
];

const mustAllow = [
  "/", "/about", "/contact", "/coverage", "/safety", "/privacy", "/terms",
  "/website/rider", "/website/driver", "/website/delivery", "/website/support",
  "/login", "/register", "/rider-dashboard", "/wallet", "/payment-setup",
  "/admin", "/admin/drivers/dashboard", "/admin/withdrawals", "/admin/roles",
  "/admin/some-brand-new-page", "/driver", "/driver/wallet", "/driver/deliveries",
  ...CITIES.map((c) => `/taxi-${c}`),
];

const must404 = [
  "/this-page-does-not-exist-xyz123",
  "/totally-fake/nested/page",
  "/taxi-nouakchot",
  "/taxi-atlantis",
  "/indexnow.txt",
  "/about-us",
  "/wp-admin",
  "/yala",
];

let failures = 0;
const check = (uri, expected, label) => {
  const actual = evaluate(uri);
  if (actual !== expected) {
    failures += 1;
    console.log(`FAIL ${label.padEnd(9)} ${uri} → ${actual} (expected ${expected})`);
  }
};

for (const uri of mustAllow) check(uri, 1, "allow");
for (const uri of must404) check(uri, 0, "404");

console.log(`rules parsed : ${rules.length}`);
console.log(`allowed probes: ${mustAllow.length} · 404 probes: ${must404.length}`);
console.log(failures === 0 ? "ALL MAP CHECKS PASSED" : `${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);

#!/usr/bin/env node
/**
 * Production build: patch CRA webpack, then react-scripts build, then the SEO steps.
 *
 * SEO (scripts/generate-seo-shells.js):
 *   1. before the build — refresh public/index.html (JSON-LD + <noscript>) and public/sitemap.xml;
 *   2. after the build — write one static shell per public URL into build/.
 * Best-effort: a failure logs a warning and never breaks the release.
 * STRICT_SEO=1 makes failures fatal; SKIP_SEO_SHELLS=1 skips both steps.
 */
const { execSync } = require("child_process");
const path = require("path");

const seo = require("./generate-seo-shells");

function runSeoStep(label, argv) {
  try {
    const code = seo.main(argv);
    if (code !== 0) throw new Error(`exit code ${code}`);
  } catch (error) {
    console.warn(`[seo] ${label} failed: ${error.message}`);
    if (process.env.STRICT_SEO === "1") throw error;
  }
}

if (process.env.SKIP_PATCH !== "1") {
  require("./patch-react-scripts-webpack");
}

const cwd = path.join(__dirname, "..");
const env = { ...process.env, NODE_ENV: "production", DISABLE_ESLINT_PLUGIN: "true" };

if (process.env.SKIP_SEO_SHELLS !== "1") {
  runSeoStep("pre-build head/sitemap", ["--home", "--sitemap"]);
}

execSync("npx react-scripts build", { stdio: "inherit", env, cwd, shell: true, windowsHide: true });

if (process.env.SKIP_SEO_SHELLS !== "1") {
  const buildDir = path.join(cwd, "build");
  runSeoStep("post-build static shells", [
    "--base",
    path.join(buildDir, "index.html"),
    "--out",
    buildDir,
  ]);
}

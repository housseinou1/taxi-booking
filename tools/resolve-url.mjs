#!/usr/bin/env node
/**
 * Resolves a redirecting / JS-resolved URL (e.g. a Facebook share link) to its
 * permanent destination, using the locally installed Chrome over the DevTools
 * Protocol. Read-only: it navigates and reads metadata, nothing else.
 *
 * Usage: node tools/resolve-url.mjs "https://www.facebook.com/share/1AS1g15WTB/"
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const CHROME = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].find((p) => fs.existsSync(p));

const TARGET = process.argv[2];
if (!CHROME || !TARGET) {
  console.error("Need Chrome and a URL argument.");
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.resolve(".qa-evidence/fb-resolve");
fs.mkdirSync(OUT, { recursive: true });

const port = 9550 + Math.floor(Math.random() * 200);
const profile = path.join(OUT, `_p${port}`);

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 0;
    const pending = new Map();
    ws.addEventListener("open", () =>
      resolve({
        send(method, params = {}) {
          const n = ++id;
          ws.send(JSON.stringify({ id: n, method, params }));
          return new Promise((res, rej) => pending.set(n, { res, rej }));
        },
        close: () => ws.close(),
      })
    );
    ws.addEventListener("error", reject);
    ws.addEventListener("message", (m) => {
      const d = JSON.parse(m.data);
      if (d.id && pending.has(d.id)) {
        const { res, rej } = pending.get(d.id);
        pending.delete(d.id);
        d.error ? rej(new Error(JSON.stringify(d.error))) : res(d.result);
      }
    });
  });
}

const child = spawn(
  CHROME,
  [
    "--headless=new",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--disable-gpu",
    "--hide-scrollbars",
    "about:blank",
  ],
  { stdio: "ignore" }
);

(async () => {
  for (let i = 0; i < 60; i += 1) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/json/version`)).ok) break;
    } catch {
      /* not ready */
    }
    await sleep(250);
  }

  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = list.find((t) => t.type === "page");
  const c = await connect(page.webSocketDebuggerUrl);
  await c.send("Page.enable");
  await c.send("Runtime.enable");
  await c.send("Page.navigate", { url: TARGET });
  await sleep(9000);

  const res = await c.send("Runtime.evaluate", {
    expression: `(() => {
      const m = (sel, attr) => {
        const el = document.querySelector(sel);
        return el ? el.getAttribute(attr) : null;
      };
      return {
        finalUrl: location.href,
        canonical: m('link[rel="canonical"]', 'href'),
        ogUrl: m('meta[property="og:url"]', 'content'),
        ogTitle: m('meta[property="og:title"]', 'content'),
        ogSiteName: m('meta[property="og:site_name"]', 'content'),
        ogType: m('meta[property="og:type"]', 'content'),
        alAndroid: m('meta[property="al:android:url"]', 'content'),
        alIos: m('meta[property="al:ios:url"]', 'content'),
        ogImage: m('meta[property="og:image"]', 'content'),
        ogDescription: m('meta[property="og:description"]', 'content'),
        checks: (() => {
          const t = document.body ? (document.body.innerText || '') : '';
          const html = document.documentElement.innerHTML || '';
          return {
            websiteYalataxi: /yalataxi\.live/i.test(html),
            websiteZawaj: /yala-zawaj\.live/i.test(html),
            phoneLocal: /22\s*11\s*43\s*73/.test(t) || /22\s*11\s*43\s*73/.test(html),
            whatsappUS: /929\s*303/.test(t) || /929\s*303/.test(html),
            sebkha: /sebkha/i.test(html),
            street0301: /0301/.test(html),
            nouakchott: /nouakchott/i.test(html),
            emailSupport: /support@/i.test(html)
          };
        })(),
        textSample: (document.body ? (document.body.innerText || '') : '').replace(/\s+/g, ' ').slice(0, 400),
        title: document.title
      };
    })()`,
    returnByValue: true,
  });

  const v = res.result?.value || {};
  console.log("requested   :", TARGET);
  for (const [k, val] of Object.entries(v)) {
    if (val) console.log(`${k.padEnd(12)}: ${val}`);
  }
  fs.writeFileSync(path.join(OUT, "resolved.json"), JSON.stringify({ target: TARGET, ...v }, null, 2));
  c.close();
  try {
    child.kill();
  } catch {
    /* ignore */
  }
  process.exit(0);
})().catch((e) => {
  console.error("RESOLVE FAILED:", e.message);
  process.exit(1);
});

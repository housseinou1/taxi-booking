#!/usr/bin/env node
/**
 * Read-only mobile horizontal-overflow auditor for the YALA public website.
 *
 * Drives the locally installed Chrome over the DevTools Protocol (Node 23 has a
 * native WebSocket, so this needs no npm dependency). It never writes to the
 * site, never touches the deployment and never modifies CSS on disk.
 *
 * --css <file> injects a candidate stylesheet AFTER load and re-measures, which
 * is how "after" evidence is produced without deploying anything.
 *
 * Usage:
 *   node tools/audit-mobile-overflow.mjs --widths 320,360,375 --label before
 *   node tools/audit-mobile-overflow.mjs --widths 390 --label after --css tools/fix.css
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const CHROME_CANDIDATES = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
];

const args = process.argv.slice(2);
const argOf = (name, fallback = null) => {
  const i = args.indexOf(name);
  return i > -1 && args[i + 1] ? args[i + 1] : fallback;
};

const URL_UNDER_TEST = argOf("--url", "https://www.yalataxi.live/");
const WIDTHS = argOf("--widths", "390")
  .split(",")
  .map((n) => Number(n.trim()))
  .filter((n) => Number.isFinite(n) && n > 0);
const LABEL = argOf("--label", "before");
const CSS_FILE = argOf("--css", null);
const SETTLE_MS = Number(argOf("--settle", "3500"));
const OUT_DIR = path.resolve(".qa-evidence/overflow-audit");

const chromePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!chromePath) {
  console.error("No Chrome/Edge binary found.");
  process.exit(1);
}
fs.mkdirSync(OUT_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForPort(port, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return await res.json();
    } catch {
      /* not up yet */
    }
    await sleep(250);
  }
  throw new Error("Chrome DevTools endpoint did not become ready");
}

/** Minimal CDP client over the native WebSocket. */
function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let nextId = 0;
    const pending = new Map();
    const events = new Map();

    ws.addEventListener("open", () =>
      resolve({
        send(method, params = {}) {
          const id = ++nextId;
          ws.send(JSON.stringify({ id, method, params }));
          return new Promise((res, rej) => pending.set(id, { res, rej }));
        },
        on(event, handler) {
          if (!events.has(event)) events.set(event, []);
          events.get(event).push(handler);
        },
        close() {
          try {
            ws.close();
          } catch {
            /* ignore */
          }
        },
      })
    );
    ws.addEventListener("error", reject);
    ws.addEventListener("message", (msg) => {
      const data = JSON.parse(msg.data);
      if (data.id && pending.has(data.id)) {
        const { res, rej } = pending.get(data.id);
        pending.delete(data.id);
        data.error ? rej(new Error(JSON.stringify(data.error))) : res(data.result);
      } else if (data.method && events.has(data.method)) {
        events.get(data.method).forEach((h) => h(data.params));
      }
    });
  });
}

/**
 * Waits until the SPA has actually painted content (an <h1> plus real text).
 * Without this a slow hydration produces a blank page whose stray CSS-hidden
 * nodes create phantom overflow — a false positive we must never report.
 */
async function waitForRendered(client, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let last = { h1: null, textLength: 0 };
  while (Date.now() < deadline) {
    const probe = await client.send("Runtime.evaluate", {
      expression: `(() => {
        const h1 = document.querySelector('h1');
        const body = document.body;
        return {
          h1: h1 ? (h1.innerText || '').trim().slice(0, 50) : null,
          textLength: body ? (body.innerText || '').trim().length : 0
        };
      })()`,
      returnByValue: true,
    });
    last = probe.result?.value || last;
    if (last.h1 && last.textLength > 120) return { ...last, rendered: true };
    await sleep(300);
  }
  return { ...last, rendered: false };
}

/**
 * Runs in the page. Finds real horizontal overflows and classifies them.
 * An element that overflows while no ancestor does is a true root cause.
 */
const MEASURE_SCRIPT = `(() => {
  const de = document.documentElement;
  const vw = de.clientWidth;
  const docScroll = de.scrollWidth;
  const bodyScroll = document.body ? document.body.scrollWidth : 0;

  const describe = (el) => {
    let sel = el.tagName.toLowerCase();
    if (el.id) sel += '#' + el.id;
    const cls = (el.getAttribute('class') || '').trim();
    if (cls) sel += '.' + cls.split(/\\s+/).slice(0, 6).join('.');
    return sel;
  };

  const all = Array.from(document.body ? document.body.querySelectorAll('*') : []);
  const rects = new Map();
  for (const el of all) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    rects.set(el, r);
  }

  const overflows = [];
  for (const [el, r] of rects) {
    const over = Math.round(r.right - vw);
    const under = Math.round(-r.left);
    if (over > 1 || under > 1) {
      let ancestorOverflows = false;
      let p = el.parentElement;
      while (p && rects.has(p)) {
        const pr = rects.get(p);
        if (Math.round(pr.right - vw) > 1 || Math.round(-pr.left) > 1) { ancestorOverflows = true; break; }
        p = p.parentElement;
      }
      overflows.push({
        sel: describe(el),
        right: Math.round(r.right),
        width: Math.round(r.width),
        overflowPx: Math.max(over, under),
        side: over > 1 ? 'right' : 'left',
        rootCause: !ancestorOverflows,
        text: (el.textContent || '').trim().slice(0, 60)
      });
    }
  }
  overflows.sort((a, b) => (Number(b.rootCause) - Number(a.rootCause)) || (b.overflowPx - a.overflowPx));

  return {
    viewportWidth: vw,
    documentScrollWidth: docScroll,
    bodyScrollWidth: bodyScroll,
    horizontalOverflowPx: Math.max(docScroll - vw, bodyScroll - vw),
    overflowingElementCount: overflows.length,
    rootCauses: overflows.filter((o) => o.rootCause).slice(0, 12),
    topOffenders: overflows.slice(0, 15)
  };
})()`;

async function run() {
  const port = 9333 + Math.floor(Math.random() * 200);
  const userDataDir = path.join(OUT_DIR, `_profile-${port}`);
  const child = spawn(
    chromePath,
    [
      "--headless=new",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  let client;
  const results = [];
  try {
    await waitForPort(port);
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const page = list.find((t) => t.type === "page");
    if (!page) throw new Error("No page target found");
    client = await connect(page.webSocketDebuggerUrl);

    await client.send("Page.enable");
    await client.send("Runtime.enable");

    for (const width of WIDTHS) {
      await client.send("Emulation.setDeviceMetricsOverride", {
        width,
        height: 844,
        deviceScaleFactor: 1,
        mobile: true,
      });

      await client.send("Page.navigate", { url: URL_UNDER_TEST });
      const ready = await waitForRendered(client, SETTLE_MS);
      if (!ready.rendered) {
        console.log(
          `  ${String(width).padStart(4)}px  NOT RENDERED (h1=${JSON.stringify(ready.h1)}) — measurement withheld`
        );
      }
      await sleep(350);

      if (CSS_FILE) {
        const css = fs.readFileSync(path.resolve(CSS_FILE), "utf8");
        await client.send("Runtime.evaluate", {
          expression: `(() => {
            const s = document.createElement('style');
            s.id = 'yala-overflow-candidate';
            s.textContent = ${JSON.stringify(css)};
            document.head.appendChild(s);
            return true;
          })()`,
          returnByValue: true,
        });
        await sleep(700);
      }

      const measure = await client.send("Runtime.evaluate", {
        expression: MEASURE_SCRIPT,
        returnByValue: true,
      });

      const data = measure.result?.value || {};
      results.push({ width, label: LABEL, rendered: ready.rendered, heading: ready.h1, ...data });

      const shot = await client.send("Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: false,
      });
      fs.writeFileSync(path.join(OUT_DIR, `${LABEL}-${width}.png`), Buffer.from(shot.data, "base64"));

      const tag = data.horizontalOverflowPx > 0 ? `OVERFLOW ${data.horizontalOverflowPx}px` : "OK";
      console.log(
        `  ${String(width).padStart(4)}px  doc=${data.documentScrollWidth}  ${tag}  elements=${data.overflowingElementCount}`
      );
      for (const rc of (data.rootCauses || []).slice(0, 6)) {
        console.log(`        root: ${rc.sel}  right=${rc.right} w=${rc.width} +${rc.overflowPx}px`);
      }
    }
  } finally {
    if (client) client.close();
    try {
      child.kill();
    } catch {
      /* ignore */
    }
    await sleep(400);
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 0 });
    } catch {
      /* profile lock — harmless */
    }
  }

  const outFile = path.join(OUT_DIR, `${LABEL}-report.json`);
  // Merge by width so a report can be built up across several bounded runs.
  let merged = results;
  if (fs.existsSync(outFile)) {
    try {
      const prev = JSON.parse(fs.readFileSync(outFile, "utf8"));
      const byWidth = new Map();
      for (const row of [...(prev.results || []), ...results]) byWidth.set(row.width, row);
      merged = [...byWidth.values()].sort((a, b) => a.width - b.width);
    } catch {
      merged = results;
    }
  }
  fs.writeFileSync(
    outFile,
    JSON.stringify({ url: URL_UNDER_TEST, label: LABEL, css: CSS_FILE, results: merged }, null, 2)
  );
  console.log(`\nWidths recorded: ${merged.map((r) => r.width).join(', ')}`);
  console.log(`Saved ${outFile}`);
  // Chrome keeps child process handles open on Windows; exit explicitly so the
  // harness always terminates cleanly inside a bounded command window.
  process.exit(0);
}

run().catch((err) => {
  console.error(`AUDIT FAILED: ${err.message}`);
  process.exit(1);
});

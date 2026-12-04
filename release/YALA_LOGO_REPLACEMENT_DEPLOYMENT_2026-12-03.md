# YALA Website — Corporate Logo Replacement — Deployment Report

**Date:** 2026-12-03 · **Status:** DEPLOYED TO PRODUCTION ✅
**Commit:** `3736d476` on `release/website-three-apps` (assets + code)
**Live bundle:** `main.fb6011e0.js` · index.html sha `8324f43859817326`

## What was deployed
New approved corporate logo (Mauritanian flag colors, YALA Technologies – Mauritania,
Arabic brand name, no slogans — the revision supplied in the final directive).

## Changes by area
| Area | Before | After |
|------|--------|-------|
| Header | Flag-circle emblem + text | New logo badge `<img>` (52px) + YALA text preserved |
| Footer | "Y" text mark | New logo badge (64px) + brand text preserved |
| Privacy page (`/privacy`) | `/yala-nav-logo.png` | New logo |
| favicon.ico | Old mark | Regenerated multi-size ICO (16/32/48) from new badge |
| PNG icons | CRA defaults | `icon-yala-mr-{48,192,512}.png` added + linked |
| apple-touch-icon | `yala-logo.png` | `yala-mr-apple-touch-icon.png` (180×180, white bg) |
| manifest.json | Old icon refs | New `icon-yala-mr-*` icons |
| og:image / twitter:image | `yala-logo.png` | `yala-technologies-mauritania-og.png` (1200×630 card) + og:image:alt, og:locale en_US/fr_MR/ar_MR |
| JSON-LD Organization | `yala-logo.png` | `logo` = new transparent PNG, `image` = OG card |
| websiteSeo.js (runtime) | same | same updates applied to live-DOM upserts |
| sitemap.xml | no image entries | `xmlns:image` + 2 image entries on homepage |
| llms.txt | — | New "Official logo and brand assets" section for AI crawlers |

## Assets created (all in `frontend/public/`, live 200)
- `yala-technologies-mauritania-logo.png` — badge cropped, white surround → transparent (741×681)
- `yala-technologies-mauritania-og.png` — 1200×630 white social card
- `icon-yala-mr-48/192/512.png` — square icons
- `yala-mr-apple-touch-icon.png` — 180×180 opaque
- `favicon.ico` — 16/32/48 ICO

## Deployment mechanics
- **Built in clean worktree** at `3736d476` (`.worktrees/logo-build`) — NOT the working
  tree, which contains Cline's uncommitted Rider-startup files (`App.js`,
  `apiFallback.js`, `session.js`). Zero interference with his work.
- Backup before deploy: `/home/yala/pre-logo-deploy-20261203-202400Z` (159M full build copy).
- **Deploy gotcha found & fixed:** `/opt/yala/frontend/build` is a docker **bind mount**
  into `yala-nginx-1` (`/usr/share/nginx/html`). Renaming the dir leaves the old dir mounted —
  contents must be replaced **in place**. Fixed: restored the mounted dir, `rm -rf` + `cp -a`
  new contents into it. Future deploys: never `mv` the build dir; update contents inside it.
- No CDN layer (Server: nginx direct). index.html served `no-store` — all visitors get it now.
  Hashed static assets are new filenames (cache-safe).

## Production verification (live https://www.yalataxi.live)
- index.html: og:image → og card, twitter:image, 2 PNG icon links, apple-touch-icon, JSON-LD logo ✅
- All 6 new assets: HTTP 200, real image/png bytes ✅
- sitemap.xml: 2 `mauritania` image entries ✅ · llms.txt: logo section ✅ · robots.txt: Allow / ✅
- Headless-Chrome screenshots (LIVE):
  - `release/screenshots/logo-after-desktop.png` — header badge visible
  - `release/screenshots/logo-after-mobile.png` (390px) — badge + YALA text
  - `release/screenshots/logo-after-footer.png` — footer badge
  - `release/screenshots/logo-before-{desktop,mobile}.png` — pre-deploy state
- `/privacy` returns new logo reference ✅

## Notes / flags
- The deployed bundle also surfaces previously-committed-but-undeployed homepage copy
  ("Ride • Delivery • On-Demand Services", "Created by: Housseinou Sakho CEO") — the prior
  live bundle was built from an older source. All changes present are from the committed
  release branch — same source the iOS/Android release builds use.
- Mobile ≤640px horizontal overflow is pre-existing (unchanged by this deploy).
- App-side logo refs (`/yala-logo.png` in Login/Register/App shell) intentionally untouched —
  those belong to the mobile applications; updating them ships with the next app release.
- Google Search Console reindex request: no access — recommend CEO/Kiro submit the updated
  sitemap + logo URL inspection in GSC.
- Rollback: `ssh root@142.93.99.142` → `cp -a /home/yala/pre-logo-deploy-20261203-202400Z/build/. /opt/yala/frontend/build/`

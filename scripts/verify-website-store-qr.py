#!/usr/bin/env python3
"""Verify the website's YALA store download links and their QR codes.

Checks performed:
  1. Every Google Play URL in frontend/src/website/AppDownloadSections.js is an
     HTTPS play.google.com listing for the expected package id.
  2. Every QR PNG in frontend/public/qr decodes to exactly that same URL, so a
     scan can never open a different (or broken) destination.
  3. Every Apple App Store URL that is wired in is an official HTTPS
     apps.apple.com listing whose QR asset decodes to exactly that same URL, so
     an App Store button and its QR code can never drift apart. An app without a
     public listing stays on the "Coming soon" gate and must not ship a URL.

Usage:
    python scripts/verify-website-store-qr.py            # offline checks
    python scripts/verify-website-store-qr.py --live      # + live listing check

Requires: pillow, pyzbar (pip install pillow pyzbar)
"""
from __future__ import annotations

import argparse
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
COMPONENT = ROOT / "frontend" / "src" / "website" / "AppDownloadSections.js"
PUBLIC = ROOT / "frontend" / "public"

EXPECTED_PACKAGES = {
    "rider": "com.yala.rider.mr",
    "driver": "com.yala.driver.mr",
    "delivery": "com.yala.delivery.mr",
}

APP_STORE_HOST = "apps.apple.com"
PLAY_HOST = "play.google.com"


def parse_block(source: str, name: str) -> dict[str, str]:
    """Return the string values of `export const <name> = { ... }`."""
    match = re.search(rf"export const {name} = \{{(.*?)\}};", source, re.S)
    if not match:
        sys.exit(f"FAIL could not find {name} in {COMPONENT}")
    body = match.group(1)
    found = {}
    for key, value in re.findall(r"(\w+):\s*(\"[^\"]*\"|null)", body):
        found[key] = "" if value == "null" else value.strip('"')
    return found


def decode_qr(path: Path) -> list[str]:
    try:
        from PIL import Image
        from pyzbar.pyzbar import decode
    except ImportError:
        sys.exit(
            "FAIL pillow/pyzbar missing. Install them first: pip install pillow pyzbar"
        )
    if not path.exists():
        sys.exit(f"FAIL missing QR asset: {path}")
    with Image.open(path) as image:
        return [item.data.decode("utf-8", errors="replace") for item in decode(image)]


def check_url(url: str, key: str) -> list[str]:
    errors = []
    parsed = urlparse(url)
    if parsed.scheme != "https":
        errors.append(f"{key}: URL is not HTTPS ({url})")
    if parsed.hostname != PLAY_HOST:
        errors.append(f"{key}: unexpected host {parsed.hostname!r}")
    expected_id = f"id={EXPECTED_PACKAGES[key]}"
    if expected_id not in parsed.query:
        errors.append(f"{key}: URL does not target {EXPECTED_PACKAGES[key]}")
    return errors


def live_check(url: str) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (YALA verify)"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            body = response.read(400_000).decode("utf-8", errors="replace")
            if response.status != 200:
                return f"HTTP {response.status}"
            if "We're sorry, the requested URL was not found" in body:
                return "listing not found"
            return "200 OK"
    except urllib.error.HTTPError as exc:
        return f"HTTP {exc.code}"
    except urllib.error.URLError as exc:
        return f"network error: {exc.reason}"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true", help="also fetch each public listing")
    args = parser.parse_args()

    source = COMPONENT.read_text(encoding="utf-8")
    play_urls = parse_block(source, "GOOGLE_PLAY_URLS")
    play_qr = parse_block(source, "GOOGLE_PLAY_QR")
    app_store_urls = parse_block(source, "APP_STORE_URLS")
    app_store_qr = parse_block(source, "APP_STORE_QR")

    failures: list[str] = []
    print("Google Play link + QR verification")
    print("-" * 62)

    for key, package_id in EXPECTED_PACKAGES.items():
        before = len(failures)
        url = play_urls.get(key, "")
        qr_asset = play_qr.get(key, "")
        if not url or not qr_asset:
            failures.append(f"{key}: missing URL or QR asset in AppDownloadSections.js")
            continue

        failures.extend(check_url(url, key))

        scanned = decode_qr(PUBLIC / qr_asset.lstrip("/"))
        if len(scanned) != 1:
            failures.append(f"{key}: QR {qr_asset} decoded {len(scanned)} payloads (expected 1)")
        elif scanned[0] != url:
            failures.append(f"{key}: QR opens {scanned[0]!r} but the button opens {url!r}")

        live = live_check(url) if args.live else "skipped (use --live)"
        status = "OK" if len(failures) == before else "FAIL"
        print(f"[{status}] {key:8} {package_id:22} QR={qr_asset} live={live}")
        print(f"         {url}")

    print("-" * 62)
    print("Apple App Store release gate")
    for key, url in app_store_urls.items():
        qr_asset = app_store_qr.get(key, "")
        if not url:
            if qr_asset:
                failures.append(f"{key}: App Store QR {qr_asset} shipped without a public URL")
            print(f"[HOLD] {key:8} no public listing yet -> site shows 'Coming soon on the App Store'")
            continue
        parsed = urlparse(url)
        if parsed.scheme != "https" or parsed.hostname != APP_STORE_HOST or len(parsed.path) <= 1:
            failures.append(f"{key}: App Store URL is not an official HTTPS apps.apple.com listing")
            print(f"[FAIL] {key:8} {url}")
            continue
        if not qr_asset:
            failures.append(f"{key}: App Store URL published without a matching QR asset")
            print(f"[FAIL] {key:8} {url} (no App Store QR asset)")
            continue
        scanned = decode_qr(PUBLIC / qr_asset.lstrip("/"))
        if len(scanned) != 1:
            failures.append(f"{key}: QR {qr_asset} decoded {len(scanned)} payloads (expected 1)")
        elif scanned[0] != url:
            failures.append(f"{key}: App Store QR opens {scanned[0]!r} but the button opens {url!r}")
        live = live_check(url) if args.live else "skipped (use --live)"
        status = "OK" if not failures else "FAIL"
        print(f"[{status}] {key:8} {url} QR={qr_asset} live={live}")

    print("-" * 62)
    if failures:
        print(f"RESULT: FAIL ({len(failures)} issue(s))")
        for failure in failures:
            print(f"  - {failure}")
        return 1
    print("RESULT: PASS - every published link matches its QR code and is HTTPS-only")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

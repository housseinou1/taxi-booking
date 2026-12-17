import { getPlatform } from "./platform";

/**
 * Safe-area handling for the YALA Driver and YALA Delivery home screens.
 *
 * Both native apps draw the web view edge to edge, so the notch / status bar / home indicator
 * sit on top of the page. CSS exposes the real insets through `env(safe-area-inset-*)`, but only
 * when the viewport meta tag contains `viewport-fit=cover`, and Android web views do not always
 * report them. This module:
 *   1. makes sure the viewport opts in to `viewport-fit=cover`,
 *   2. measures the insets the platform really reports,
 *   3. publishes them as `--yala-safe-top|right|bottom|left` CSS variables (with a conservative
 *      system-bar fallback for Android 15+ edge-to-edge when the web view reports nothing).
 *
 * It is only ever called from the Driver and Delivery home screens; Rider and Admin do not use it.
 */

export const ANDROID_FALLBACK_INSETS = Object.freeze({ top: 32, right: 0, bottom: 24, left: 0 });

const SIDES = ["top", "right", "bottom", "left"];

export function ensureViewportFitCover(doc = document) {
  const meta = doc.querySelector('meta[name="viewport"]');
  if (!meta) return false;
  const content = meta.getAttribute("content") || "";
  if (/viewport-fit\s*=\s*cover/i.test(content)) return false;
  const cleaned = content.replace(/,?\s*viewport-fit\s*=\s*[a-z]+/i, "").trim().replace(/,$/, "");
  meta.setAttribute("content", `${cleaned}${cleaned ? ", " : ""}viewport-fit=cover`);
  return true;
}

export function measureSafeArea(doc = document, win = window) {
  const probe = doc.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText =
    "position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;" +
    "padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) " +
    "env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);";
  doc.body.appendChild(probe);
  const style = win.getComputedStyle(probe);
  const insets = {
    top: parseFloat(style.paddingTop) || 0,
    right: parseFloat(style.paddingRight) || 0,
    bottom: parseFloat(style.paddingBottom) || 0,
    left: parseFloat(style.paddingLeft) || 0,
  };
  doc.body.removeChild(probe);
  return insets;
}

function androidMajorVersion(userAgent) {
  const match = /Android\s+(\d+)/i.exec(userAgent || "");
  return match ? Number(match[1]) : 0;
}

/**
 * Insets to apply. A measured value always wins; the Android fallback is only used for
 * Android 15+ (edge-to-edge is enforced there) when the web view reported no top/bottom inset.
 */
export function resolveSafeArea({ measured, platform, userAgent }) {
  const resolved = { ...measured };
  if (platform === "android" && androidMajorVersion(userAgent) >= 15) {
    if (!resolved.top) resolved.top = ANDROID_FALLBACK_INSETS.top;
    if (!resolved.bottom) resolved.bottom = ANDROID_FALLBACK_INSETS.bottom;
  }
  return resolved;
}

export function applySafeArea(insets, root = document.documentElement) {
  SIDES.forEach((side) => {
    root.style.setProperty(`--yala-safe-${side}`, `${Math.round(insets[side] || 0)}px`);
  });
}

let listenersBound = false;

export function initSafeArea() {
  if (typeof document === "undefined" || typeof window === "undefined") return null;
  ensureViewportFitCover();

  const update = () => {
    const insets = resolveSafeArea({
      measured: measureSafeArea(),
      platform: getPlatform(),
      userAgent: window.navigator?.userAgent,
    });
    applySafeArea(insets);
    return insets;
  };

  if (!listenersBound) {
    listenersBound = true;
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
  }
  return update();
}

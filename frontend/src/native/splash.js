/**
 * Native splash-screen control (Android + iOS, Capacitor).
 *
 * Startup contract for YALA Driver and YALA Rider:
 *
 *   1. The approved native splash screen (logo) is drawn by Android/iOS before
 *      a single line of web code runs.
 *   2. `SplashScreen.launchShowDuration` in capacitor.config.ts is a long value
 *      with `launchAutoHide: true`, so the splash can never stick forever even
 *      if the web layer fails to boot (native-side backstop).
 *   3. `App.js` calls `hideNativeSplash()` once — and only once — the secure
 *      session verdict is known AND the destination screen (dashboard or login)
 *      has already painted behind it.
 *
 * The user therefore sees: native splash -> dashboard (valid session) or
 * native splash -> login (no session). Nothing in between.
 *
 * Why this module exists: `launchShowDuration` used to be 2000 ms with
 * auto-hide, so the splash dropped exactly 2 s after launch no matter what the
 * session check was doing. On a real phone the verification round trip
 * (refresh + /auth/me across three fallback hosts) routinely outlived those 2 s,
 * which exposed the React "Checking your secure session..." card in between.
 *
 * This module only controls WHEN the approved splash stops covering the
 * WebView. It performs no authentication and grants no access.
 */

/**
 * Absolute ceiling for holding the native splash, matching the
 * `launchShowDuration` in capacitor.config.ts (native backstop). The web layer
 * normally hides the splash in well under a second.
 */
export const SPLASH_HARD_CAP_MS = 12000;

function getCapacitor() {
  if (typeof window === "undefined") return null;
  return window.Capacitor || null;
}

function getSplashPlugin() {
  const capacitor = getCapacitor();
  if (!capacitor) return null;

  const isNative =
    typeof capacitor.isNativePlatform === "function"
      ? capacitor.isNativePlatform()
      : false;
  if (!isNative) return null;

  const plugin = capacitor.Plugins && capacitor.Plugins.SplashScreen;
  if (!plugin || typeof plugin.hide !== "function") return null;

  return plugin;
}

/**
 * Background colour of the approved splash artwork, per application.
 * Used by the web layer so that the frames behind/after the native splash can
 * never show a white flash.
 */
export function getSplashBackgroundColor() {
  const capacitor = getCapacitor();
  const appId = capacitor && capacitor.config && capacitor.config.appId;
  if (appId === "com.yala.rider.mr") return "#00A651";
  if (appId === "com.yala.driver.mr") return "#0B1220";

  // Fall back to the stamped/package identity (same resolution order as
  // native/platform.js) without importing it, so this module stays dependency
  // free and cannot drag the app-type logic into a boot-time cycle.
  if (typeof window !== "undefined" && window.__YALA_APP_TYPE__ === "rider") {
    return "#00A651";
  }
  const type = process.env.REACT_APP_TYPE;
  return type === "rider" ? "#00A651" : "#0B1220";
}

let hidePromise = null;

/**
 * Hides the native splash screen. Safe to call on web (no-op), safe to call
 * more than once, and never throws.
 *
 * @returns {Promise<boolean>} true when the native splash was dismissed.
 */
export function hideNativeSplash() {
  if (hidePromise) return hidePromise;

  const plugin = getSplashPlugin();
  if (!plugin) {
    hidePromise = Promise.resolve(false);
    return hidePromise;
  }

  hidePromise = Promise.resolve()
    // No fade: the destination is already painted underneath, so animating it
    // would only add a visible intermediate frame.
    .then(() => plugin.hide({ fadeOutDuration: 0 }))
    .then(() => true)
    .catch(() => {
      // A rejected hide must never break startup. Allow a later retry (the
      // native auto-hide backstop still guarantees the splash goes away).
      hidePromise = null;
      return false;
    });

  return hidePromise;
}

/**
 * Test helper: forgets that the splash was already hidden.
 */
export function resetSplashState() {
  hidePromise = null;
}

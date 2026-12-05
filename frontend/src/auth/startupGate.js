/**
 * Startup session gate.
 *
 * `App` cannot render the Rider/Driver/Delivery shell until the session check
 * settles, so this gate exists to guarantee one thing: the check settles
 * EXACTLY ONCE and it ALWAYS settles.
 *
 * The verdict is also what releases the native splash screen
 * (`frontend/src/native/splash.js`), so a gate that never settles would now
 * leave the splash up. The timeout below is therefore the hard ceiling for the
 * whole startup experience, not just for a React screen.
 *
 * Regressions this guards against (both were seen on physical Android devices,
 * where the app stayed on the old "Checking your secure session..." card
 * indefinitely):
 *
 *  1. The failsafe timer used to be cancelled from a `finally` block that also
 *     ran on the early-exit paths (`if (!isMounted) return;`). When the async
 *     restore bailed out on any of those paths, `setSessionChecked(true)` never
 *     ran and the timer that could have released the screen had already been
 *     cleared — a permanent deadlock.
 *  2. The failsafe value came straight from `hasStoredAuthCredentials()`, which
 *     reads localStorage without a try/catch. On a WebView whose DOM storage is
 *     unavailable (evicted/corrupted profile) that throws inside the timer
 *     callback, which then aborts before releasing the gate. `probe()` below
 *     swallows storage errors and falls back to "no session".
 */

/**
 * Hard ceiling for the startup verdict. The session verification itself is
 * bounded to ~8 s (see STARTUP_RESTORE_BUDGET_MS in auth/session.js); this
 * leaves headroom for storage hydration on a slow device and then releases the
 * splash onto the retry screen. It is deliberately shorter than the native
 * splash backstop (SPLASH_HARD_CAP_MS = 12 s).
 */
export const STARTUP_GATE_TIMEOUT_MS = 10000;

function defaultTimers() {
  if (typeof window === "undefined") {
    return {
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (id) => clearTimeout(id),
    };
  }
  return {
    setTimeout: (fn, ms) => window.setTimeout(fn, ms),
    clearTimeout: (id) => window.clearTimeout(id),
  };
}

/**
 * Creates a single-shot gate.
 *
 * @param {Object} options
 * @param {Function} options.hasStoredCredentials - synchronous storage probe
 * @param {Function} options.onSettled - called once with the boolean verdict
 * @param {number} [options.timeoutMs] - hard failsafe (default 12s)
 * @param {Object} [options.timers] - injectable timers (tests)
 */
export function createStartupGate({
  hasStoredCredentials,
  onSettled,
  timeoutMs = STARTUP_GATE_TIMEOUT_MS,
  timers,
} = {}) {
  const clock = timers || defaultTimers();
  let settled = false;
  let timerId = null;

  const probe = () => {
    try {
      return Boolean(hasStoredCredentials && hasStoredCredentials());
    } catch (error) {
      // Secure storage / localStorage unavailable. Treat the session as missing
      // so the user reaches the login screen instead of a frozen splash. The
      // throw must never escape: it would leave `sessionChecked` false forever.
      return false;
    }
  };

  const settle = (authenticated, meta) => {
    if (settled) return false;
    settled = true;
    if (timerId !== null) {
      try {
        clock.clearTimeout(timerId);
      } catch (error) {
        // Clearing a timer must never block the verdict.
      }
      timerId = null;
    }
    if (typeof onSettled === "function") {
      if (meta) {
        onSettled(Boolean(authenticated), meta);
      } else {
        onSettled(Boolean(authenticated));
      }
    }
    return true;
  };

  timerId = clock.setTimeout(() => {
    timerId = null;
    // The failsafe never *proves* a session is valid — only that we ran out of
    // time — so it never authenticates. It releases the screen and reports why,
    // which lets the UI offer "Retry" instead of signing the user out.
    const hasCredentials = probe();
    settle(false, { reason: hasCredentials ? "timeout" : "none" });
  }, timeoutMs);

  return {
    settle,
    probe,
    isSettled: () => settled,
    // Only called when the component unmounts: the verdict is no longer needed.
    dispose: () => {
      if (settled || timerId === null) return;
      try {
        clock.clearTimeout(timerId);
      } catch (error) {
        // ignore
      }
      timerId = null;
    },
  };
}

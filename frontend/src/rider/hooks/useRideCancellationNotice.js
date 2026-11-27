import { useCallback, useEffect, useRef, useState } from "react";

export const RIDE_CANCELLED_MESSAGE = "Ride cancelled";
export const RIDE_CANCELLED_TOAST_MS = 5000;

// The registry only exists to stop a *duplicate* cancellation event from
// re-showing the banner. A ride can only be cancelled once, so keeping the last
// few ride ids is enough; the cap prevents unbounded growth in long sessions.
const MAX_TRACKED_CANCELLATIONS = 50;

function toCancellationKey(rideId) {
  if (rideId === null || rideId === undefined || rideId === "") {
    return "active-ride";
  }
  return String(rideId);
}

/**
 * Single-shot "Ride cancelled" banner state.
 *
 * The rider screen learns about a cancellation from up to four places that can
 * fire within a few hundred milliseconds of each other:
 *   1. the cancel API response (`onCancelSuccess`),
 *   2. a WebSocket `ride_status_update` / `ride_cancelled` frame,
 *   3. the 3-second active-ride poll (possibly still in flight),
 *   4. the app-resume / visibility refresh.
 *
 * Before this hook, every one of those paths wrote the message and armed its
 * own dismissal timer. A late duplicate arriving after a timer had already
 * cleared the message re-armed it, which produced the flashing banner. The hook
 * now guarantees:
 *   - at most one notification per ride id (`notifyCancellation` returns false
 *     for repeats),
 *   - a single dismissal timer that is never restarted while the banner is up,
 *   - exact timer cleanup on unmount.
 */
export default function useRideCancellationNotice({
  durationMs = RIDE_CANCELLED_TOAST_MS,
} = {}) {
  const [message, setMessage] = useState("");
  const timerRef = useRef(null);
  const handledKeysRef = useRef(new Set());

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const dismiss = useCallback(() => {
    clearTimer();
    setMessage((current) => (current === RIDE_CANCELLED_MESSAGE ? "" : current));
  }, [clearTimer]);

  const notifyCancellation = useCallback(
    (rideId) => {
      const key = toCancellationKey(rideId);
      if (handledKeysRef.current.has(key)) {
        return false;
      }

      handledKeysRef.current.add(key);
      if (handledKeysRef.current.size > MAX_TRACKED_CANCELLATIONS) {
        const oldestKey = handledKeysRef.current.values().next().value;
        handledKeysRef.current.delete(oldestKey);
      }

      // Never restart a live dismissal window: a duplicate event must not
      // extend or re-trigger the banner.
      if (timerRef.current === null) {
        setMessage(RIDE_CANCELLED_MESSAGE);
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          setMessage((current) => (current === RIDE_CANCELLED_MESSAGE ? "" : current));
        }, durationMs);
      }

      return true;
    },
    [durationMs]
  );

  useEffect(() => clearTimer, [clearTimer]);

  return { message, notifyCancellation, dismiss };
}

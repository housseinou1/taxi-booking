import React from "react";
import "./AvailabilitySwitch.css";

/**
 * AvailabilitySwitch — single Lyft-style Online/Offline control for drivers.
 *
 * One prominent segmented switch replaces separate status chips and "Go
 * Online/Offline" buttons: the knob sits on the active side, the whole control
 * is a tap target, and every transition shows a loading state inside the same
 * shell so the driver always sees a truthful in-flight state.
 *
 * The rendered state is driven exclusively by the server-confirmed `isOnline`
 * prop — the parent never shows Online optimistically.
 *
 * Props:
 * - isOnline: boolean — server-confirmed availability
 * - loading: boolean — toggle request in flight
 * - disabled: boolean — e.g. unapproved account
 * - onToggle: function — invoked on tap
 * - blockedHint: string|null — why going online is unavailable (documents, city)
 */
export default function AvailabilitySwitch({
  isOnline = false,
  loading = false,
  disabled = false,
  onToggle,
  blockedHint = "",
}) {
  const stateClass = loading
    ? "is-loading"
    : isOnline
      ? "is-online"
      : "is-offline";

  return (
    <div className="availability-switch-wrap">
      <button
        type="button"
        className={`availability-switch ${stateClass}`}
        role="switch"
        aria-checked={isOnline}
        aria-busy={loading}
        aria-label={
          loading
            ? "Updating availability"
            : isOnline
              ? "Online — tap to go offline"
              : "Offline — tap to go online"
        }
        disabled={disabled || loading}
        onClick={onToggle}
      >
        <span className="availability-switch__shell">
          <span className="availability-switch__knob" aria-hidden="true">
            {loading ? <span className="availability-switch__spinner" /> : null}
          </span>
          <span
            className={`availability-switch__option availability-switch__option--offline${
              !isOnline && !loading ? " is-active" : ""
            }`}
          >
            Offline
          </span>
          <span
            className={`availability-switch__option availability-switch__option--online${
              isOnline && !loading ? " is-active" : ""
            }`}
          >
            Online
          </span>
          {loading ? (
            <span className="availability-switch__loading-label">Updating…</span>
          ) : null}
        </span>
      </button>
      {blockedHint ? (
        <p className="availability-switch__hint" role="note">
          {blockedHint}
        </p>
      ) : null}
    </div>
  );
}

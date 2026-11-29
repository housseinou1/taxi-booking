import React, { useState } from "react";

/**
 * GoOnlineButton — Lyft-style hero toggle for driver online/offline status.
 *
 * YALA Technologies branding: Mauritanian green + gold accents + white text.
 * Nearly full-width pill with a steering-wheel icon, large bold label, and
 * a clearly distinguishable dark/gold state while online.
 *
 * Props:
 * - isOnline: boolean - current online status
 * - loading: boolean - whether toggle is in progress (blocks repeats)
 * - onToggle: function - called when button is pressed
 * - disabled: boolean - additional external gate (e.g. missing documents)
 */
export default function GoOnlineButton({
  isOnline,
  loading,
  onToggle,
  disabled = false,
}) {
  const [pressed, setPressed] = useState(false);
  const isDisabled = disabled || loading;

  const label = loading
    ? "Updating..."
    : isOnline
      ? "GO OFFLINE"
      : "GO ONLINE";

  const palette = isOnline
    ? {
        background: "#13233A",
        border: "2px solid #F5B70A",
        shadow: "0 4px 16px rgba(19,35,58,0.45)",
        iconColor: "#F5B70A",
        textColor: "#FFFFFF",
        subText: "Online — receiving requests",
      }
    : {
        background: "linear-gradient(135deg, #00A651 0%, #007A3D 100%)",
        border: "2px solid rgba(245,183,10,0.9)",
        shadow: "0 6px 20px rgba(0,166,81,0.45)",
        iconColor: "#FFD33D",
        textColor: "#FFFFFF",
        subText: "Tap to start receiving trips",
      };

  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={isDisabled}
      aria-label={isOnline ? "Go offline" : "Go online"}
      aria-pressed={isOnline}
      aria-busy={loading || undefined}
      onTouchStart={() => setPressed(true)}
      onTouchEnd={() => setPressed(false)}
      onMouseDown={() => setPressed(true)}
      onMouseUp={() => setPressed(false)}
      onMouseLeave={() => setPressed(false)}
      style={{
        ...styles.button,
        background: palette.background,
        border: palette.border,
        boxShadow: isDisabled ? "none" : palette.shadow,
        color: palette.textColor,
        opacity: isDisabled ? 0.55 : 1,
        transform: pressed && !isDisabled ? "scale(0.97)" : "scale(1)",
        cursor: isDisabled ? "not-allowed" : "pointer",
      }}
    >
      {loading ? (
        <span style={styles.spinner} aria-hidden="true" />
      ) : (
        <span style={{ ...styles.iconWrap, color: palette.iconColor }} aria-hidden="true">
          <SteeringWheelIcon />
        </span>
      )}
      <span style={styles.labelGroup}>
        <span style={{ ...styles.label, color: palette.textColor }}>{label}</span>
        {!loading && (
          <span style={styles.subLabel}>{palette.subText}</span>
        )}
      </span>
    </button>
  );
}

/** Simple steering-wheel glyph (circle + hub + three spokes). */
function SteeringWheelIcon() {
  return (
    <svg
      width="30"
      height="30"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none" />
      <path d="M12 3v6.4" />
      <path d="M4.3 15.8 9.6 13.6" />
      <path d="M19.7 15.8 14.4 13.6" />
    </svg>
  );
}

const styles = {
  button: {
    width: "100%",
    minHeight: 72,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    borderRadius: 999,
    padding: "10px 24px",
    fontFamily: "inherit",
    WebkitTapHighlightColor: "transparent",
    touchAction: "manipulation",
    userSelect: "none",
    transition:
      "background 150ms ease, transform 100ms ease, opacity 150ms ease, box-shadow 150ms ease",
  },
  iconWrap: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  labelGroup: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    lineHeight: 1.15,
  },
  label: {
    fontSize: 21,
    fontWeight: 800,
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  subLabel: {
    fontSize: 12.5,
    fontWeight: 500,
    color: "rgba(255,255,255,0.82)",
    letterSpacing: 0.2,
  },
  spinner: {
    width: 24,
    height: 24,
    border: "3px solid rgba(255,255,255,0.3)",
    borderTopColor: "#fff",
    borderRadius: "50%",
    animation: "spin 0.6s linear infinite",
  },
};

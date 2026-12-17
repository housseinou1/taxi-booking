import React from "react";
import "./OnlineIndicator.css";

export default function OnlineIndicator({ isOnline, onToggle }) {
  if (!isOnline) return null;
  return (
    <button
      type="button"
      className="online-indicator"
      onClick={onToggle}
      aria-label="Go Offline"
    >
      <span className="online-indicator__dot" aria-hidden="true" />
      <span className="online-indicator__text">ONLINE</span>
    </button>
  );
}

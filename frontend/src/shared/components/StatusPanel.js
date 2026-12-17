import React from "react";
import "./StatusPanel.css";

export default function StatusPanel({ isOnline, activeTrip, onExpand, isExpanded, appType }) {
  const label = isOnline
    ? appType === "driver"
      ? "Yala Driver - Online"
      : "Yala Delivery - Online"
    : "Offline";
  return (
    <div className={`status-panel${isExpanded ? " status-panel--expanded" : ""}`}
      onClick={onExpand}
      role="button"
      tabIndex={0}
      aria-label={isExpanded ? "Collapse status panel" : "Expand status panel"}
    >
      <div className="status-panel__summary">
        <span className="status-panel__status">{label}</span>
      </div>
      {isExpanded && (
        <div className="status-panel__body">
          {activeTrip ? (
            <div className="status-panel__trip-info">
              <span className="status-panel__trip-label">Active {appType === "driver" ? "Ride" : "Delivery"}</span>
              <span className="status-panel__trip-destination">{activeTrip.destination || "—"}</span>
            </div>
          ) : (
            <div className="status-panel__empty">
              <span className="status-panel__empty-icon" role="img" aria-label="Ready">🟢</span>
              <span className="status-panel__empty-text">Ready for {appType === "driver" ? "rides" : "deliveries"}</span>
            </div>
          )}
        </div>
      )}
      <div className="status-panel__handle" aria-hidden="true">
        <div className="status-panel__handle-bar" />
      </div>
    </div>
  );
}

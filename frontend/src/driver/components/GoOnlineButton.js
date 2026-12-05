import React from "react";
import { useTranslation } from "react-i18next";
import Icon from "../../design-system/components/Icon";
import "./GoOnlineButton.css";

/**
 * Single Lyft-style availability control.
 *
 * The label/state are driven ONLY by the server-confirmed `isOnline` prop —
 * the button never shows "Online" optimistically. While `loading` is true the
 * button is disabled and shows a spinner until the backend confirms the state
 * change. All eligibility/document checks happen in the parent before
 * `onToggle` is invoked.
 */
export default function GoOnlineButton({ isOnline, loading, disabled, onToggle }) {
  const { t } = useTranslation();

  return (
    <button
      type="button"
      className={`driver-go-online${isOnline ? " driver-go-online--online" : ""}`}
      onClick={onToggle}
      disabled={disabled || loading}
      aria-pressed={isOnline}
      aria-label={isOnline ? t("driverHome.goOfflineAria") : t("driverHome.goOnlineAria")}
    >
      {loading ? (
        <span className="driver-go-online__spinner" aria-hidden="true" />
      ) : isOnline ? (
        <span className="driver-go-online__live-dot" aria-hidden="true" />
      ) : (
        <span className="driver-go-online__icon" aria-hidden="true">
          <Icon name="navigation" size={22} />
        </span>
      )}
      <span className="driver-go-online__text">
        <span className="driver-go-online__label">
          {loading ? t("driverHome.connecting") : isOnline ? t("driverHome.online") : t("driverHome.goOnline")}
        </span>
        {isOnline && !loading && (
          <span className="driver-go-online__hint">{t("driverHome.tapToGoOffline")}</span>
        )}
      </span>
    </button>
  );
}

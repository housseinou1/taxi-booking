import React from "react";
import { useTranslation } from "react-i18next";
import { DeliveryBoxIcon, SteeringWheelIcon } from "./AvailabilityIcons";
import { AVAILABILITY_LABELS } from "../utils/availabilityLabels";
import "./GoOnlineButton.css";

/**
 * Large GO ONLINE button, shown at the bottom of the home screen while the account is offline.
 *
 * It is only rendered while offline: once online the screen shows the compact ONLINE indicator
 * instead (tap it, or open the menu, to go offline), so there is no permanent GO OFFLINE button.
 *
 * The state is driven ONLY by the server-confirmed `isOnline` prop — the button never shows
 * "online" optimistically. While `loading` is true it is disabled and shows a spinner until the
 * backend confirms the change. All eligibility/document checks happen in the parent before
 * `onToggle` is invoked. Going online is silent: no dialog, no confirmation, no sound here.
 *
 * `variant="driver"` shows a steering wheel, `variant="delivery"` a delivery box.
 */
export default function GoOnlineButton({
  isOnline = false,
  loading = false,
  disabled = false,
  onToggle,
  variant = "driver",
  label,
  loadingLabel,
}) {
  const { t } = useTranslation();
  // GO ONLINE is shown in English in every language.
  const text = label || (isOnline ? t("driverHome.tapToGoOffline") : AVAILABILITY_LABELS.goOnline);
  const Icon = variant === "delivery" ? DeliveryBoxIcon : SteeringWheelIcon;

  return (
    <button
      type="button"
      className={`driver-go-online driver-go-online--${variant}${isOnline ? " driver-go-online--online" : ""}`}
      onClick={onToggle}
      disabled={disabled || loading}
      aria-pressed={isOnline}
      aria-label={loading ? undefined : text}
    >
      {loading ? (
        <span className="driver-go-online__spinner" aria-hidden="true" />
      ) : (
        <span className="driver-go-online__icon" aria-hidden="true">
          <Icon size={28} />
        </span>
      )}
      <span className="driver-go-online__label">
        {loading ? loadingLabel || t("driverHome.connecting") : text}
      </span>
    </button>
  );
}

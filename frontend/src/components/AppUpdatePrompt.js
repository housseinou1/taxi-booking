import React, { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { getAppType } from "../native/platform";
import { UPDATE_SEVERITY } from "../native/appUpdate";
import "./AppUpdatePrompt.css";

const APP_LOGOS = {
  rider: "/yala-rider-logo.png",
  driver: "/yala-driver-logo.png",
  delivery: "/yala-delivery-logo.png",
};

const APP_NAMES = {
  rider: "Yala Rider",
  driver: "Yala Driver",
  delivery: "Yala Delivery",
};

function resolveNotes(notes, language, fallback) {
  if (!notes || typeof notes !== "object") return fallback;
  const lang = String(language || "").slice(0, 2);
  return notes[lang] || notes.en || Object.values(notes)[0] || fallback;
}

/**
 * Store update prompt. `info` is the descriptor returned by
 * native/appUpdate.js `checkForAppUpdate()`.
 *
 *   severity "critical"  → blocking dialog, no Later/dismiss
 *   severity "important" → emphasized, Later allowed
 *   severity "normal"    → optional, Later allowed
 */
export default function AppUpdatePrompt({
  info,
  busy = false,
  downloaded = false,
  onUpdate,
  onLater,
}) {
  const { t, i18n } = useTranslation();
  const critical = info?.severity === UPDATE_SEVERITY.CRITICAL;

  // Block the page behind critical updates (no accidental dismissal).
  useEffect(() => {
    if (!critical) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [critical]);

  if (!info) return null;

  const appType = getAppType();
  const logoSrc = APP_LOGOS[appType] || "/yala-logo.png";
  const appName = APP_NAMES[appType] || "Yala";
  const notes = resolveNotes(
    info.notes,
    i18n.language,
    t("updates.defaultNotes")
  );

  return (
    <div
      className={`app-update-backdrop${critical ? " app-update-backdrop--blocking" : ""}`}
      role="presentation"
    >
      <div
        className={`app-update-card app-update-card--${info.severity || "normal"}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="app-update-title"
        aria-describedby="app-update-notes"
      >
        <img className="app-update-logo" src={logoSrc} alt={`${appName} logo`} />

        <h2 id="app-update-title" className="app-update-title">
          {t("updates.title")}
        </h2>

        <p className="app-update-version">
          {t("updates.versionLabel", { version: info.latestVersion })}
        </p>

        {info.severity === UPDATE_SEVERITY.IMPORTANT && (
          <p className="app-update-badge app-update-badge--important">
            {t("updates.important")}
          </p>
        )}
        {critical && (
          <p className="app-update-badge app-update-badge--critical">
            {t("updates.critical")}
          </p>
        )}

        <p id="app-update-notes" className="app-update-notes">
          {notes}
        </p>

        {downloaded && (
          <p className="app-update-downloaded">{t("updates.downloaded")}</p>
        )}

        <div className="app-update-actions">
          <button
            type="button"
            className="app-update-btn app-update-btn--primary"
            onClick={onUpdate}
            disabled={busy}
          >
            {busy
              ? t("updates.updating")
              : downloaded
                ? t("updates.restart")
                : t("updates.updateNow")}
          </button>
          {!critical && (
            <button
              type="button"
              className="app-update-btn app-update-btn--ghost"
              onClick={onLater}
              disabled={busy}
            >
              {t("updates.later")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

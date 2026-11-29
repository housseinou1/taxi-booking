import React from "react";

/**
 * Official public Google Play listings. These are the only Android download
 * URLs used by the website; QR assets below encode exactly the same HTTPS URL.
 */
export const GOOGLE_PLAY_URLS = {
  rider: "https://play.google.com/store/apps/details?id=com.yala.rider.mr",
  driver: "https://play.google.com/store/apps/details?id=com.yala.driver.mr",
  delivery: "https://play.google.com/store/apps/details?id=com.yala.delivery.mr",
};

const APPS = [
  {
    key: "rider",
    logo: "/yala-rider-logo.png",
    qr: "/qr/google-play-rider.png",
    nameKey: "appRiderName",
    descKey: "appRiderDesc",
    appleNoteKey: "appStoreRiderNote",
  },
  {
    key: "driver",
    logo: "/yala-driver-logo.png",
    qr: "/qr/google-play-driver.png",
    nameKey: "appDriverName",
    descKey: "appDriverDesc",
    appleNoteKey: "appStoreDriverNote",
  },
  {
    key: "delivery",
    logo: "/yala-delivery-logo.png",
    qr: "/qr/google-play-delivery.png",
    nameKey: "appDeliveryName",
    descKey: "appDeliveryDesc",
    appleNoteKey: "appStoreDeliveryNote",
  },
];

/**
 * Three equal download panels. Google Play is active for every app; Apple
 * controls stay inert until each public apps.apple.com listing is approved.
 * No App Store or TestFlight anchor is ever rendered here.
 */
export default function AppDownloadSections({ t = (key) => key }) {
  return (
    <section className="ys-app-download" id="download-apps" aria-labelledby="ys-apps-title">
      <div className="ys-wrap">
        <div className="ys-app-download__head">
          <span className="ys-app-download__eyebrow">{t("downloadAppEyebrow")}</span>
          <h2 id="ys-apps-title">{t("downloadSectionTitle")}</h2>
          <p>{t("downloadSectionLead")}</p>
        </div>

        <div className="ys-app-download__grid">
          {APPS.map((app) => {
            const name = t(app.nameKey);
            const playUrl = GOOGLE_PLAY_URLS[app.key];
            const id = `app-download-${app.key}`;

            return (
              <section
                key={app.key}
                className={`ys-app-panel ys-app-panel--${app.key}`}
                data-testid={id}
                aria-labelledby={`${id}-title`}
              >
                <span className="ys-app-panel__flag" aria-hidden="true">
                  <i className="ys-app-panel__flag-green" />
                  <i className="ys-app-panel__flag-gold" />
                  <i className="ys-app-panel__flag-red" />
                </span>

                <div className="ys-app-panel__head">
                  <span className="ys-app-panel__logo">
                    <img src={app.logo} alt={`${name} logo`} />
                  </span>
                  <span className="ys-app-panel__title-wrap">
                    <span className="ys-app-panel__kicker">{t("downloadAppEyebrow")}</span>
                    <h3 id={`${id}-title`}>{name}</h3>
                  </span>
                </div>

                <p className="ys-app-panel__desc">{t(app.descKey)}</p>

                <div className="ys-app-panel__platform-labels" aria-label={t("downloadPlatformsLabel")}>
                  <span>{t("androidPlatform")}</span>
                  <span>{t("iphoneIos")}</span>
                </div>

                <div className="ys-app-panel__badges" aria-label={`${t("downloadBadgesLabel")} — ${name}`}>
                  <a
                    className="ys-store-download"
                    data-testid={`google-play-badge-${app.key}`}
                    href={playUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${t("getItOnGooglePlay")} — ${name}`}
                  >
                    <img src="/badges/google-play-badge.png" alt={t("getItOnGooglePlay")} />
                  </a>

                  <span
                    className="ys-store-download ys-store-download--disabled"
                    data-testid={`app-store-badge-${app.key}`}
                    role="button"
                    tabIndex={-1}
                    aria-disabled="true"
                    aria-label={`${t("downloadOnAppStore")} — ${name} — ${t("appStoreComingSoon")}`}
                  >
                    <img src="/badges/app-store-badge.svg" alt="" />
                  </span>
                </div>

                <p className="ys-app-panel__apple-note">{t(app.appleNoteKey)}</p>

                <div className="ys-app-panel__qr-grid" aria-label={`${t("downloadQrLabel")} — ${name}`}>
                  <div className="ys-qr-card ys-qr-card--google">
                    <a
                      className="ys-qr-card__code"
                      data-testid={`google-play-qr-${app.key}`}
                      href={playUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${t("googlePlayQrLabel")} — ${name}`}
                    >
                      <img
                        src={app.qr}
                        alt={`${t("googlePlayQrLabel")} — ${name}`}
                        width="636"
                        height="636"
                      />
                    </a>
                    <strong>Google Play</strong>
                    <span className="ys-qr-card__platform">{t("androidPlatform")}</span>
                    <span className="ys-qr-card__hint">{t("scanToDownload")}</span>
                    <a
                      className="ys-qr-card__link"
                      href={playUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t("openGooglePlay")}
                    </a>
                  </div>

                  <div
                    className="ys-qr-card ys-qr-card--disabled"
                    data-testid={`app-store-qr-${app.key}`}
                    role="group"
                    aria-disabled="true"
                    aria-label={`${t("appStoreQrLabel")} — ${name}`}
                    title={t("appStoreQrComingSoon")}
                  >
                    <div className="ys-qr-placeholder" aria-hidden="true">
                      <span>QR</span>
                      <small>{t("appStoreComingSoon")}</small>
                    </div>
                    <strong>App Store</strong>
                    <span className="ys-qr-card__platform">{t("iphoneIos")}</span>
                    <span className="ys-qr-card__hint">{t("appStoreComingSoon")}</span>
                  </div>
                </div>

                <p className="ys-app-panel__scan-note">
                  <span aria-hidden="true">▦</span> {t("scanToDownload")}
                </p>
              </section>
            );
          })}
        </div>
      </div>
    </section>
  );
}

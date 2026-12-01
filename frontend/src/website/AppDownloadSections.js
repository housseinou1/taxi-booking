import React from "react";

/**
 * Official public Google Play listings. These are the only Android download
 * URLs used by the website. The QR assets in frontend/public/qr encode exactly
 * the same HTTPS URL and are verified by scripts/verify-website-store-qr.py.
 */
export const GOOGLE_PLAY_URLS = {
  rider: "https://play.google.com/store/apps/details?id=com.yala.rider.mr",
  driver: "https://play.google.com/store/apps/details?id=com.yala.driver.mr",
  delivery: "https://play.google.com/store/apps/details?id=com.yala.delivery.mr",
};

/** QR image assets, generated from the URL above (one per app). */
export const GOOGLE_PLAY_QR = {
  rider: "/qr/google-play-rider.png",
  driver: "/qr/google-play-driver.png",
  delivery: "/qr/google-play-delivery.png",
};

/**
 * Apple App Store release gate.
 *
 * All three iOS builds are submitted to Apple and awaiting review, so there is
 * no public apps.apple.com listing to link to yet. Each value stays `null` and
 * the website renders an inert "Coming soon on the App Store" control plus a
 * placeholder QR panel instead of a button that would lead nowhere.
 *
 * Activating one app later is a single-line change: paste its verified public
 * listing (for example "https://apps.apple.com/mr/app/yala-rider/id0000000000"),
 * drop the matching QR asset into frontend/public/qr, and set APP_STORE_QR for
 * that key. isApprovedAppStoreUrl() refuses anything that is not an HTTPS
 * apps.apple.com listing.
 */
export const APP_STORE_URLS = {
  rider: null,
  driver: null,
  delivery: null,
};

/** Apple QR assets — set together with APP_STORE_URLS when a listing goes live. */
export const APP_STORE_QR = {
  rider: null,
  driver: null,
  delivery: null,
};

const APP_STORE_HOST = "apps.apple.com";

/**
 * True only for a live HTTPS App Store listing on the official Apple host.
 * Anything else (null, TestFlight, http://, third-party store) keeps the
 * "coming soon" state so the site can never ship a dead App Store control.
 */
export function isApprovedAppStoreUrl(url) {
  if (typeof url !== "string" || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    return (
      parsed.protocol === "https:" &&
      parsed.hostname === APP_STORE_HOST &&
      parsed.pathname !== "/" &&
      parsed.pathname.length > 1
    );
  } catch {
    return false;
  }
}

const APPS = [
  {
    key: "rider",
    logo: "/yala-rider-logo.png",
    nameKey: "appRiderName",
    titleKey: "appRiderSectionTitle",
  },
  {
    key: "driver",
    logo: "/yala-driver-logo.png",
    nameKey: "appDriverName",
    titleKey: "appDriverSectionTitle",
  },
  {
    key: "delivery",
    logo: "/icon-delivery-512.png",
    nameKey: "appDeliveryName",
    titleKey: "appDeliverySectionTitle",
  },
];

/**
 * Three clean download sections — Rider (passengers), Driver (drivers) and
 * Delivery (couriers). Google Play is fully active for every app. Apple
 * controls stay inert and labelled "Coming soon on the App Store" until each
 * public apps.apple.com listing is verified, so no App Store or TestFlight
 * anchor is ever rendered before approval.
 */
export default function AppDownloadSections({ t = (key) => key }) {
  return (
    <section className="ys-app-download" id="download-apps" aria-labelledby="ys-apps-title">
      <div className="ys-wrap">
        <div className="ys-app-download__head">
          <h2 id="ys-apps-title">{t("downloadSectionTitle")}</h2>
          <p>{t("downloadSectionLead")}</p>
          <p className="ys-app-download__note">{t("downloadGlobalNote")}</p>
        </div>

        <div className="ys-app-download__grid">
          {APPS.map((app) => {
            const name = t(app.nameKey);
            const title = t(app.titleKey);
            const playUrl = GOOGLE_PLAY_URLS[app.key];
            const playQr = GOOGLE_PLAY_QR[app.key];
            const appleUrl = APP_STORE_URLS[app.key];
            const appleQr = APP_STORE_QR[app.key];
            const appleLive = isApprovedAppStoreUrl(appleUrl);
            const id = `app-download-${app.key}`;

            return (
              <article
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
                  <div className="ys-app-panel__title-wrap">
                    <span className="ys-app-panel__kicker">{t("downloadAppEyebrow")}</span>
                    <h3 id={`${id}-title`}>{title}</h3>
                  </div>
                </div>

                <div className="ys-app-panel__badges" aria-label={`${t("downloadBadgesLabel")} — ${title}`}>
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

                  {appleLive ? (
                    <a
                      className="ys-store-download"
                      data-testid={`app-store-badge-${app.key}`}
                      href={appleUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${t("downloadOnAppStore")} — ${name}`}
                    >
                      <img src="/badges/app-store-badge.svg" alt={t("downloadOnAppStore")} />
                    </a>
                  ) : (
                    <span
                      className="ys-store-download ys-store-download--disabled"
                      data-testid={`app-store-badge-${app.key}`}
                      role="button"
                      tabIndex={-1}
                      aria-disabled="true"
                      aria-label={`${t("downloadOnAppStore")} — ${name} — ${t("appStoreComingSoonBadge")}`}
                    >
                      <img src="/badges/app-store-badge.svg" alt="" />
                    </span>
                  )}
                </div>

                {appleLive ? null : (
                  <p
                    className="ys-app-panel__apple-note"
                    data-testid={`app-store-coming-soon-${app.key}`}
                  >
                    {t("appStoreComingSoonBadge")}
                  </p>
                )}

                <div className="ys-app-panel__qr-grid" aria-label={`${t("downloadQrLabel")} — ${title}`}>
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
                        src={playQr}
                        alt={`${t("googlePlayQrLabel")} — ${name}`}
                        width="636"
                        height="636"
                      />
                    </a>
                    <span className="ys-qr-card__platform">{t("androidPlatform")}</span>
                  </div>

                  <div
                    className={
                      appleLive ? "ys-qr-card ys-qr-card--apple" : "ys-qr-card ys-qr-card--disabled"
                    }
                    data-testid={`app-store-qr-${app.key}`}
                    role="group"
                    aria-disabled={appleLive ? undefined : "true"}
                    aria-label={`${t("appStoreQrLabel")} — ${name}`}
                    title={appleLive ? undefined : t("appStoreComingSoonBadge")}
                  >
                    {appleLive ? (
                      <a
                        className="ys-qr-card__code"
                        href={appleUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${t("appStoreQrLabel")} — ${name}`}
                      >
                        <img
                          src={appleQr}
                          alt={`${t("appStoreQrLabel")} — ${name}`}
                          width="636"
                          height="636"
                        />
                      </a>
                    ) : (
                      <>
                        <div className="ys-qr-placeholder" aria-hidden="true">
                          <span>{t("appStoreComingSoon")}</span>
                        </div>
                        <small className="ys-qr-card__hint">{t("appStoreQrComingSoon")}</small>
                      </>
                    )}
                    <span className="ys-qr-card__platform">{t("iphoneIos")}</span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

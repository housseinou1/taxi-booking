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
 * Every listing below was verified on 2026-12-02 against Apple's public
 * storefront (iTunes lookup by app id and by bundle id, plus a live fetch of
 * each listing page). All three return HTTP 200 with the "Get" button visible,
 * so all three are publicly downloadable:
 *
 * - Yala Rider    id6840065640  bundle com.yala.rider.mr      (seller Housseinou Sakho)
 * - Yala Driver   id6840620880  bundle com.yala.driver.mr     (seller Housseinou Sakho)
 * - Yala Delivery id6841044720  bundle com.yala.delivery.mr   (seller Housseinou Sakho)
 *   https://apps.apple.com/us/app/yala-delivery-mauritania/id6841044720
 *   (© YALA Technologies – Mauritania)
 *
 * Do NOT reintroduce ids 6841044721 / 6841044722 from the superseded readiness
 * report: 6841044721 has no storefront entry, and 6841044722 belongs to a music
 * track ("Feel Me Dancing Slow On Lonely Nights"). Both URLs return HTTP 404.
 *
 * isApprovedAppStoreUrl() refuses anything that is not an HTTPS apps.apple.com
 * listing, so no TestFlight or dead links can be accidentally published.
 */
export const APP_STORE_URLS = {
  rider: "https://apps.apple.com/us/app/yala-rider/id6840065640",
  driver: "https://apps.apple.com/us/app/yala-driver/id6840620880",
  delivery: "https://apps.apple.com/us/app/yala-delivery-mauritania/id6841044720",
};

/** Apple QR assets — each encodes the same URL its button opens. */
export const APP_STORE_QR = {
  rider: "/qr/app-store-rider.png",
  driver: "/qr/app-store-driver.png",
  delivery: "/qr/app-store-delivery.png",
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
 * Delivery (couriers). All three apps are publicly downloadable on Google Play
 * and on the Apple App Store, so each panel shows both store badges plus the
 * matching QR pair. Google Play links and QR codes are unchanged.
 */
const STORE_BADGES = {
  en: {
    play: "/badges/google-play-badge.png",
    apple: "/badges/app-store-badge.svg",
  },
  fr: {
    play: "/badges/google-play-badge-fr.png",
    apple: "/badges/app-store-badge-fr.svg",
  },
  ar: {
    play: "/badges/google-play-badge-ar.png",
    apple: "/badges/app-store-badge-ar.svg",
  },
};

export default function AppDownloadSections({ t = (key) => key, lang = "en" }) {
  const badges = STORE_BADGES[lang] || STORE_BADGES.en;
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
                    <img src={badges.play} alt={t("getItOnGooglePlay")} />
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
                      <img src={badges.apple} alt={t("downloadOnAppStore")} />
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
                      <img src={badges.apple} alt="" />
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

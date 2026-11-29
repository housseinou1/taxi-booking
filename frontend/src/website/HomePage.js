import React from "react";
import {
  IconCar,
  IconDownload,
  IconHeadset,
  IconMap,
  IconPackage,
  IconShield,
  IconUsers,
} from "./WebsiteIcons";
import WebsiteCityPanel from "./WebsiteCityPanel";

const PLAY = {
  rider: "https://play.google.com/store/apps/details?id=com.yala.rider.mr",
  driver: "https://play.google.com/store/apps/details?id=com.yala.driver.mr",
  delivery: "https://play.google.com/store/apps/details?id=com.yala.delivery.mr",
};

/**
 * Official public App Store listing for YALA Rider.
 * Leave empty until Apple approves the release and the CEO authorizes activation.
 * Only an https://apps.apple.com/... URL is accepted; TestFlight links are rejected.
 */
const RIDER_APP_STORE_URL = "";
const RIDER_APP_STORE_QR = ""; // Generate locally from the verified public URL only.
const RIDER_APP_STORE_IS_PUBLIC =
  /^https:\/\/apps\.apple\.com\//.test(RIDER_APP_STORE_URL) &&
  Boolean(RIDER_APP_STORE_QR);

const APP_CARDS = [
  {
    key: "rider",
    logo: "/yala-rider-logo.png",
    border: "ys-app-card--rider",
    play: PLAY.rider,
    nameKey: "appRiderName",
    descKey: "appRiderDesc",
  },
  {
    key: "driver",
    logo: "/yala-driver-logo.png",
    border: "ys-app-card--driver",
    play: PLAY.driver,
    nameKey: "appDriverName",
    descKey: "appDriverDesc",
  },
  {
    key: "delivery",
    logo: "/yala-delivery-logo.png",
    border: "ys-app-card--delivery",
    play: PLAY.delivery,
    nameKey: "appDeliveryName",
    descKey: "appDeliveryDesc",
  },
];

const WHY = [
  { icon: IconShield, title: "why1t", text: "why1x" },
  { icon: IconUsers, title: "why2t", text: "why2x" },
  { icon: IconMap, title: "why3t", text: "why3x" },
  { icon: IconHeadset, title: "why4t", text: "why4x" },
];

/**
 * Public home — Mauritanian flag marketing layout (www.yalataxi.live).
 */
export default function HomePage({ t, selectedCity, onClearCity }) {
  const scrollToApps = (event) => {
    event.preventDefault();
    document.getElementById("download-apps")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <>
      <section className="ys-hero-mr" aria-labelledby="ys-hero-title">
        <div className="ys-hero-mr__inner">
          <div className="ys-hero-mr__copy">
            <h1 id="ys-hero-title" className="ys-hero-mr__brand">
              {t("heroBrand")}
            </h1>
            <p className="ys-hero-mr__kicker">{t("heroKicker")}</p>
            <p className="ys-hero-mr__lead">{t("heroLead")}</p>
            <p className="ys-hero-mr__credit" aria-label="Founder credit">
              {t("heroCredit")}
            </p>

            <ul className="ys-hero-mr__feats" aria-label="Platform highlights">
              <li>
                <IconCar />
                <span>{t("hf1")}</span>
              </li>
              <li>
                <IconPackage />
                <span>{t("hf2")}</span>
              </li>
              <li>
                <IconShield />
                <span>{t("hf3")}</span>
              </li>
              <li>
                <IconHeadset />
                <span>{t("hf4")}</span>
              </li>
            </ul>

            <a className="ys-btn ys-btn-gold ys-btn-lg ys-hero-mr__cta" href="#download-apps" onClick={scrollToApps}>
              <IconDownload />
              <span>{t("downloadCta")}</span>
            </a>
          </div>

          <div className="ys-hero-mr__visual" aria-hidden="true">
            <img src="/splash-screen.png" alt="" className="ys-hero-mr__photo" />
          </div>
        </div>
      </section>

      <section className="ys-app-download" id="download-apps" aria-labelledby="ys-apps-title">
        <div className="ys-wrap">
          <div className="ys-rider-download">
            <div className="ys-rider-download__copy">
              <span className="ys-rider-download__eyebrow">{t("riderDownloadEyebrow")}</span>
              <h2 id="ys-apps-title">{t("riderDownloadTitle")}</h2>
              <p>{t("riderDownloadText")}</p>
              <div className="ys-rider-download__badges" aria-label={t("riderDownloadBadgesLabel")}>
                {RIDER_APP_STORE_IS_PUBLIC ? (
                  <a
                    className="ys-store-download"
                    data-testid="app-store-badge"
                    href={RIDER_APP_STORE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t("downloadOnAppStore")}
                  >
                    <img src="/badges/app-store-badge.svg" alt={t("downloadOnAppStore")} />
                  </a>
                ) : (
                  <span
                    className="ys-store-download ys-store-download--disabled"
                    data-testid="app-store-badge"
                    role="button"
                    tabIndex={-1}
                    aria-label={`${t("downloadOnAppStore")} — ${t("appStoreComingSoon")}`}
                    aria-disabled="true"
                  >
                    <img src="/badges/app-store-badge.svg" alt="" />
                  </span>
                )}
                <a
                  className="ys-store-download"
                  data-testid="google-play-badge"
                  href={PLAY.rider}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t("getItOnGooglePlay")}
                >
                  <img src="/badges/google-play-badge.png" alt={t("getItOnGooglePlay")} />
                </a>
              </div>
              {!RIDER_APP_STORE_IS_PUBLIC && (
                <p className="ys-rider-download__note">{t("appStoreComingSoonNote")}</p>
              )}
            </div>
            <div className="ys-rider-download__aside">
              <img src="/yala-rider-logo.png" alt="" className="ys-rider-download__logo" />
              <div className="ys-rider-download__qr-grid" aria-label={t("riderDownloadQrLabel")}>
                <div className="ys-qr-card ys-qr-card--google">
                  <a
                    className="ys-qr-card__code"
                    data-testid="google-play-qr"
                    href={PLAY.rider}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t("googlePlayQrLabel")}
                  >
                    <img src="/qr/google-play-rider.png" alt={t("googlePlayQrLabel")} />
                  </a>
                  <strong>Google Play</strong>
                  <span className="ys-qr-card__platform">{t("androidPlatform")}</span>
                  <span className="ys-qr-card__hint">{t("scanToDownload")}</span>
                  <a
                    className="ys-qr-card__link"
                    href={PLAY.rider}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("openGooglePlay")}
                  </a>
                </div>
                {RIDER_APP_STORE_IS_PUBLIC ? (
                  <div className="ys-qr-card ys-qr-card--apple">
                    <a
                      className="ys-qr-card__code"
                      data-testid="app-store-qr"
                      href={RIDER_APP_STORE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={t("appStoreQrLabel")}
                    >
                      <img src={RIDER_APP_STORE_QR} alt={t("appStoreQrLabel")} />
                    </a>
                    <strong>App Store</strong>
                    <span className="ys-qr-card__platform">{t("iphoneIos")}</span>
                    <span className="ys-qr-card__hint">{t("scanToDownload")}</span>
                    <a
                      className="ys-qr-card__link"
                      href={RIDER_APP_STORE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t("downloadOnAppStore")}
                    </a>
                  </div>
                ) : (
                  <div
                    className="ys-qr-card ys-qr-card--disabled"
                    data-testid="app-store-qr"
                    role="group"
                    aria-disabled="true"
                    aria-label={t("appStoreQrLabel")}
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
                )}
              </div>
            </div>
          </div>
          <div className="ys-app-download__grid">
            {APP_CARDS.map((card) => (
              <article key={card.key} className={`ys-app-card ${card.border}`}>
                <img src={card.logo} alt="" className="ys-app-card__logo" />
                <h3>{t(card.nameKey)}</h3>
                <p>{t(card.descKey)}</p>
                <div className="ys-store-badges">
                  <a
                    className="ys-store-badge ys-store-badge--official"
                    href={card.play}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${t("getItOnGooglePlay")} — ${t(card.nameKey)}`}
                  >
                    <img src="/badges/google-play-badge.png" alt={t("getItOnGooglePlay")} />
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <WebsiteCityPanel t={t} selectedCity={selectedCity} onClear={onClearCity} />

      <section className="ys-why" id="cities" aria-labelledby="ys-why-title">
        <div className="ys-wrap">
          <div className="ys-why__head">
            <span className="ys-why__rule" aria-hidden="true" />
            <h2 id="ys-why-title">{t("whyTitle")}</h2>
          </div>
          <div className="ys-why__grid">
            {WHY.map(({ icon: Ico, title, text }) => (
              <article key={title} className="ys-why__item">
                <div className="ys-why__ico" aria-hidden="true">
                  <Ico />
                </div>
                <h3>{t(title)}</h3>
                <p>{t(text)}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <div className="ys-tricolor-ribbon" aria-hidden="true">
        <span className="ys-tricolor-ribbon__green" />
        <span className="ys-tricolor-ribbon__gold" />
        <span className="ys-tricolor-ribbon__red" />
      </div>
    </>
  );
}

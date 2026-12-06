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
import AppDownloadSections from "./AppDownloadSections";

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

          <div className="ys-hero-mr__visual">
            {/* Approved corporate identity (CEO directive, 2026-12-05): the old
                "Fast. Safe. Local. / Ride Anywhere" graphic was removed and replaced
                with the official YALA Technologies – Mauritania logo. The frame crops
                the artwork's white margin and keeps the original proportions. */}
            <figure className="ys-hero-mr__logo-frame">
              <img
                src="/yala-technologies-mauritania-logo.png"
                alt="YALA Technologies – Mauritania"
                className="ys-hero-mr__logo"
                width="1024"
                height="1024"
                loading="eager"
                decoding="async"
                fetchpriority="high"
              />
            </figure>
          </div>
        </div>
      </section>

      <AppDownloadSections t={t} />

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

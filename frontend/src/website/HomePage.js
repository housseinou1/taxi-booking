import React from "react";
import {
  IconCar,
  IconDevices,
  IconDownload,
  IconGlobe,
  IconHeadset,
  IconLayers,
  IconMap,
  IconPackage,
  IconPin,
  IconShield,
  IconTarget,
  IconUsers,
} from "./WebsiteIcons";
import WebsiteCityPanel from "./WebsiteCityPanel";
import AppDownloadSections from "./AppDownloadSections";
import { tr } from "../i18nText";

const WHY = [
  { icon: IconShield, title: "why1t", text: "why1x" },
  { icon: IconUsers, title: "why2t", text: "why2x" },
  { icon: IconMap, title: "why3t", text: "why3x" },
  { icon: IconHeadset, title: "why4t", text: "why4x" },
];

const CORP_STATS = [
  { icon: IconLayers, value: "companyStatAppsValue", label: "companyStatAppsLabel" },
  { icon: IconPin, value: "companyStatCitiesValue", label: "companyStatCitiesLabel" },
  { icon: IconGlobe, value: "companyStatLangsValue", label: "companyStatLangsLabel" },
  { icon: IconDevices, value: "companyStatPlatformsValue", label: "companyStatPlatformsLabel" },
];

function numberedKeys(prefix, count) {
  return Array.from({ length: count }, (_, index) => `${prefix}${index + 1}`);
}

function CorpHeading({ icon: Icon, children }) {
  return (
    <h3 className="ys-corp__heading">
      <span className="ys-corp__heading-ico" aria-hidden="true">
        <Icon />
      </span>
      <span>{children}</span>
    </h3>
  );
}

function CorpPoints({ keys, t }) {
  return (
    <ul className="ys-corp__points">
      {keys.map((key) => (
        <li key={key}>{t(key)}</li>
      ))}
    </ul>
  );
}

/**
 * Public home — Mauritanian flag marketing layout (www.yalataxi.live).
 */
export default function HomePage({ t, lang = "en", selectedCity, onClearCity }) {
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

            <ul className="ys-hero-mr__feats" aria-label={tr("ui.platform_highlights", "Platform highlights")}>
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

      <AppDownloadSections t={t} lang={lang} />

      <WebsiteCityPanel t={t} selectedCity={selectedCity} onClear={onClearCity} />

      <section className="ys-corp" id="company-presentation" aria-labelledby="company-presentation-title">
        <div className="ys-wrap">
          <div className="ys-corp__intro">
            <span className="ys-corp__rule" aria-hidden="true" />
            <h2 id="company-presentation-title">{t("companyName")}</h2>
            <p className="ys-corp__tagline">{t("companyTagline")}</p>
          </div>

          <ul className="ys-corp__stats">
            {CORP_STATS.map(({ icon: Icon, value, label }) => (
              <li key={label}>
                <span className="ys-corp__stat-ico" aria-hidden="true"><Icon /></span>
                <strong>{t(value)}</strong>
                <span>{t(label)}</span>
              </li>
            ))}
          </ul>

          <div className="ys-corp__stack">
            <article className="ys-corp__panel">
              <CorpHeading icon={IconLayers}>{t("companyWhoWeAreTitle")}</CorpHeading>
              <div className="ys-corp__split">
                <p>{t("companyWhoWeAre")}</p>
                <div>
                  <p>{t("companyAbout2")}</p>
                  <p>{t("companyAbout3")}</p>
                </div>
              </div>
            </article>

            <div className="ys-corp__pair">
              <article className="ys-corp__panel">
                <CorpHeading icon={IconTarget}>{t("companyMissionTitle")}</CorpHeading>
                <p>{t("companyMission")}</p>
                <p>{t("companyMission2")}</p>
              </article>
              <article className="ys-corp__panel">
                <CorpHeading icon={IconGlobe}>{t("companyVisionTitle")}</CorpHeading>
                <p>{t("companyVision")}</p>
                <p>{t("companyVision2")}</p>
              </article>
            </div>

            <article className="ys-corp__panel">
              <CorpHeading icon={IconDevices}>{t("companyDigitalEcosystem")}</CorpHeading>
              <p>{t("companyEcosystemIntro")}</p>
              <div className="ys-corp__apps">
                <article>
                  <span className="ys-corp__app-ico" aria-hidden="true"><IconUsers /></span>
                  <h4>{t("companyAppRider")}</h4>
                  <p>{t("companyAppRiderDesc")}</p>
                  <ol className="ys-corp__steps">
                    {numberedKeys("companyRiderStep", 4).map((key) => <li key={key}>{t(key)}</li>)}
                  </ol>
                </article>
                <article>
                  <span className="ys-corp__app-ico" aria-hidden="true"><IconCar /></span>
                  <h4>{t("companyAppDriver")}</h4>
                  <p>{t("companyAppDriverDesc")}</p>
                  <ol className="ys-corp__steps">
                    {numberedKeys("companyDriverStep", 4).map((key) => <li key={key}>{t(key)}</li>)}
                  </ol>
                </article>
                <article>
                  <span className="ys-corp__app-ico" aria-hidden="true"><IconPackage /></span>
                  <h4>{t("companyAppDelivery")}</h4>
                  <p>{t("companyAppDeliveryDesc")}</p>
                  <ol className="ys-corp__steps">
                    {numberedKeys("companyDeliveryStep", 4).map((key) => <li key={key}>{t(key)}</li>)}
                  </ol>
                </article>
              </div>
              <div className="ys-corp__note">
                <p>{t("companyAppDeliveryWalking")}</p>
                <p>{t("companyAppDeliveryWalking2")}</p>
              </div>
            </article>

            <article className="ys-corp__panel">
              <CorpHeading icon={IconShield}>{t("companyAchievementsTitle")}</CorpHeading>
              <p>{t("companyAchievementsIntro")}</p>
              <CorpPoints keys={numberedKeys("companyAchievement", 8)} t={t} />
            </article>

            <article className="ys-corp__panel ys-corp__panel--coverage">
              <CorpHeading icon={IconPin}>{t("companyCoverageTitle")}</CorpHeading>
              <p>{t("companyCoverage")}</p>
              <p className="ys-corp__cities">{t("companyCities")}</p>
              <p>{t("companyCoverageDesc")}</p>
            </article>

            <div className="ys-corp__pair">
              <article className="ys-corp__panel">
                <CorpHeading icon={IconGlobe}>{t("companyLanguagesTitle")}</CorpHeading>
                <p>{t("companyLanguagesText")}</p>
              </article>
              <article className="ys-corp__panel">
                <CorpHeading icon={IconDevices}>{t("companyPlatformsTitle")}</CorpHeading>
                <p>{t("companyPlatformsText")}</p>
              </article>
            </div>

            <div className="ys-corp__closing">
              <p className="ys-corp__closing-name">
                <strong>{t("companyClosing1")}</strong>
              </p>
              <p>{t("companyClosing2")}</p>
              <p className="ys-corp__closing-forward">{t("companyClosing3")}</p>
            </div>
          </div>
        </div>
      </section>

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

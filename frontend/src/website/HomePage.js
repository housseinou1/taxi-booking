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

      {/* YALA Technologies Company Presentation */}
      <section className="ys-company-presentation" id="company-presentation" aria-labelledby="company-presentation-title">
        <div className="ys-wrap">
          <h2 id="company-presentation-title" className="visually-hidden">{t("companyPresentationTitle")}</h2>
          <div className="ys-company-presentation__content">
            <h3 className="ys-company-presentation__title">{t("companyName")}</h3>
            <p className="ys-company-presentation__subtitle">{t("companyTagline")}</p>
            
            <div className="ys-company-presentation__section">
              <h4>{t("companyWhoWeAreTitle")}</h4>
              <p>{t("companyWhoWeAre")}</p>
              <p>{t("companyMissionTitle")}</p>
              <p>{t("companyMission")}</p>
              <p>{t("companyVisionTitle")}</p>
              <p>{t("companyVision")}</p>
            </div>
            
            <div className="ys-company-presentation__section">
              <h4>{t("companyDigitalEcosystem")}</h4>
              <div className="ys-company-presentation__ecosystem">
                <div className="ys-company-presentation__app">
                  <span className="ys-icon" aria-hidden="true">🚕</span>
                  <h5>{t("companyAppRider")}</h5>
                  <p>{t("companyAppRiderDesc")}</p>
                </div>
                <div className="ys-company-presentation__app">
                  <span className="ys-icon" aria-hidden="true">🚘</span>
                  <h5>{t("companyAppDriver")}</h5>
                  <p>{t("companyAppDriverDesc")}</p>
                </div>
                <div className="ys-company-presentation__app">
                  <span className="ys-icon" aria-hidden="true">📦</span>
                  <h5>{t("companyAppDelivery")}</h5>
                  <p>{t("companyAppDeliveryDesc")}</p>
                </div>
              </div>
            </div>
            
            <div className="ys-company-presentation__section">
              <h4>{t("companyAchievementsTitle")}</h4>
              <ul className="ys-company-presentation__achievements">
                <li>{t("companyAchievement1")}</li>
                <li>{t("companyAchievement2")}</li>
                <li>{t("companyAchievement3")}</li>
                <li>{t("companyAchievement4")}</li>
                <li>{t("companyAchievement5")}</li>
                <li>{t("companyAchievement6")}</li>
                <li>{t("companyAchievement7")}</li>
                <li>{t("companyAchievement8")}</li>
                <li>{t("companyAchievement9")}</li>
                <li>{t("companyAchievement10")}</li>
                <li>{t("companyAchievement11")}</li>
              </ul>
            </div>
            
            <div className="ys-company-presentation__section">
              <h4>{t("companyStructureTitle")}</h4>
              <ul className="ys-company-presentation__structure">
                <li>{t("companyStructure1")}</li>
                <li>{t("companyStructure2")}</li>
                <li>{t("companyStructure3")}</li>
                <li>{t("companyStructure4")}</li>
                <li>{t("companyStructure5")}</li>
                <li>{t("companyStructure6")}</li>
                <li>{t("companyStructure7")}</li>
                <li>{t("companyStructure8")}</li>
                <li>{t("companyStructure9")}</li>
                <li>{t("companyStructure10")}</li>
              </ul>
            </div>
            
            <div className="ys-company-presentation__section">
              <h4>{t("companyOpportunitiesTitle")}</h4>
              <p>{t("companyOpportunities")}</p>
              <ul className="ys-company-presentation__opportunities">
                <li>{t("companyOpportunity1")}</li>
                <li>{t("companyOpportunity2")}</li>
                <li>{t("companyOpportunity3")}</li>
                <li>{t("companyOpportunity4")}</li>
                <li>{t("companyOpportunity5")}</li>
                <li>{t("companyOpportunity6")}</li>
                <li>{t("companyOpportunity7")}</li>
                <li>{t("companyOpportunity8")}</li>
                <li>{t("companyOpportunity9")}</li>
                <li>{t("companyOpportunity10")}</li>
              </ul>
              <p>{t("companyNotOwningVehicle")}</p>
            </div>
            
            <div className="ys-company-presentation__section">
              <h4>{t("companyCoverageTitle")}</h4>
              <p>{t("companyCoverage")}</p>
            </div>
            
            <div className="ys-company-presentation__section">
              <h4>{t("companyTechTitle")}</h4>
              <p>{t("companyTech")}</p>
            </div>
            
            <div className="ys-company-presentation__section">
              <h4>{t("companyObjectivesTitle")}</h4>
              <ul className="ys-company-presentation__objectives">
                <li>{t("companyObjective1")}</li>
                <li>{t("companyObjective2")}</li>
                <li>{t("companyObjective3")}</li>
                <li>{t("companyObjective4")}</li>
                <li>{t("companyObjective5")}</li>
                <li>{t("companyObjective6")}</li>
                <li>{t("companyObjective7")}</li>
                <li>{t("companyObjective8")}</li>
                <li>{t("companyObjective9")}</li>
              </ul>
            </div>
            
            <div className="ys-company-presentation__section">
              <h4>{t("companyValuesTitle")}</h4>
              <ul className="ys-company-presentation__values">
                <li>{t("companyValue1")}</li>
                <li>{t("companyValue2")}</li>
                <li>{t("companyValue3")}</li>
                <li>{t("companyValue4")}</li>
                <li>{t("companyValue5")}</li>
                <li>{t("companyValue6")}</li>
                <li>{t("companyValue7")}</li>
                <li>{t("companyValue8")}</li>
                <li>{t("companyValue9")}</li>
                <li>{t("companyValue10")}</li>
              </ul>
            </div>
            
            <div className="ys-company-presentation__section">
              <h4>{t("companyCommitmentTitle")}</h4>
              <p>{t("companyCommitment")}</p>
              <p>{t("companyBelieves")}</p>
              <p>{t("companyBuildingFuture")}</p>
            </div>
            
            <div className="ys-company-presentation__closing">
              <p className="ys-company-presentation__closing-text">
                <span className="ys-icon" aria-hidden="true">🇲🇷</span>
                <strong>{t("companyClosing1")}</strong>
              </p>
              <p className="ys-company-presentation__closing-subtext">{t("companyClosing2")}</p>
              <p className="ys-company-presentation__closing-subtext">{t("companyClosing3")}</p>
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

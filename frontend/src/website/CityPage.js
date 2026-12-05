import React, { useEffect, useMemo, useState } from "react";

import companyData from "./seo/company.json";
import { normalizeCityNameKey } from "../admin/city/majorOperatingCities";
import { loadWebsiteCityCatalog } from "./websitePublicCities";
import {
  CITY_PAGES,
  cityPageH1,
  cityPageIntro,
  cityServicesIntro,
  pickLang,
} from "./websiteCities";
import { Checklist, CtaBand, FeatureGrid, PageHero } from "./Pages";

/* =============================================================================
   City pages — one public page per approved YALA operating city.
   `/taxi-<slug>` for a city, `/coverage` for the 13-city hub.
   Markup reuses the existing layout primitives and CSS classes only: no new
   design, no new colours, no layout change.
   ============================================================================= */

function statusKey(catalog, city) {
  if (!catalog || !catalog.entries) return "unknown";
  const wanted = [city.city, ...city.aliases, city.names.en, city.names.fr, city.names.ar].map(
    (name) => normalizeCityNameKey(name)
  );
  const row = catalog.entries.find((entry) => wanted.includes(normalizeCityNameKey(entry.city)));
  return row?.serviceStatus || "unknown";
}

function useCityCatalog() {
  const [catalog, setCatalog] = useState(null);

  useEffect(() => {
    let cancelled = false;
    if (typeof fetch !== "function") return undefined;
    loadWebsiteCityCatalog()
      .then((data) => {
        if (!cancelled) setCatalog(data);
      })
      .catch(() => {
        if (!cancelled) setCatalog(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return catalog;
}

function StatusNote({ t, status }) {
  const text =
    status === "live"
      ? t("cityPanelOperational")
      : status === "planned"
      ? t("cityPanelPlanned")
      : t("cityPanelUnknown");
  const modifier =
    status === "live"
      ? " ys-city-panel__status--on"
      : status === "unknown"
      ? " ys-city-panel__status--unknown"
      : "";

  return <p className={`ys-city-panel__status${modifier}`}>{text}</p>;
}

function CityLinks({ t, lang, excludeSlug, onNavigate }) {
  const others = CITY_PAGES.filter((city) => city.slug !== excludeSlug);

  return (
    <section className="ys-sec" aria-labelledby="ys-city-links-title">
      <div className="ys-wrap">
        <div className="ys-sec-head">
          <span className="ys-eyebrow">{pickLang(companyData.labels.coverageTitle, lang)}</span>
          <h2 id="ys-city-links-title">{pickLang(companyData.labels.otherCities, lang)}</h2>
        </div>
        <div className="ys-feat-grid">
          {others.map((city) => (
            <article className="ys-feat" key={city.slug}>
              <div className="ys-fi" aria-hidden="true">📍</div>
              <h3>
                <a
                  href={city.path}
                  onClick={(event) => {
                    if (!onNavigate) return;
                    event.preventDefault();
                    onNavigate(`city:${city.slug}`);
                  }}
                >
                  {pickLang(city.names, lang)}
                </a>
              </h3>
              <p>{pickLang(city.region, lang)}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function CityPage({ t, city, lang = "en", onNavigate }) {
  const catalog = useCityCatalog();
  const status = useMemo(() => statusKey(catalog, city), [catalog, city]);
  const name = pickLang(city.names, lang);

  const services = Object.keys(companyData.services).map((key) => ({
    title: companyData.services[key].name,
    text: pickLang(companyData.services[key].description, lang),
  }));

  return (
    <>
      <PageHero
        t={t}
        crumb={
          <>
            <a
              href={companyData.coverage.hubPath}
              onClick={(event) => {
                if (!onNavigate) return;
                event.preventDefault();
                onNavigate("coverage");
              }}
            >
              {pickLang(companyData.labels.coverageShort, lang)}
            </a>
            <span className="ys-sep" aria-hidden="true">/</span>
            <span>{name}</span>
          </>
        }
        icon="📍"
        title={cityPageH1(city, lang)}
        lead={cityPageIntro(city, lang)}
        cta1={{ label: t("getTheApp"), href: "/#download-apps" }}
        cta2={{ label: t("navSupport"), href: "/website/support" }}
        aside={<Checklist items={companyData.trust.items.map((item) => pickLang(item, lang))} />}
      />

      <section className="ys-sec" aria-labelledby="ys-city-status-title">
        <div className="ys-wrap">
          <div className="ys-sec-head">
            <span className="ys-eyebrow">{pickLang(companyData.labels.statusTitle, lang)}</span>
            <h2 id="ys-city-status-title">
              {`${pickLang(companyData.labels.servicesIn, lang)} ${name}`}
            </h2>
          </div>
          <StatusNote t={t} status={status} />
          <p>{cityServicesIntro(city, lang)}</p>
          <p>{pickLang(companyData.coverage.statusNote, lang)}</p>
        </div>
      </section>

      <FeatureGrid
        eyebrow={pickLang(companyData.labels.servicesIn, lang)}
        title={name}
        icons={["🚕", "🧭", "📦"]}
        items={services}
      />

      <section className="ys-sec" aria-labelledby="ys-city-how-title">
        <div className="ys-wrap">
          <div className="ys-sec-head">
            <span className="ys-eyebrow">{pickLang(companyData.labels.howItWorksTitle, lang)}</span>
            <h2 id="ys-city-how-title">{name}</h2>
          </div>
          <Checklist items={companyData.howItWorks[lang] || companyData.howItWorks.en} />
        </div>
      </section>

      <CityLinks t={t} lang={lang} excludeSlug={city.slug} onNavigate={onNavigate} />

      <CtaBand
        title={pickLang(companyData.labels.coverageTitle, lang)}
        text={pickLang(companyData.company.status, lang)}
        primary={{ label: t("getTheApp"), href: "/#download-apps" }}
        secondary={{ label: t("navContact"), href: "/contact" }}
      />
    </>
  );
}

export function CoveragePage({ t, lang = "en", onNavigate }) {
  const catalog = useCityCatalog();

  return (
    <>
      <PageHero
        t={t}
        crumb={pickLang(companyData.labels.coverageShort, lang)}
        icon="🗺️"
        title={pickLang(companyData.labels.coverageTitle, lang)}
        lead={pickLang(companyData.coverage.statusNote, lang)}
        cta1={{ label: t("getTheApp"), href: "/#download-apps" }}
        cta2={{ label: t("navContact"), href: "/contact" }}
        aside={<Checklist items={companyData.trust.items.map((item) => pickLang(item, lang))} />}
      />

      <section className="ys-sec" aria-labelledby="ys-coverage-title">
        <div className="ys-wrap">
          <div className="ys-sec-head">
            <span className="ys-eyebrow">{pickLang(companyData.labels.statusTitle, lang)}</span>
            <h2 id="ys-coverage-title">{pickLang(companyData.labels.coverageTitle, lang)}</h2>
          </div>
          <div className="ys-feat-grid">
            {CITY_PAGES.map((city) => (
              <article className="ys-feat" key={city.slug}>
                <div className="ys-fi" aria-hidden="true">📍</div>
                <h3>
                  <a
                    href={city.path}
                    onClick={(event) => {
                      if (!onNavigate) return;
                      event.preventDefault();
                      onNavigate(`city:${city.slug}`);
                    }}
                  >
                    {pickLang(city.names, lang)}
                  </a>
                </h3>
                <p>{pickLang(city.region, lang)}</p>
                <StatusNote t={t} status={statusKey(catalog, city)} />
              </article>
            ))}
          </div>
        </div>
      </section>

      <CtaBand
        title={t("getTheApp")}
        text={pickLang(companyData.company.status, lang)}
        primary={{ label: t("getTheApp"), href: "/#download-apps" }}
        secondary={{ label: t("navSupport"), href: "/website/support" }}
      />
    </>
  );
}

export default CityPage;

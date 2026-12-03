/**
 * Public marketing site SEO: titles, meta, canonical, JSON-LD.
 * Applied client-side for the website routes; index.html carries crawlable fallbacks.
 */

const SITE_ORIGIN = "https://www.yalataxi.live";

const PAGE_SEO = {
  home: {
    en: {
      title: "YALA Technologies – Mauritania | Taxi & Delivery Nouakchott",
      description:
        "YALA Technologies: YALA Rider, YALA Driver and YALA Delivery across Mauritania. Taxi Nouakchott and 13 cities.",
    },
    fr: {
      title: "YALA Technologies – Mauritanie | Taxi & livraison Nouakchott",
      description:
        "YALA Technologies : VTC et livraison en Mauritanie. Application taxi Nouakchott, YALA Rider, Driver et Delivery.",
    },
    ar: {
      title: "YALA Technologies – Mauritania | تاكسي وتوصيل نواكشوط",
      description:
        "ياقلة تكنولوجيز: تاكسي وتوصيل في موريتانيا. رايدر، سائق وتوصيل عبر نواكشوط والمدن الرئيسية.",
    },
    path: "/",
  },
  rider: {
    en: {
      title: "YALA Rider — Taxi App Mauritania | YALA Technologies",
      description: "YALA Rider: request rides, live tracking and secure payments in Mauritania.",
    },
    fr: {
      title: "YALA Rider — Application taxi Mauritanie | YALA Technologies",
      description: "YALA Rider : courses, suivi en direct et paiement sécurisé en Mauritanie.",
    },
    ar: {
      title: "YALA Rider — تطبيق التاكسي | YALA Technologies",
      description: "YALA Rider: طلب رحلات وتتبع مباشر ودفع آمن في موريتانيا.",
    },
    path: "/website/rider",
  },
  driver: {
    en: {
      title: "YALA Driver — Drive & Earn | YALA Technologies Mauritania",
      description: "YALA Driver: accept trips and track earnings across Mauritania.",
    },
    fr: {
      title: "YALA Driver — Chauffeur taxi Mauritanie | YALA Technologies",
      description: "YALA Driver : accepter des courses et suivre vos revenus en Mauritanie.",
    },
    ar: {
      title: "YALA Driver — تطبيق السائق | YALA Technologies",
      description: "YALA Driver: قبول الرحلات وتتبع الأرباح في موريتانيا.",
    },
    path: "/website/driver",
  },
  delivery: {
    en: {
      title: "YALA Delivery — Packages & Courier | YALA Technologies",
      description: "YALA Delivery: food, packages and pharmacy delivery in Mauritania.",
    },
    fr: {
      title: "YALA Delivery — Livraison Mauritanie | YALA Technologies",
      description: "YALA Delivery : nourriture, colis et pharmacie à travers la Mauritanie.",
    },
    ar: {
      title: "YALA Delivery — التوصيل | YALA Technologies",
      description: "YALA Delivery: توصيل طعام وطرود وصيدلية في موريتانيا.",
    },
    path: "/website/delivery",
  },
  about: {
    en: {
      title: "About YALA Technologies — Mauritania",
      description: "YALA Technologies: mobility and delivery platform built for Mauritania.",
    },
    fr: {
      title: "À propos — YALA Technologies Mauritanie",
      description: "YALA Technologies : plateforme de mobilité et livraison en Mauritanie.",
    },
    ar: {
      title: "عن YALA Technologies — موريتانيا",
      description: "YALA Technologies: منصة تنقل وتوصيل في موريتانيا.",
    },
    path: "/about",
  },
  safety: {
    en: {
      title: "Safety — YALA Technologies Mauritania",
      description: "Verified drivers, live tracking and emergency tools on YALA.",
    },
    fr: {
      title: "Sécurité — YALA Technologies Mauritanie",
      description: "Chauffeurs vérifiés, suivi en direct et outils d'urgence YALA.",
    },
    ar: {
      title: "السلامة — YALA Technologies",
      description: "سائقون موثقون وتتبع مباشر وأدوات طوارئ على يقلة.",
    },
    path: "/safety",
  },
  contact: {
    en: {
      title: "Contact YALA Technologies",
      description: "Contact YALA support for riders, drivers and delivery in Mauritania.",
    },
    fr: {
      title: "Contact — YALA Technologies",
      description: "Contactez le support YALA pour passagers, chauffeurs et livraison.",
    },
    ar: {
      title: "اتصل بـ YALA Technologies",
      description: "تواصل مع دعم يقلة للركاب والسائقين والتوصيل في موريتانيا.",
    },
    path: "/contact",
  },
  support: {
    en: {
      title: "YALA Support Center",
      description: "Help for YALA Rider, Driver, Delivery and account questions.",
    },
    fr: {
      title: "Centre d'aide YALA",
      description: "Aide pour YALA Rider, Driver, Delivery et votre compte.",
    },
    ar: {
      title: "مركز دعم YALA",
      description: "مساعدة لـ YALA Rider وDriver وDelivery وحسابك.",
    },
    path: "/website/support",
  },
};

function copyForPage(route, lang) {
  const block = PAGE_SEO[route] || PAGE_SEO.home;
  const l = lang === "fr" || lang === "ar" ? lang : "en";
  const localized = block[l] || block.en;
  return { ...localized, path: block.path };
}

function upsertMeta(name, content, attr = "name") {
  if (!content) return;
  let el = document.querySelector(`meta[${attr}="${name}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, name);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertLink(rel, href) {
  if (!href) return;
  let el = document.querySelector(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", rel);
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

function upsertJsonLd(id, data) {
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement("script");
    el.type = "application/ld+json";
    el.id = id;
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}

const ORGANIZATION_ID = `${SITE_ORIGIN}/#organization`;
const FOUNDERS = `${SITE_ORIGIN}/#founders`;

function baseStructuredData() {
  return {
    organization: {
      "@context": "https://schema.org",
      "@type": "Organization",
      "@id": ORGANIZATION_ID,
      name: "YALA Technologies – Mauritania",
      legalName: "YALA Technologies",
      description: "Mobility and delivery platform built for Mauritania. YALA Rider, YALA Driver and YALA Delivery across Nouakchott and 13 cities.",
      url: SITE_ORIGIN,
      logo: `${SITE_ORIGIN}/yala-technologies-mauritania-logo.png`,
      image: `${SITE_ORIGIN}/yala-technologies-mauritania-og.png`,
      email: "support@yalataxi.live",
      telephone: "+22222114373",
      address: {
        "@type": "PostalAddress",
        streetAddress: "Tevragh Zeina",
        addressLocality: "Nouakchott Ouest",
        addressRegion: "Nouakchott",
        postalCode: "",
        addressCountry: "MR",
      },
      areaServed: { "@type": "Country", name: "Mauritania" },
      sameAs: [],
      founders: [{ "@id": `${FOUNDERS}/#person/housseinou-sakho` }],
      contactPoint: {
        "@type": "ContactPoint",
        telephone: "+22222114373",
        email: "support@yalataxi.live",
        contactType: "customer service",
        areaServed: "MR",
        availableLanguage: ["en", "fr", "ar"],
      },
    },
    personHousseinouSakho: {
      "@context": "https://schema.org",
      "@type": "Person",
      "@id": `${FOUNDERS}/#person/housseinou-sakho`,
      name: "Housseinou Sakho",
      description: "Founder & CEO of YALA Technologies",
      jobTitle: "Founder & CEO",
      worksFor: { "@id": ORGANIZATION_ID },
    },
    webSite: {
      "@context": "https://schema.org",
      "@type": "WebSite",
      "@id": `${SITE_ORIGIN}/#website`,
      url: SITE_ORIGIN,
      name: "YALA Technologies – Mauritania",
      description: "Mobility and delivery platform built for Mauritania",
      publisher: { "@id": ORGANIZATION_ID },
      inLanguage: ["en", "fr", "ar"],
      mainEntityOfPage: {
        "@type": "WebPage",
        "@id": SITE_ORIGIN,
        name: "YALA Technologies — Mauritania",
        description: "YALA Rider, YALA Driver and YALA Delivery across Mauritania. Book taxis, earn as a driver, and get deliveries.",
      },
    },
    riderApp: {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "YALA Rider",
      description: "Taxi booking, ride tracking, and secure payments in Mauritania",
      applicationCategory: "TravelApplication",
      operatingSystem: "Android, iOS",
      offers: { "@type": "Offer", price: "0", priceCurrency: "MRU" },
      provider: { "@id": ORGANIZATION_ID },
    },
    driverApp: {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "YALA Driver",
      description: "Driver earnings app with trip requests, navigation, and payouts",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Android, iOS",
      offers: { "@type": "Offer", price: "0", priceCurrency: "MRU" },
      provider: { "@id": ORGANIZATION_ID },
    },
    deliveryApp: {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "YALA Delivery",
      description: "Food, packages, and pharmacy delivery in Mauritania",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Android, iOS",
      offers: { "@type": "Offer", price: "0", priceCurrency: "MRU" },
      provider: { "@id": ORGANIZATION_ID },
    },
  };
}

/**
 * @param {string} route website route key
 * @param {string} lang en | fr | ar
 */
export function applyWebsiteSeo(route, lang = "en") {
  const page = copyForPage(route, lang);
  const canonical = `${SITE_ORIGIN}${page.path}`;

  document.documentElement.lang = lang === "ar" ? "ar" : lang === "fr" ? "fr" : "en";
  document.title = page.title;
  upsertMeta("description", page.description);
  upsertMeta("robots", "index, follow");
  upsertLink("canonical", canonical);

  upsertMeta("og:type", "website", "property");
  upsertMeta("og:url", canonical, "property");
  upsertMeta("og:title", page.title, "property");
  upsertMeta("og:description", page.description, "property");
  upsertMeta("og:image", `${SITE_ORIGIN}/yala-technologies-mauritania-og.png`, "property");
  upsertMeta("og:locale", lang === "fr" ? "fr_MR" : lang === "ar" ? "ar_MR" : "en_US", "property");
  upsertMeta("og:locale:alternate", "fr", "property");
  upsertMeta("og:locale:alternate", "ar", "property");

  upsertMeta("twitter:card", "summary_large_image");
  upsertMeta("twitter:title", page.title);
  upsertMeta("twitter:description", page.description);
  upsertMeta("twitter:image", `${SITE_ORIGIN}/yala-technologies-mauritania-og.png`);
  upsertMeta("twitter:site", "@yalataxi", "property");

  const sd = baseStructuredData();
  upsertJsonLd("yala-jsonld-org", sd.organization);
  upsertJsonLd("yala-jsonld-website", sd.webSite);
  upsertJsonLd("yala-jsonld-rider", sd.riderApp);
  upsertJsonLd("yala-jsonld-driver", sd.driverApp);
  upsertJsonLd("yala-jsonld-delivery", sd.deliveryApp);

  // FAQ structured data for AI search
  const faqs = [
    {
      "@type": "Question",
      name: "What is YALA Technologies?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "YALA Technologies is a Mauritania-based mobility and delivery platform offering YALA Rider, YALA Driver, and YALA Delivery services across Nouakchott and 13 cities.",
      },
    },
    {
      "@type": "Question",
      name: "How do I register as a YALA Rider?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Download YALA Rider from Google Play or App Store, create an account with your phone number, and complete profile setup to start booking rides.",
      },
    },
    {
      "@type": "Question",
      name: "How do I become a YALA Driver?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Register as a YALA Driver through the website or app, submit your documents for verification, and start earning by accepting ride requests after approval.",
      },
    },
    {
      "@type": "Question",
      name: "What cities does YALA serve?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "YALA Technologies operates in Nouakchott and 13 other cities across Mauritania.",
      },
    },
    {
      "@type": "Question",
      name: "What payment methods are accepted?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "YALA accepts cash, Bankily, Masravi, Seddad, and bank transfers for payments in Mauritania.",
      },
    },
    {
      "@type": "Question",
      name: "How do I contact YALA support?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Contact YALA support at support@yalataxi.live or call +222 22 11 43 73 for assistance with rides, deliveries, or account issues.",
      },
    },
  ];

  const faqPage = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs,
  };

  upsertJsonLd("yala-jsonld-faq", faqPage);
}

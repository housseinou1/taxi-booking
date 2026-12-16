/**
 * Permanent public corporate identity for www.yalataxi.live.
 *
 * The website, the static HTML shell, and the regression tests read this
 * module. Do not replace these strings with an older title, a product name,
 * "Created by", or an "MR" prefix. Browser tab titles stay in sentence case.
 * The visible company heading stays the legal name below.
 * Package names such as com.yala.rider.mr and the ISO country code MR are not
 * this prefix and must stay unchanged.
 */
export const CORPORATE_IDENTITY = {
  legalName: "YALA TECHNOLOGIES – MAURITANIA SUARL",
  values: {
    en: "Professionalism • Innovation • Organization • Security • Reliability • Excellence",
    fr: "Professionnalisme • Innovation • Organisation • Sécurité • Fiabilité • Excellence",
    ar: "الاحترافية • الابتكار • التنظيم • الأمان • الموثوقية • التميز",
  },
  browserTitle: {
    en: "YALA Technologies – Mauritania",
    fr: "YALA Technologies – Mauritanie",
    ar: "يالا تكنولوجيز – موريتانيا",
  },
  signature: {
    name: "Housseinou Sakho",
    role: {
      en: "Founder and CEO",
      fr: "Fondateur et Directeur Général",
      ar: "المؤسس والرئيس التنفيذي",
    },
    profession: {
      en: "Computer Engineer and Full Stack Developer",
      fr: "Ingénieur informaticien et développeur full stack",
      ar: "مهندس حاسوب ومطوّر متكامل",
    },
  },
};

export const FORBIDDEN_PUBLIC_PHRASES = [
  "Created by",
  "created by",
  "Créé par",
  "أنشأها",
];

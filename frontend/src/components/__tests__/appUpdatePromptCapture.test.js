// Serialized-markup capture for the store-update prompt review screenshots:
// renders AppUpdatePrompt at each severity/language and writes the real DOM
// to release/update-prompt/ for the shoot harness (which applies the real CSS).
import React from "react";
import { render } from "@testing-library/react";
import fs from "fs";
import path from "path";
import AppUpdatePrompt from "../AppUpdatePrompt";

const OUT = path.join(__dirname, "../../../../release/update-prompt");
const mockStrings = {
  en: {
    "updates.title": "New update available",
    "updates.versionLabel": "Version {{version}}",
    "updates.defaultNotes": "Bug fixes and performance improvements.",
    "updates.updateNow": "Update Now",
    "updates.later": "Later",
    "updates.updating": "Updating…",
    "updates.restart": "Restart",
    "updates.downloaded": "Download complete — restart to finish.",
    "updates.important": "Recommended update",
    "updates.critical": "Required update",
  },
  fr: {
    "updates.title": "Nouvelle mise à jour disponible",
    "updates.versionLabel": "Version {{version}}",
    "updates.defaultNotes": "Corrections de bugs et améliorations des performances.",
    "updates.updateNow": "Mettre à jour",
    "updates.later": "Plus tard",
    "updates.updating": "Mise à jour…",
    "updates.restart": "Redémarrer",
    "updates.downloaded": "Téléchargement terminé — redémarrez pour terminer.",
    "updates.important": "Mise à jour recommandée",
    "updates.critical": "Mise à jour obligatoire",
  },
  ar: {
    "updates.title": "يتوفر تحديث جديد",
    "updates.versionLabel": "الإصدار {{version}}",
    "updates.defaultNotes": "إصلاحات للأخطاء وتحسينات على الأداء.",
    "updates.updateNow": "التحديث الآن",
    "updates.later": "لاحقًا",
    "updates.updating": "جارٍ التحديث…",
    "updates.restart": "إعادة التشغيل",
    "updates.downloaded": "اكتمل التنزيل — أعد التشغيل للإنهاء.",
    "updates.important": "تحديث موصى به",
    "updates.critical": "تحديث إلزامي",
  },
};

let mockLang = "en";
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key, opts) => {
      let s = mockStrings[mockLang][key] || key;
      if (opts && opts.version) s = s.replace("{{version}}", opts.version);
      return s;
    },
    i18n: { language: mockLang },
  }),
}));

jest.mock("../../native/platform", () => ({
  getAppType: () => "rider",
}));

function dump(name, container) {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name), container.innerHTML, "utf8");
}

const INFO = {
  severity: "normal",
  installedVersion: "1.4.6",
  latestVersion: "1.4.7",
  notes: {},
  storeUrl: "https://play.google.com/store/apps/details?id=com.yala.rider.mr",
};

describe("app update prompt captures", () => {
  it.each(["en", "fr", "ar"])("captures the normal prompt in %s", (language) => {
    mockLang = language;
    const { container } = render(
      <AppUpdatePrompt info={INFO} onUpdate={jest.fn()} onLater={jest.fn()} />
    );
    expect(container.innerHTML).toContain("app-update-card");
    dump(`prompt-normal-${language}.html`, container);
  });

  it("captures the critical (mandatory) prompt without a Later button", () => {
    mockLang = "en";
    const { container } = render(
      <AppUpdatePrompt
        info={{ ...INFO, severity: "critical" }}
        onUpdate={jest.fn()}
        onLater={jest.fn()}
      />
    );
    expect(container.innerHTML).toContain("app-update-backdrop--blocking");
    expect(container.innerHTML).not.toContain("app-update-btn--ghost");
    dump("prompt-critical-en.html", container);
  });
});

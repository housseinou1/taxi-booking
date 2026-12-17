import React, { createContext, useContext, useEffect, useState } from "react";

import { HR_LANG_EVENT, hrText, readHrLang, writeHrLang } from "./hrCopy";
import "./HrSection.css";

// Several HR pages embed other HR sections. The outermost chrome owns the language
// selector; nested chromes render their children only, so a page never shows two.
const ChromeContext = createContext(false);

export function useHrLang() {
  const [lang, setLang] = useState(readHrLang);

  useEffect(() => {
    const sync = () => setLang(readHrLang());
    window.addEventListener(HR_LANG_EVENT, sync);
    return () => window.removeEventListener(HR_LANG_EVENT, sync);
  }, []);

  return {
    lang,
    dir: lang === "ar" ? "rtl" : "ltr",
    t: (key) => hrText(lang, key),
    setLang: (next) => setLang(writeHrLang(next)),
  };
}

export default function HrChrome({ children }) {
  const nested = useContext(ChromeContext);
  const { lang, dir, t, setLang } = useHrLang();

  if (nested) return <>{children}</>;

  return (
    <ChromeContext.Provider value>
      <div className="yala-hr" dir={dir} lang={lang}>
        <div className="yala-hr__lang">
          <label htmlFor="yala-hr-lang">{t("language")}</label>
          <select
            id="yala-hr-lang"
            value={lang}
            onChange={(event) => setLang(event.target.value)}
          >
            <option value="en">EN — English</option>
            <option value="fr">FR — Français</option>
            <option value="ar">AR — العربية</option>
          </select>
        </div>
        {children}
      </div>
    </ChromeContext.Provider>
  );
}

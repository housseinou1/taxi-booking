import React, { useEffect, useState } from "react";

import { HR_LANG_EVENT, hrText, readHrLang, writeHrLang } from "./hrCopy";
import "./HrSection.css";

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
  const { lang, dir, t, setLang } = useHrLang();

  return (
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
  );
}

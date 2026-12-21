import React from "react";
import { useTranslation } from "react-i18next";

import { CORPORATE_IDENTITY } from "../../website/approvedCorporateIdentity";

export default function AdminFooter() {
  const { i18n } = useTranslation();
  const lang = String(i18n?.language || "en").toLowerCase().slice(0, 2);
  const values =
    CORPORATE_IDENTITY.values[lang] || CORPORATE_IDENTITY.values.en;
  const founderRole =
    CORPORATE_IDENTITY.signature.role[lang] ||
    CORPORATE_IDENTITY.signature.role.en;

  return (
    <footer className="admin-shell__footer admin-shell__flag-footer">
      <span className="notranslate" translate="no">
        {CORPORATE_IDENTITY.legalName}
      </span>
      <span>{values}</span>
      <span className="notranslate" translate="no">
        {CORPORATE_IDENTITY.signature.name} · {founderRole}
      </span>
      <span>
        {new Date().getFullYear()} © {CORPORATE_IDENTITY.legalName} · Internal use only
      </span>
    </footer>
  );
}

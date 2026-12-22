import React, { useEffect, useState } from "react";
import axios from "axios";
import { useTranslation } from "react-i18next";

import { API_URL } from "../../apiConfig";
import LetterPreview from "./LetterPreview";

export default function SharedDocumentPage({ token }) {
  const { t } = useTranslation();
  const [document, setDocument] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) {
      setError("not_found");
      return;
    }
    axios
      .get(`${API_URL}/correspondence/shared/${token}/`)
      .then((response) => setDocument(response.data))
      .catch(() => setError("not_found"));
  }, [token]);

  const lang = ["en", "fr", "ar"].includes(document?.language) ? document.language : "fr";

  return (
    <main className="corr-shared" dir={lang === "ar" ? "rtl" : "ltr"}>
      <h1 className="corr-shared__title">
        {t("correspondence.sharedTitle", { defaultValue: "Shared official document" })}
      </h1>
      {error ? (
        <p className="corr-error">
          {t("correspondence.sharedUnavailable", {
            defaultValue: "This shared document is unavailable or the link has expired.",
          })}
        </p>
      ) : null}
      {document ? (
        <div className="corr-shared__sheet">
          <LetterPreview identity={document.identity} document={document} stampUrl="" signatureUrl="" />
        </div>
      ) : null}
    </main>
  );
}

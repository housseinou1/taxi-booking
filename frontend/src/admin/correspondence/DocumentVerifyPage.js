import React, { useEffect, useState } from "react";
import axios from "axios";

import { API_URL } from "../../apiConfig";

export default function DocumentVerifyPage({ token }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) {
      setError("This document could not be verified.");
      return;
    }
    axios
      .get(`${API_URL}/correspondence/verify/${token}/`)
      .then((response) => setResult(response.data))
      .catch(() => setError("This document could not be verified."));
  }, [token]);

  return (
    <main className="corr-verify">
      <h1>YALA document verification</h1>
      {error ? <p className="corr-error">{error}</p> : null}
      {result?.authentic ? (
        <section>
          <p>This official document is authentic.</p>
          <p>
            Reference: <strong className="notranslate">{result.reference}</strong>
          </p>
          <p>Status: {result.status}</p>
          {result.subject ? <p>Subject: {result.subject}</p> : null}
          <p>{result.company}</p>
        </section>
      ) : null}
    </main>
  );
}

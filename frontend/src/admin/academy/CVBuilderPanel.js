import React, { useCallback, useEffect, useState } from "react";

import {
  deleteCV,
  downloadCVPdf,
  fetchCVPreview,
  fetchMyCVs,
  payCV,
  updateCV,
  uploadCVFile,
} from "./academyApi";
import { EmptyState, SectionHead } from "../fleet/fleetUi";
import { tr } from "../../i18nText";

/**
 * CV & Resume Builder — CEO-approved workflow:
 * Upload CV -> Choose Template -> Preview for Free -> Pay 150 MRU -> Download PDF.
 * The professional PDF stays locked until the verified payment webhook
 * confirms; re-downloads of a paid CV are always free.
 */

const TEMPLATES = [
  { value: "classic", label: "Classic" },
  { value: "modern", label: "Modern" },
  { value: "executive", label: "Executive" },
];

const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "fr", label: "Français" },
  { value: "ar", label: "العربية" },
];

const PROVIDERS = [
  { value: "bankily", label: "Bankily" },
  { value: "masravi", label: "Masravi" },
  { value: "sedad", label: "Sedad" },
];

function openBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function CVBuilderPanel() {
  const [cvs, setCvs] = useState([]);
  const [file, setFile] = useState(null);
  const [provider, setProvider] = useState("bankily");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await fetchMyCVs();
      setCvs(Array.isArray(data?.cvs) ? data.cvs : []);
    } catch {
      setError("Could not load your CVs.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const patchCV = (updated) =>
    setCvs((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));

  const handleUpload = async () => {
    if (!file) return;
    setBusy("upload");
    setError("");
    try {
      const created = await uploadCVFile(file);
      setNotice(
        created.extract_warning
          ? `Uploaded — automatic extraction was partial (${created.extract_warning}). You can edit details before generating.`
          : `Uploaded ${created.original_filename} — choose a template and preview for free.`
      );
      setFile(null);
      await load();
    } catch (err) {
      setError(err?.response?.data?.detail || tr("ui.upload_failed_pdf_or_docx_max_5_mb", "Upload failed — PDF or DOCX, max 5 MB."));
    } finally {
      setBusy("");
    }
  };

  const handleField = async (cv, field, value) => {
    try {
      const updated = await updateCV(cv.id, { [field]: value });
      patchCV(updated);
    } catch {
      setError("Could not save that change.");
    }
  };

  const handlePreview = async (cv) => {
    setBusy(`preview-${cv.id}`);
    try {
      const blob = await fetchCVPreview(cv.id);
      openBlob(blob, `${cv.cv_number}-preview.pdf`);
    } catch {
      setError("Preview unavailable right now.");
    } finally {
      setBusy("");
    }
  };

  const handlePay = async (cv) => {
    setBusy(`pay-${cv.id}`);
    setError("");
    try {
      const payment = await payCV(cv.id, provider);
      setNotice(
        `Payment ${payment.created ? "initiated" : "already pending"} — 150 MRU via ${payment.provider}. ` +
          `Reference ${payment.payment_reference}. The download unlocks automatically once the payment confirms.`
      );
    } catch (err) {
      setError(err?.response?.data?.detail || tr("ui.could_not_initiate_payment", "Could not initiate payment."));
    } finally {
      setBusy("");
    }
  };

  const handleDownload = async (cv) => {
    setBusy(`dl-${cv.id}`);
    try {
      const blob = await downloadCVPdf(cv.id);
      openBlob(blob, `${cv.cv_number}.pdf`);
    } catch (err) {
      setError(
        err?.response?.status === 402
          ? "Download requires a completed 150 MRU payment first."
          : "Download failed."
      );
    } finally {
      setBusy("");
    }
  };

  const handleDelete = async (cv) => {
    if (!window.confirm(`Delete ${cv.cv_number}? The uploaded file is removed permanently.`)) return;
    try {
      await deleteCV(cv.id);
      setCvs((prev) => prev.filter((item) => item.id !== cv.id));
      setNotice("CV deleted.");
    } catch {
      setError("Could not delete that CV.");
    }
  };

  return (
    <section className="fleet-section">
      <SectionHead
        title="CV & Resume Builder"
        hint="Upload a PDF or DOCX CV, pick a professional template, preview free — pay 150 MRU to unlock the downloadable PDF. Bankily, Masravi and Sedad accepted."
      />
      {notice ? (
        <div className="fleet-notice acad-notice" role="status">
          {notice}
        </div>
      ) : null}
      {error ? (
        <div className="fleet-notice acad-notice acad-notice--error" role="alert">
          {error}
        </div>
      ) : null}

      <div className="fleet-toolbar" style={{ gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <input
          type="file"
          accept=".pdf,.docx"
          aria-label="Upload your CV (PDF or DOCX)"
          onChange={(event) => setFile(event.target.files?.[0] || null)}
        />
        <button
          type="button"
          className="fleet-btn"
          disabled={!file || busy === "upload"}
          onClick={handleUpload}
        >
          {busy === "upload" ? "Uploading..." : "Upload CV"}
        </button>
        <label className="fleet-field" style={{ marginLeft: "auto" }}>
          <span className="fleet-field__label">Payment method</span>
          <select
            className="fleet-select"
            value={provider}
            onChange={(event) => setProvider(event.target.value)}
          >
            {PROVIDERS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {!cvs.length ? (
        <EmptyState
          title="No CVs yet"
          hint="Upload your existing CV in PDF or DOCX to get started — previewing a redesign is always free."
        />
      ) : (
        <div className="fleet-table-wrap">
          <table className="fleet-table" aria-label="My CVs">
            <thead>
              <tr>
                <th scope="col">CV</th>
                <th scope="col">Template</th>
                <th scope="col">Language</th>
                <th scope="col">Status</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {cvs.map((cv) => (
                <tr key={cv.id}>
                  <td>
                    <strong>{cv.cv_number}</strong>
                    <br />
                    <small>{cv.original_filename}</small>
                    <br />
                    <small>
                      {cv.extracted_data?.name || tr("ui.name_not_detected", "Name not detected")}
                      {Array.isArray(cv.extracted_data?.emails) && cv.extracted_data.emails[0]
                        ? ` · ${cv.extracted_data.emails[0]}`
                        : ""}
                    </small>
                  </td>
                  <td>
                    <select
                      className="fleet-select"
                      value={cv.template}
                      aria-label={`Template for ${cv.cv_number}`}
                      onChange={(event) => handleField(cv, "template", event.target.value)}
                    >
                      {TEMPLATES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      className="fleet-select"
                      value={cv.language}
                      aria-label={`Language for ${cv.cv_number}`}
                      onChange={(event) => handleField(cv, "language", event.target.value)}
                    >
                      {LANGUAGES.map((l) => (
                        <option key={l.value} value={l.value}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    {cv.paid ? (
                      <span className="fleet-pill fleet-pill--ok">Paid — downloads free</span>
                    ) : (
                      <span className="fleet-pill">150 MRU to unlock</span>
                    )}
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="fleet-btn fleet-btn--sm"
                        disabled={busy === `preview-${cv.id}`}
                        onClick={() => handlePreview(cv)}
                      >
                        Preview free
                      </button>
                      {!cv.paid ? (
                        <button
                          type="button"
                          className="fleet-btn fleet-btn--sm fleet-btn--primary"
                          disabled={busy === `pay-${cv.id}`}
                          onClick={() => handlePay(cv)}
                        >
                          Pay 150 MRU
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="fleet-btn fleet-btn--sm fleet-btn--primary"
                          disabled={busy === `dl-${cv.id}`}
                          onClick={() => handleDownload(cv)}
                        >
                          Download PDF
                        </button>
                      )}
                      <button
                        type="button"
                        className="fleet-btn fleet-btn--sm fleet-btn--danger"
                        onClick={() => handleDelete(cv)}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

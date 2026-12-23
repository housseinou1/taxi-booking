import React, { useCallback, useEffect, useMemo, useState } from "react";

import {
  AlertBanner,
  CardSkeleton,
  RetryBlock,
  Select,
  StatusChip,
} from "../components/library";
import {
  downloadBlob,
  downloadCorrespondencePdf,
  downloadCorrespondenceWord,
  fetchCorrespondenceDocuments,
  fetchCorrespondenceLookups,
  shareCorrespondenceDocument,
} from "../correspondence/correspondenceApi";
import { useHrLang } from "./HrChrome";
import { fetchRegisterCategories } from "./hrCorrespondenceApi";
import { hrText } from "./hrCopy";

const REGISTER_ICONS = {
  nominations: "📋",
  recruitment: "🧾",
  contracts: "📄",
  attestations: "🏅",
  promotions_mutations: "📈",
  authorizations: "🔑",
  leave: "🌴",
  mission_orders: "✈️",
  training: "🎓",
  payroll: "💰",
  discipline: "⚠️",
  admin_notifications: "🔔",
  end_of_contract: "📤",
  general_admin: "🗂️",
  direction_generale: "🏛️",
  banking_finance: "🏦",
  institutional: "🏢",
  partnerships: "🤝",
  archives: "🗄️",
};

const STATUS_OPTIONS = [
  "draft",
  "pending_approval",
  "approved",
  "signed",
  "issued",
  "archived",
  "cancelled",
];
const STATUS_TONE = {
  draft: "neutral",
  pending_approval: "warning",
  approved: "info",
  signed: "info",
  issued: "success",
  archived: "neutral",
  cancelled: "danger",
};
const LANGUAGE_OPTIONS = ["fr", "ar", "en"];

const EMPTY_FILTERS = {
  employee: "",
  recipient: "",
  department: "",
  reference: "",
  issued_from: "",
  issued_to: "",
  effective_from: "",
  effective_to: "",
  language: "",
  status: "",
};

const PAGE_SIZE = 25;
const DAY_LOCALES = { fr: "fr-FR", en: "en-GB", ar: "ar-EG" };

export default function HrCorrespondence() {
  const { t, lang } = useHrLang();

  const [register, setRegister] = useState({ categories: [], can_edit: false });
  const [category, setCategory] = useState("");
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [applied, setApplied] = useState(EMPTY_FILTERS);
  const [employees, setEmployees] = useState([]);

  const [documents, setDocuments] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [restricted, setRestricted] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [shareLink, setShareLink] = useState(null);

  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(DAY_LOCALES[lang] || "en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
    [lang]
  );

  const day = useCallback(
    (iso) => {
      if (!iso) return "—";
      const date = /^\d{4}-\d{2}-\d{2}$/.test(iso)
        ? new Date(`${iso}T00:00:00`)
        : new Date(iso);
      return Number.isNaN(date.getTime()) ? iso : dateFormatter.format(date);
    },
    [dateFormatter]
  );

  const categoryLabels = useMemo(() => {
    const map = {};
    register.categories.forEach((row) => {
      map[row.key] = row.label;
    });
    return map;
  }, [register.categories]);

  useEffect(() => {
    let live = true;
    fetchRegisterCategories(lang)
      .then((response) => {
        if (!live) return;
        setRegister(response.data || { categories: [] });
      })
      .catch((err) => {
        if (!live) return;
        if (err?.response?.status === 403) {
          setRestricted(true);
        }
      });
    return () => {
      live = false;
    };
  }, [lang]);

  useEffect(() => {
    let live = true;
    fetchCorrespondenceLookups()
      .then((response) => {
        if (!live) return;
        setEmployees(response.data?.employees || []);
      })
      .catch(() => {
        // Employee dropdown stays empty; the register still works without it.
      });
    return () => {
      live = false;
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = Object.fromEntries(
        Object.entries(applied).filter(([, value]) => String(value || "").trim() !== "")
      );
      if (category) params.register_category = category;
      const response = await fetchCorrespondenceDocuments(params);
      setDocuments(response.data || []);
    } catch (err) {
      if (err?.response?.status === 403) {
        setRestricted(true);
        setDocuments([]);
      } else {
        setError(err?.response?.data?.detail || hrText(lang, "rcLoadFail"));
        setDocuments(null);
      }
    } finally {
      setLoading(false);
    }
  }, [category, applied, lang]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [documents]);

  const departments = useMemo(() => {
    const seen = new Set();
    (documents || []).forEach((doc) => {
      if (doc.department) seen.add(doc.department);
    });
    return Array.from(seen).sort();
  }, [documents]);

  const setField = (name) => (eventOrValue) => {
    const value = eventOrValue?.target ? eventOrValue.target.value : eventOrValue;
    setFilters((prev) => ({ ...prev, [name]: value }));
  };

  const resetFilters = () => {
    setFilters(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
    setCategory("");
  };

  const runAction = async (key, fn) => {
    setBusy(key);
    setNotice("");
    try {
      await fn();
    } catch (err) {
      setNotice(err?.response?.data?.detail || t("rcActionFail"));
    } finally {
      setBusy("");
    }
  };

  const openPdf = (doc, { preview }) =>
    runAction(`pdf-${doc.id}`, async () => {
      const response = await downloadCorrespondencePdf(doc.id, { preview });
      const url = URL.createObjectURL(response.data);
      if (preview) {
        window.open(url, "_blank", "noopener");
      } else {
        downloadBlob(response.data, `${doc.reference}.pdf`);
        URL.revokeObjectURL(url);
      }
    });

  const downloadWord = (doc) =>
    runAction(`word-${doc.id}`, async () => {
      const response = await downloadCorrespondenceWord(doc.id);
      downloadBlob(response.data, `${doc.reference}.doc`);
    });

  const printDoc = (doc) =>
    runAction(`print-${doc.id}`, async () => {
      const response = await downloadCorrespondencePdf(doc.id, { preview: true });
      const url = URL.createObjectURL(response.data);
      const frame = document.createElement("iframe");
      frame.style.display = "none";
      frame.src = url;
      frame.onload = () => {
        try {
          frame.contentWindow?.focus();
          frame.contentWindow?.print();
        } finally {
          setTimeout(() => {
            frame.remove();
            URL.revokeObjectURL(url);
          }, 60000);
        }
      };
      document.body.appendChild(frame);
    });

  const copyText = async (text, messageKey) => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(t(messageKey));
    } catch {
      window.prompt(t("rcCopyManual"), text);
    }
  };

  const shareDoc = (doc) =>
    runAction(`share-${doc.id}`, async () => {
      const shared = await shareCorrespondenceDocument(doc.id, 30);
      const token = (shared.data.share_path || "").split("/").pop();
      const url = `${window.location.origin}/shared/document/${token}`;
      setShareLink({ url, reference: doc.reference });
      copyText(url, "rcShareCopied");
    });

  if (restricted) {
    return <AlertBanner tone="warning">{t("rcRestricted")}</AlertBanner>;
  }

  return (
    <div className="hr-reg">
      <header className="hr-reg__head">
        <h2 className="yala-hr__section">{t("rcTitle")}</h2>
        <p className="yala-hr__lead">{t("rcLead")}</p>
      </header>

      {/* The 19 official register categories — organized document folders. */}
      <div className="hr-reg__folders" role="list">
        <button
          type="button"
          className={`hr-reg__folder ${category === "" ? "hr-reg__folder--active" : ""}`}
          onClick={() => setCategory("")}
        >
          <span className="hr-reg__folder-icon" aria-hidden>📁</span>
          <span className="hr-reg__folder-label">{t("rcAllDocs")}</span>
          <span className="hr-reg__folder-count">
            {register.categories.reduce((sum, row) => sum + row.count, 0)}
          </span>
        </button>
        {register.categories.map((row) => (
          <button
            key={row.key}
            type="button"
            className={`hr-reg__folder ${category === row.key ? "hr-reg__folder--active" : ""}`}
            onClick={() => setCategory(category === row.key ? "" : row.key)}
          >
            <span className="hr-reg__folder-icon" aria-hidden>
              {REGISTER_ICONS[row.key] || "📁"}
            </span>
            <span className="hr-reg__folder-label">{row.label}</span>
            {row.restricted ? (
              <span className="hr-reg__folder-lock" title={t("rcRestrictedCat")}>
                🔒
              </span>
            ) : null}
            <span className="hr-reg__folder-count">{row.count}</span>
          </button>
        ))}
      </div>

      {/* Professional document register — every requested filter. */}
      <form
        className="hr-reg__filters"
        onSubmit={(event) => {
          event.preventDefault();
          setApplied(filters);
        }}
      >
        <div className="hr-reg__filters-grid">
          <Select
            label={t("rcFilterCategory")}
            value={category}
            onChange={(value) => setCategory(value)}
            options={register.categories.map((row) => ({ value: row.key, label: row.label }))}
            placeholder={t("rcAllCategories")}
          />
          <Select
            label={t("rcFilterEmployee")}
            value={filters.employee}
            onChange={(value) => setFilters((prev) => ({ ...prev, employee: value }))}
            options={employees.map((emp) => ({
              value: String(emp.id),
              label: emp.detail ? `${emp.name} — ${emp.detail}` : emp.name,
            }))}
            placeholder={t("rcAllEmployees")}
          />
          <Select
            label={t("rcFilterDepartment")}
            value={filters.department}
            onChange={(value) => setFilters((prev) => ({ ...prev, department: value }))}
            options={departments.map((dep) => ({ value: dep, label: dep }))}
            placeholder={t("rcAllDepartments")}
          />
          <Select
            label={t("rcFilterLanguage")}
            value={filters.language}
            onChange={(value) => setFilters((prev) => ({ ...prev, language: value }))}
            options={LANGUAGE_OPTIONS.map((code) => ({ value: code, label: code.toUpperCase() }))}
            placeholder={t("rcAllLanguages")}
          />
          <Select
            label={t("rcFilterStatus")}
            value={filters.status}
            onChange={(value) => setFilters((prev) => ({ ...prev, status: value }))}
            options={STATUS_OPTIONS.map((code) => ({ value: code, label: t(`rcStatus_${code}`) }))}
            placeholder={t("rcAllStatuses")}
          />
          <div className="yala-hr__field">
            <label htmlFor="hr-reg-recipient">{t("rcFilterRecipient")}</label>
            <input
              id="hr-reg-recipient"
              type="text"
              value={filters.recipient}
              onChange={setField("recipient")}
            />
          </div>
          <div className="yala-hr__field">
            <label htmlFor="hr-reg-reference">{t("rcFilterReference")}</label>
            <input
              id="hr-reg-reference"
              type="text"
              value={filters.reference}
              onChange={setField("reference")}
            />
          </div>
        </div>
        <div className="hr-reg__dates">
          <fieldset className="hr-reg__dategroup">
            <legend>{t("rcIssuedPeriod")}</legend>
            <div className="hr-reg__datepair">
              <div className="yala-hr__field">
                <label htmlFor="hr-reg-issued-from">{t("rcIssuedFrom")}</label>
                <input
                  id="hr-reg-issued-from"
                  type="date"
                  value={filters.issued_from}
                  onChange={setField("issued_from")}
                />
              </div>
              <div className="yala-hr__field">
                <label htmlFor="hr-reg-issued-to">{t("rcIssuedTo")}</label>
                <input
                  id="hr-reg-issued-to"
                  type="date"
                  value={filters.issued_to}
                  onChange={setField("issued_to")}
                />
              </div>
            </div>
          </fieldset>
          <fieldset className="hr-reg__dategroup">
            <legend>{t("rcEffectivePeriod")}</legend>
            <div className="hr-reg__datepair">
              <div className="yala-hr__field">
                <label htmlFor="hr-reg-effective-from">{t("rcEffectiveFrom")}</label>
                <input
                  id="hr-reg-effective-from"
                  type="date"
                  value={filters.effective_from}
                  onChange={setField("effective_from")}
                />
              </div>
              <div className="yala-hr__field">
                <label htmlFor="hr-reg-effective-to">{t("rcEffectiveTo")}</label>
                <input
                  id="hr-reg-effective-to"
                  type="date"
                  value={filters.effective_to}
                  onChange={setField("effective_to")}
                />
              </div>
            </div>
          </fieldset>
        </div>
        <div className="hr-reg__filter-actions">
          <button type="submit" className="yala-hr__btn">
            {t("rcApply")}
          </button>
          <button type="button" className="yala-hr__btn yala-hr__btn--ghost" onClick={resetFilters}>
            {t("rcReset")}
          </button>
        </div>
      </form>

      {notice ? <AlertBanner tone="info">{notice}</AlertBanner> : null}
      {shareLink ? (
        <AlertBanner tone="info">
          {t("rcShareReady")}{" "}
          <a href={shareLink.url} target="_blank" rel="noreferrer">
            {shareLink.url}
          </a>
        </AlertBanner>
      ) : null}

      {loading ? (
        <CardSkeleton />
      ) : error ? (
        <RetryBlock message={error} onRetry={load} />
      ) : !documents || documents.length === 0 ? (
        <div className="hr-reg__table-card">
          <p className="hr-reg__empty">{t("rcEmpty")}</p>
        </div>
      ) : (
        <div className="hr-reg__table-card">
          <div className="hr-reg__table-meta">
            {documents.length} {t("rcDocuments")}
          </div>
          <div className="yala-hr__table-wrap">
            <table className="yala-hr__table">
            <thead>
              <tr>
                <th>{t("reference")}</th>
                <th>{t("documentTitle")}</th>
                <th>{t("category")}</th>
                <th>{t("rcEmployee")}</th>
                <th>{t("department")}</th>
                <th>{t("rcIssuedOn")}</th>
                <th>{t("rcEffectiveOn")}</th>
                <th>{t("status")}</th>
                <th>{t("rcLanguage")}</th>
                <th>{t("rcActions")}</th>
              </tr>
            </thead>
            <tbody>
              {documents.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((doc) => (
                <tr key={doc.id}>
                  <td className="hr-reg__ref">{doc.reference}</td>
                  <td>{doc.subject}</td>
                  <td>
                    {doc.register_category
                      ? categoryLabels[doc.register_category] || doc.register_category
                      : "—"}
                    {doc.confidential ? <span title={t("rcConfidential")}> 🔒</span> : null}
                  </td>
                  <td>
                    {(doc.linked_employees || []).length
                      ? doc.linked_employees.map((emp) => emp.full_name).join(", ")
                      : doc.recipient_name || "—"}
                  </td>
                  <td>{doc.department || "—"}</td>
                  <td>{day(doc.issued_on)}</td>
                  <td>{day(doc.effective_on)}</td>
                  <td>
                    <StatusChip
                      label={t(`rcStatus_${doc.status}`)}
                      tone={STATUS_TONE[doc.status] || "neutral"}
                    />
                  </td>
                  <td>{(doc.language || "").toUpperCase()}</td>
                  <td>
                    <div className="hr-reg__row-actions">
                      <button
                        type="button"
                        className="yala-hr__btn yala-hr__btn--small"
                        title={t("rcPreview")}
                        disabled={busy === `pdf-${doc.id}`}
                        onClick={() => openPdf(doc, { preview: true })}
                      >
                        {t("rcPreview")}
                      </button>
                      <button
                        type="button"
                        className="yala-hr__btn yala-hr__btn--small"
                        title={t("rcDownload")}
                        disabled={busy === `pdf-${doc.id}`}
                        onClick={() => openPdf(doc, { preview: false })}
                      >
                        {t("rcDownload")}
                      </button>
                      <button
                        type="button"
                        className="yala-hr__btn yala-hr__btn--small"
                        title={t("rcDownloadWord")}
                        disabled={busy === `word-${doc.id}`}
                        onClick={() => downloadWord(doc)}
                      >
                        {t("rcDownloadWord")}
                      </button>
                      <button
                        type="button"
                        className="yala-hr__btn yala-hr__btn--small"
                        title={t("rcPrint")}
                        disabled={busy === `print-${doc.id}`}
                        onClick={() => printDoc(doc)}
                      >
                        {t("rcPrint")}
                      </button>
                      <button
                        type="button"
                        className="yala-hr__btn yala-hr__btn--small"
                        title={t("rcCopyRef")}
                        onClick={() => copyText(doc.reference, "rcCopied")}
                      >
                        {t("rcCopyRef")}
                      </button>
                      {doc.status === "issued" || doc.status === "archived" ? (
                        <button
                          type="button"
                          className="yala-hr__btn yala-hr__btn--small"
                          title={t("rcShare")}
                          disabled={busy === `share-${doc.id}`}
                          onClick={() => shareDoc(doc)}
                        >
                          {t("rcShare")}
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          {documents.length > PAGE_SIZE ? (
            <div className="hr-reg__pager">
              <span>
                {t("rcPage")} {page} / {Math.ceil(documents.length / PAGE_SIZE)}
              </span>
              <button
                type="button"
                className="yala-hr__btn yala-hr__btn--small yala-hr__btn--ghost"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                {t("rcPrev")}
              </button>
              <button
                type="button"
                className="yala-hr__btn yala-hr__btn--small"
                disabled={page >= Math.ceil(documents.length / PAGE_SIZE)}
                onClick={() =>
                  setPage((p) => Math.min(Math.ceil(documents.length / PAGE_SIZE), p + 1))
                }
              >
                {t("rcNext")}
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

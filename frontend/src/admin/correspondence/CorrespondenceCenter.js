import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { apiErrorMessage } from "../layouts/errors/apiErrorMessage";
import LetterPreview from "./LetterPreview";
import SearchableSelect from "./SearchableSelect";
import {
  createCorrespondenceDocument,
  createCustomTemplate,
  downloadBlob,
  downloadCorrespondencePdf,
  downloadCorrespondenceWord,
  fetchCorrespondenceCatalog,
  fetchCorrespondenceDashboard,
  fetchCorrespondenceDocument,
  fetchCorrespondenceDocuments,
  fetchCorrespondenceIdentity,
  fetchCorrespondenceLookups,
  fetchSharedCorrespondence,
  shareCorrespondenceDocument,
  transitionCorrespondenceDocument,
  updateCorrespondenceDocument,
  updateCorrespondenceIdentity,
} from "./correspondenceApi";
import "./correspondence.css";

const SECTIONS = [
  ["/admin/correspondence", "dashboard", "Correspondence Dashboard"],
  ["/admin/correspondence/create", "create", "Create a Letter"],
  ["/admin/correspondence/templates", "templates", "Document Templates"],
  ["/admin/correspondence/incoming", "incoming", "Incoming Correspondence"],
  ["/admin/correspondence/outgoing", "outgoing", "Outgoing Correspondence"],
  ["/admin/correspondence/pending", "pending", "Pending Approvals"],
  ["/admin/correspondence/archives", "archives", "Document Archives"],
  ["/admin/company-information", "identity", "Company Information"],
];

const STATUSES = [
  "draft",
  "pending_approval",
  "approved",
  "signed",
  "issued",
  "archived",
  "cancelled",
];

function currentSection(pathname) {
  if (pathname?.startsWith("/admin/correspondence/shared/")) return "shared";
  if (pathname && /^\/admin\/correspondence\/\d+$/.test(pathname)) return "detail";
  if (pathname === "/admin/company-information" || pathname === "/admin/correspondence/identity") {
    return "identity";
  }
  const match = SECTIONS.find(([path]) => path === pathname);
  return match ? match[1] : "dashboard";
}

function emptyDraft() {
  return {
    category: "administration",
    template_key: "official_administrative_letter",
    department: "Administration",
    language: "en",
    direction: "outgoing",
    subject: "",
    recipient_name: "",
    recipient_address: "",
    recipient_kind: "",
    recipient_record_id: "",
    city_name: "Nouakchott",
    place_of_issuance: "Nouakchott",
    issued_on: new Date().toISOString().slice(0, 10),
    greeting: "",
    body: "",
    closing: "",
    attachments_note: "",
    confidential: false,
    signatory_name: "Housseinou Sakho",
  };
}

function optionList(values) {
  return (values || []).map((value) =>
    typeof value === "string" ? { value, label: value } : value
  );
}

export default function CorrespondenceCenter({ pathname }) {
  const { t, i18n } = useTranslation();
  const section = currentSection(pathname);
  const detailId = section === "detail" ? pathname.split("/").pop() : null;
  const shareToken = section === "shared" ? pathname.split("/").pop() : null;

  const [language, setLanguage] = useState("en");
  const [catalog, setCatalog] = useState(null);
  const [lookups, setLookups] = useState(null);
  const [identity, setIdentity] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [rows, setRows] = useState([]);
  const [draft, setDraft] = useState(emptyDraft());
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [identityForm, setIdentityForm] = useState({ nif: "", registration_number: "" });
  const [identitySaved, setIdentitySaved] = useState("");
  const [filters, setFilters] = useState({
    q: "",
    category: "",
    city_name: "",
    status: "",
    department: "",
    recipient: "",
    created_from: "",
    created_to: "",
    approved_from: "",
    approved_to: "",
    signatory_name: "",
  });
  useEffect(() => {
    const id = "corr-contrast-fix";
    if (document.getElementById(id)) return undefined;
    const style = document.createElement("style");
    style.id = id;
    style.textContent = `
      .admin-shell .corr-root input,
      .admin-shell .corr-root select,
      .admin-shell .corr-root textarea {
        background: #ffffff !important;
        color: #111827 !important;
        border-color: rgba(0, 98, 51, 0.28) !important;
      }
    `;
    document.head.appendChild(style);
    const paint = () => {
      document.querySelectorAll(".corr-root input, .corr-root select, .corr-root textarea").forEach((el) => {
        el.style.setProperty("background", "#ffffff", "important");
        el.style.setProperty("background-color", "#ffffff", "important");
        el.style.setProperty("color", "#111827", "important");
      });
    };
    paint();
    const observer = new MutationObserver(paint);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      const node = document.getElementById(id);
      if (node) node.remove();
    };
  }, []);

  const [custom, setCustom] = useState({
    key: "",
    name_en: "",
    name_fr: "",
    name_ar: "",
    body_en: "",
    body_fr: "",
    body_ar: "",
    category: "custom",
  });

  useEffect(() => {
    Promise.all([
      fetchCorrespondenceCatalog(language),
      fetchCorrespondenceLookups(),
      fetchCorrespondenceIdentity(language),
      fetchCorrespondenceDashboard(),
    ])
      .then(([cat, look, ident, dash]) => {
        setCatalog(cat.data);
        setLookups(look.data);
        setIdentity(ident.data);
        setIdentityForm({
          nif: ident.data?.nif || "",
          registration_number: ident.data?.registration_number || "",
        });
        setDashboard(dash.data);
        setError("");
      })
      .catch((err) => setError(apiErrorMessage(err, { resource: "Correspondence" })));
  }, [language]);

  useEffect(() => {
    if (section === "create") {
      const params = new URLSearchParams(window.location.search);
      const templateKey = params.get("template");
      setSelected(null);
      setDraft((prev) => ({ ...emptyDraft(), template_key: templateKey || prev.template_key, direction: "outgoing" }));
    }
    if (section === "incoming") {
      setDraft((prev) => ({ ...prev, direction: "incoming" }));
    }
  }, [section]);

  useEffect(() => {
    const params = { ...filters };
    if (section === "incoming") params.direction = "incoming";
    if (section === "outgoing") params.direction = "outgoing";
    if (section === "pending") params.status = "pending_approval";
    if (section === "archives") params.status = params.status || "archived";
    if (["incoming", "outgoing", "pending", "archives", "dashboard"].includes(section)) {
      fetchCorrespondenceDocuments(params)
        .then((response) => setRows(response.data || []))
        .catch((err) => setError(apiErrorMessage(err, { resource: "Correspondence" })));
    }
  }, [section, filters]);

  useEffect(() => {
    if (!detailId) return;
    fetchCorrespondenceDocument(detailId)
      .then((response) => {
        setSelected(response.data);
        setDraft({ ...emptyDraft(), ...response.data });
      })
      .catch((err) => setError(apiErrorMessage(err, { resource: "Correspondence" })));
  }, [detailId]);

  useEffect(() => {
    if (!shareToken) return;
    fetchSharedCorrespondence(shareToken)
      .then((response) => {
        setSelected(response.data);
        setDraft({ ...emptyDraft(), ...response.data });
      })
      .catch((err) => setError(apiErrorMessage(err, { resource: "Correspondence" })));
  }, [shareToken]);

  const templates = useMemo(() => {
    const builtIn = catalog?.templates || [];
    const customRows = (catalog?.custom_templates || []).map((row) => ({
      key: row.key,
      category: row.category,
      name: row[`name_${language}`] || row.name_en,
      subject: row[`subject_${language}`] || row.subject_en,
      body: row[`body_${language}`] || row.body_en,
      ceo_required: row.ceo_required,
    }));
    return [...builtIn, ...customRows];
  }, [catalog, language]);

  const recipientOptions = useMemo(() => {
    const rowsOut = [
      ...(lookups?.employees || []),
      ...(lookups?.drivers || []),
      ...(lookups?.couriers || []),
      ...(lookups?.ambassadors || []),
    ];
    const seen = new Set();
    return rowsOut
      .filter((row) => {
        const key = `${row.kind}-${row.id}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((row) => ({
        value: `${row.kind}:${row.id}`,
        label: `${row.name} (${row.kind})`,
        name: row.name,
        kind: row.kind,
        id: row.id,
      }));
  }, [lookups]);

  useEffect(() => {
    if (section !== "create" || !templates.length) return;
    const templateKey = new URLSearchParams(window.location.search).get("template");
    if (templateKey) applyTemplate(templateKey);
    // Apply the requested template once the catalog is available.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, templates.length]);

  const applyTemplate = (key) => {
    const template = templates.find((item) => item.key === key);
    setDraft((prev) => ({
      ...prev,
      template_key: key,
      category: template?.category || prev.category,
      subject: template?.subject || prev.subject,
      body: template?.body || prev.body,
    }));
  };

  const saveDraft = async (direction = draft.direction) => {
    setBusy(true);
    try {
      const payload = { ...draft, direction };
      const response = selected?.id
        ? await updateCorrespondenceDocument(selected.id, payload)
        : await createCorrespondenceDocument(payload);
      setSelected(response.data);
      setDraft({ ...emptyDraft(), ...response.data });
      window.location.href = `/admin/correspondence/${response.data.id}`;
    } catch (err) {
      setError(apiErrorMessage(err, { resource: "Correspondence" }));
    } finally {
      setBusy(false);
    }
  };

  const runTransition = async (status) => {
    if (!selected?.id) return;
    if (["approved", "signed", "issued", "cancelled"].includes(status)) {
      const ok = window.confirm(
        t("correspondence.confirmTransition", {
          defaultValue: `Confirm ${status.replace("_", " ")} for ${selected.reference}? Signature and stamp are applied only after this authorization.`,
        })
      );
      if (!ok) return;
    }
    setBusy(true);
    try {
      const response = await transitionCorrespondenceDocument(selected.id, status);
      setSelected(response.data);
      setDraft({ ...emptyDraft(), ...response.data });
    } catch (err) {
      setError(apiErrorMessage(err, { resource: "Correspondence" }));
    } finally {
      setBusy(false);
    }
  };

  const showEditor = section === "create" || section === "detail" || section === "shared";
  const showTable = ["incoming", "outgoing", "pending", "archives", "dashboard"].includes(section);

  const saveIdentity = async (event) => {
    event.preventDefault();
    setBusy(true);
    setIdentitySaved("");
    try {
      const response = await updateCorrespondenceIdentity({
        language,
        nif: identityForm.nif,
        registration_number: identityForm.registration_number,
      });
      setIdentity(response.data);
      setIdentityForm({
        nif: response.data?.nif || "",
        registration_number: response.data?.registration_number || "",
      });
      setIdentitySaved(
        t("correspondence.identitySaved", {
          defaultValue:
            "Company information saved. NIF and registration appear on the letterhead only after they are stored.",
        })
      );
      setError("");
    } catch (err) {
      setError(apiErrorMessage(err, { resource: "Correspondence" }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="corr-root notranslate" translate="no" dir={language === "ar" ? "rtl" : "ltr"}>
      <header className="corr-header">
        <div>
          <h2>{t("correspondence.title", { defaultValue: "Administrative Correspondence & Documents" })}</h2>
          <p className="corr-hint">
            {t("correspondence.lead", {
              defaultValue: "Official letters, approvals, archives and authenticity verification.",
            })}
          </p>
        </div>
        <label>
          {t("correspondence.language", { defaultValue: "Language" })}
          <select
            value={language}
            onChange={(event) => {
              const next = event.target.value;
              setLanguage(next);
              i18n.changeLanguage(next);
            }}
          >
            <option value="en">English</option>
            <option value="fr">Français</option>
            <option value="ar">العربية</option>
          </select>
        </label>
      </header>

      <nav className="corr-subnav" aria-label="Correspondence sections">
        {SECTIONS.map(([path, id, label]) => (
          <a key={id} href={path} className={section === id ? "is-active" : ""}>
            {t(`correspondence.nav.${id}`, { defaultValue: label })}
          </a>
        ))}
      </nav>

      {error ? <p className="corr-error">{error}</p> : null}

      {section === "identity" ? (
        <section className="corr-panel">
          <h3>{t("correspondence.nav.identity", { defaultValue: "Company Information" })}</h3>
          <p className="corr-hint">
            {t("correspondence.identityLead", {
              defaultValue:
                "The official letterhead is fixed. NIF and company registration stay configurable and hidden until the official documents are available. The Founder & CEO can store them here without a new deployment. Official issuance of documents that require these numbers is blocked until both values are stored. Numbers are never invented.",
            })}
          </p>
          <p className="notranslate" translate="no">
            <strong>{identity?.legal_name || "YALA TECHNOLOGIES – MAURITANIA SUARL"}</strong>
          </p>
          <p>{identity?.address_display}</p>
          <p>
            {identity?.email} · {identity?.website}
          </p>
          {identity?.letterhead_identifiers ? <p>{identity.letterhead_identifiers}</p> : null}
          {identity?.can_configure ? (
            <form className="corr-form" onSubmit={saveIdentity}>
              <label>
                {t("correspondence.nif", { defaultValue: "NIF" })}
                <input
                  className="notranslate"
                  translate="no"
                  autoComplete="off"
                  value={identityForm.nif}
                  onChange={(event) => setIdentityForm({ ...identityForm, nif: event.target.value })}
                />
              </label>
              <label>
                {t("correspondence.registrationNumber", { defaultValue: "Company registration number" })}
                <input
                  className="notranslate"
                  translate="no"
                  autoComplete="off"
                  value={identityForm.registration_number}
                  onChange={(event) =>
                    setIdentityForm({ ...identityForm, registration_number: event.target.value })
                  }
                />
              </label>
              <button type="submit" disabled={busy}>
                {t("correspondence.saveIdentity", { defaultValue: "Save company identifiers" })}
              </button>
            </form>
          ) : (
            <p>
              {t("correspondence.identityReadOnly", {
                defaultValue: "Only the Founder & CEO can update the NIF and company registration number.",
              })}
            </p>
          )}
          {identitySaved ? <p className="corr-hint">{identitySaved}</p> : null}
          {identity?.registration_notice ? <p className="corr-hint">{identity.registration_notice}</p> : null}
        </section>
      ) : null}

      {section === "dashboard" && dashboard ? (
        <section className="corr-panel">
          <div className="corr-grid">
            {STATUSES.map((status) => (
              <div key={status} className="corr-card">
                <span>{status.replace("_", " ")}</span>
                <strong>{dashboard.counts?.[status] ?? 0}</strong>
              </div>
            ))}
            <div className="corr-card">
              <span>{t("correspondence.nav.incoming", { defaultValue: "Incoming Correspondence" })}</span>
              <strong>{dashboard.incoming ?? 0}</strong>
            </div>
            <div className="corr-card">
              <span>{t("correspondence.nav.outgoing", { defaultValue: "Outgoing Correspondence" })}</span>
              <strong>{dashboard.outgoing ?? 0}</strong>
            </div>
          </div>
        </section>
      ) : null}

      {section === "templates" ? (
        <section className="corr-panel">
          <div className="corr-grid">
            {templates.map((item) => (
              <a key={item.key} className="corr-card" href={`/admin/correspondence/create?template=${item.key}`}>
                <span>{item.category}</span>
                <strong>{item.name}</strong>
              </a>
            ))}
          </div>
          <h3>{t("correspondence.customTemplate", { defaultValue: "Custom template" })}</h3>
          <div className="corr-form">
            <label>
              Key
              <input value={custom.key} onChange={(event) => setCustom({ ...custom, key: event.target.value })} />
            </label>
            <label>
              English name
              <input value={custom.name_en} onChange={(event) => setCustom({ ...custom, name_en: event.target.value })} />
            </label>
            <label>
              French name
              <input value={custom.name_fr} onChange={(event) => setCustom({ ...custom, name_fr: event.target.value })} />
            </label>
            <label>
              Arabic name
              <input value={custom.name_ar} onChange={(event) => setCustom({ ...custom, name_ar: event.target.value })} />
            </label>
            <label>
              English body
              <textarea value={custom.body_en} onChange={(event) => setCustom({ ...custom, body_en: event.target.value })} />
            </label>
            <label>
              French body
              <textarea value={custom.body_fr} onChange={(event) => setCustom({ ...custom, body_fr: event.target.value })} />
            </label>
            <label>
              Arabic body
              <textarea value={custom.body_ar} onChange={(event) => setCustom({ ...custom, body_ar: event.target.value })} />
            </label>
          </div>
          <button
            type="button"
            className="corr-btn corr-btn--primary"
            onClick={async () => {
              try {
                await createCustomTemplate(custom);
                const refreshed = await fetchCorrespondenceCatalog(language);
                setCatalog(refreshed.data);
              } catch (err) {
                setError(apiErrorMessage(err, { resource: "Correspondence" }));
              }
            }}
          >
            {t("correspondence.saveTemplate", { defaultValue: "Save custom template" })}
          </button>
        </section>
      ) : null}

      {section === "incoming" ? (
        <section className="corr-panel">
          <h3>{t("correspondence.registerIncoming", { defaultValue: "Register incoming correspondence" })}</h3>
          <div className="corr-form">
            <label>
              Subject
              <input value={draft.subject} onChange={(event) => setDraft({ ...draft, subject: event.target.value, direction: "incoming" })} />
            </label>
            <label>
              Sender
              <input
                value={draft.recipient_name}
                onChange={(event) => setDraft({ ...draft, recipient_name: event.target.value, direction: "incoming" })}
              />
            </label>
            <label>
              Received content
              <textarea value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value, direction: "incoming" })} />
            </label>
          </div>
          <button type="button" className="corr-btn corr-btn--primary" disabled={busy} onClick={() => saveDraft("incoming")}>
            {t("correspondence.saveIncoming", { defaultValue: "Save incoming record" })}
          </button>
        </section>
      ) : null}

      {showEditor ? (
        <section className="corr-panel">
          <div className="corr-form">
            <SearchableSelect
              label={t("correspondence.category", { defaultValue: "Document category" })}
              value={draft.category}
              onChange={(value) => setDraft({ ...draft, category: value })}
              options={(catalog?.categories || []).map((item) => ({ value: item.key, label: item.label }))}
            />
            <SearchableSelect
              label={t("correspondence.letterType", { defaultValue: "Letter type" })}
              value={draft.template_key}
              onChange={applyTemplate}
              options={templates
                .filter((item) => !draft.category || item.category === draft.category || item.category === "custom")
                .map((item) => ({ value: item.key, label: item.name }))}
            />
            <SearchableSelect
              label={t("correspondence.department", { defaultValue: "Department" })}
              value={draft.department}
              onChange={(value) => setDraft({ ...draft, department: value })}
              options={optionList(lookups?.departments)}
            />
            <label>
              {t("correspondence.recipient", { defaultValue: "Recipient" })}
              <input
                value={draft.recipient_name}
                onChange={(event) => setDraft({ ...draft, recipient_name: event.target.value })}
                list="corr-recipients"
              />
              <datalist id="corr-recipients">
                {recipientOptions.map((row) => (
                  <option key={row.value} value={row.name} />
                ))}
              </datalist>
            </label>
            <SearchableSelect
              label={t("correspondence.existingRecord", { defaultValue: "Existing authorized record" })}
              value={draft.recipient_record_id ? `${draft.recipient_kind}:${draft.recipient_record_id}` : ""}
              onChange={(value) => {
                const match = recipientOptions.find((row) => row.value === value);
                setDraft({
                  ...draft,
                  recipient_kind: match?.kind || "",
                  recipient_record_id: match?.id ? String(match.id) : "",
                  recipient_name: match?.name || draft.recipient_name,
                });
              }}
              options={[{ value: "", label: "—" }, ...recipientOptions]}
            />
            <SearchableSelect
              label={t("correspondence.city", { defaultValue: "City" })}
              value={draft.city_name}
              onChange={(value) => setDraft({ ...draft, city_name: value })}
              options={optionList(lookups?.cities)}
            />
            <SearchableSelect
              label={t("correspondence.language", { defaultValue: "Language" })}
              value={draft.language}
              onChange={(value) => setDraft({ ...draft, language: value })}
              options={[
                { value: "en", label: "English" },
                { value: "fr", label: "French" },
                { value: "ar", label: "Arabic" },
              ]}
            />
            <SearchableSelect
              label={t("correspondence.signatory", { defaultValue: "Authorized signatory" })}
              value={draft.signatory_name || "Housseinou Sakho"}
              onChange={() => {}}
              options={[{ value: "Housseinou Sakho", label: "Housseinou Sakho — Founder and CEO" }]}
            />
            <label>
              {t("correspondence.status", { defaultValue: "Document status" })}
              <input value={selected?.status || "draft"} readOnly />
            </label>
            <label>
              {t("correspondence.subject", { defaultValue: "Subject" })}
              <input value={draft.subject} onChange={(event) => setDraft({ ...draft, subject: event.target.value })} />
            </label>
            <label>
              {t("correspondence.reference", { defaultValue: "Reference number" })}
              <input className="notranslate" translate="no" value={selected?.reference || "Assigned on save"} readOnly />
            </label>
            <label>
              {t("correspondence.recipientAddress", { defaultValue: "Recipient address" })}
              <input
                value={draft.recipient_address}
                onChange={(event) => setDraft({ ...draft, recipient_address: event.target.value })}
              />
            </label>
            <label>
              {t("correspondence.date", { defaultValue: "Date" })}
              <input
                type="date"
                value={draft.issued_on}
                onChange={(event) => setDraft({ ...draft, issued_on: event.target.value })}
              />
            </label>
            <label>
              {t("correspondence.greeting", { defaultValue: "Greeting" })}
              <input value={draft.greeting} onChange={(event) => setDraft({ ...draft, greeting: event.target.value })} />
            </label>
            <label>
              {t("correspondence.closing", { defaultValue: "Closing statement" })}
              <input value={draft.closing} onChange={(event) => setDraft({ ...draft, closing: event.target.value })} />
            </label>
            <label>
              {t("correspondence.body", { defaultValue: "Letter content" })}
              <textarea value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} />
            </label>
            <label>
              {t("correspondence.attachments", { defaultValue: "Attachments" })}
              <input
                value={draft.attachments_note}
                onChange={(event) => setDraft({ ...draft, attachments_note: event.target.value })}
              />
            </label>
            <label className="corr-check">
              <input
                type="checkbox"
                checked={Boolean(draft.confidential)}
                onChange={(event) => setDraft({ ...draft, confidential: event.target.checked })}
              />
              {t("correspondence.confidential", { defaultValue: "Confidential document" })}
            </label>
          </div>
          {selected?.issuance_blocked ? (
            <p className="corr-hint">
              {t("correspondence.issuanceBlocked", {
                defaultValue:
                  "Official issuance of this document is blocked until the NIF and company registration number are stored in Company Information.",
              })}
            </p>
          ) : null}
          <div className="corr-actions">
            <button type="button" className="corr-btn corr-btn--primary" disabled={busy || selected?.locked} onClick={() => saveDraft()}>
              {t("correspondence.saveDraft", { defaultValue: "Save draft" })}
            </button>
            {selected?.id ? (
              <>
                <button type="button" className="corr-btn" onClick={() => runTransition("pending_approval")}>
                  {t("correspondence.submit", { defaultValue: "Submit for approval" })}
                </button>
                <button type="button" className="corr-btn" onClick={() => runTransition("approved")}>
                  {t("correspondence.approve", { defaultValue: "Approve" })}
                </button>
                <button type="button" className="corr-btn" onClick={() => runTransition("signed")}>
                  {t("correspondence.sign", { defaultValue: "Apply authorized signature and stamp" })}
                </button>
                <button
                  type="button"
                  className="corr-btn"
                  disabled={busy || Boolean(selected?.issuance_blocked)}
                  onClick={() => runTransition("issued")}
                >
                  {t("correspondence.issue", { defaultValue: "Issue" })}
                </button>
                <button type="button" className="corr-btn" onClick={() => runTransition("archived")}>
                  {t("correspondence.archive", { defaultValue: "Archive" })}
                </button>
                <button type="button" className="corr-btn" onClick={() => runTransition("cancelled")}>
                  {t("correspondence.cancel", { defaultValue: "Cancel" })}
                </button>
                <button
                  type="button"
                  className="corr-btn"
                  onClick={async () => {
                    const pdf = await downloadCorrespondencePdf(selected.id);
                    downloadBlob(pdf.data, `${selected.reference}.pdf`);
                  }}
                >
                  PDF
                </button>
                <button
                  type="button"
                  className="corr-btn"
                  onClick={async () => {
                    const word = await downloadCorrespondenceWord(selected.id);
                    downloadBlob(word.data, `${selected.reference}.doc`);
                  }}
                >
                  Word
                </button>
                <button type="button" className="corr-btn" onClick={() => window.print()}>
                  {t("correspondence.print", { defaultValue: "Print preview / print" })}
                </button>
                <button
                  type="button"
                  className="corr-btn"
                  onClick={async () => {
                    const shared = await shareCorrespondenceDocument(selected.id);
                    window.prompt("Secure share path", shared.data.share_path);
                  }}
                >
                  {t("correspondence.share", { defaultValue: "Secure share" })}
                </button>
              </>
            ) : null}
          </div>
          {selected?.versions?.length ? (
            <div className="corr-versions">
              <h3>{t("correspondence.versions", { defaultValue: "Version history" })}</h3>
              <ul>
                {selected.versions.map((row) => (
                  <li key={row.version_number}>
                    v{row.version_number} · {row.snapshot?.status} · {String(row.created_at || "").slice(0, 19)}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <LetterPreview identity={identity} document={{ ...draft, ...selected }} />
        </section>
      ) : null}

      {showTable ? (
        <section className="corr-panel">
          <div className="corr-filters corr-form">
            <label>
              Search
              <input value={filters.q} onChange={(event) => setFilters({ ...filters, q: event.target.value })} />
            </label>
            <label>
              Category
              <select
                value={filters.category}
                onChange={(event) => setFilters({ ...filters, category: event.target.value })}
              >
                <option value="">All</option>
                {(catalog?.categories || []).map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Department
              <select
                value={filters.department}
                onChange={(event) => setFilters({ ...filters, department: event.target.value })}
              >
                <option value="">All</option>
                {(lookups?.departments || []).map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Recipient
              <input
                value={filters.recipient}
                onChange={(event) => setFilters({ ...filters, recipient: event.target.value })}
              />
            </label>
            <label>
              City
              <select
                className="notranslate"
                translate="no"
                value={filters.city_name}
                onChange={(event) => setFilters({ ...filters, city_name: event.target.value })}
              >
                <option value="">All</option>
                {(lookups?.cities || []).map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Status
              <select
                value={filters.status}
                onChange={(event) => setFilters({ ...filters, status: event.target.value })}
              >
                <option value="">All</option>
                {STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Created from
              <input
                type="date"
                value={filters.created_from}
                onChange={(event) => setFilters({ ...filters, created_from: event.target.value })}
              />
            </label>
            <label>
              Created to
              <input
                type="date"
                value={filters.created_to}
                onChange={(event) => setFilters({ ...filters, created_to: event.target.value })}
              />
            </label>
            <label>
              Approved from
              <input
                type="date"
                value={filters.approved_from}
                onChange={(event) => setFilters({ ...filters, approved_from: event.target.value })}
              />
            </label>
            <label>
              Approved to
              <input
                type="date"
                value={filters.approved_to}
                onChange={(event) => setFilters({ ...filters, approved_to: event.target.value })}
              />
            </label>
            <label>
              Signatory
              <input
                value={filters.signatory_name}
                onChange={(event) => setFilters({ ...filters, signatory_name: event.target.value })}
              />
            </label>
          </div>
          <table className="corr-table">
            <thead>
              <tr>
                <th>Reference</th>
                <th>Subject</th>
                <th>Recipient</th>
                <th>Department</th>
                <th>City</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="notranslate" translate="no">
                    <a href={`/admin/correspondence/${row.id}`}>{row.reference}</a>
                  </td>
                  <td>{row.subject}</td>
                  <td>{row.recipient_name}</td>
                  <td>{row.department}</td>
                  <td className="notranslate" translate="no">
                    {row.city_name}
                  </td>
                  <td>{row.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </div>
  );
}

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { apiErrorMessage } from "../layouts/errors/apiErrorMessage";
import CorrDropdown from "./CorrDropdown";
import LetterPreview from "./LetterPreview";
import RichBodyEditor from "./RichBodyEditor";
import SearchableSelect from "./SearchableSelect";
import { findDuplicateWarnings, letterHtmlToText } from "./letterHtml";
import {
  createCorrespondenceDocument,
  createCustomTemplate,
  deleteCorrespondenceDocument,
  downloadBlob,
  downloadCorrespondencePdf,
  downloadCorrespondenceWord,
  downloadLetterheadPdf,
  downloadLetterheadWord,
  exportCorrespondenceDocuments,
  fetchCorrespondenceCatalog,
  fetchCorrespondenceDashboard,
  fetchCorrespondenceDocument,
  fetchCorrespondenceDocuments,
  fetchCorrespondenceIdentity,
  fetchCorrespondenceLookups,
  fetchSharedCorrespondence,
  fetchStampPreview,
  fetchSignaturePreview,
  fetchStampUsage,
  revokeCorrespondenceShare,
  sendCorrespondenceEmail,
  shareCorrespondenceDocument,
  transitionCorrespondenceDocument,
  translateCorrespondenceDocument,
  translateCorrespondenceFields,
  updateCorrespondenceDocument,
  updateCorrespondenceIdentity,
} from "./correspondenceApi";
import "./correspondence.css";
import { tr } from "../../i18nText";

const SECTION_ICONS = {
  dashboard: "layout",
  create: "file-plus",
  templates: "file-text",
  incoming: "log-in",
  outgoing: "log-out",
  pending: "clock",
  archives: "folder",
  letterhead: "scroll",
  identity: "key",
};

const SECTIONS = [
  ["/admin/correspondence", "dashboard", "Correspondence Dashboard"],
  ["/admin/correspondence/create", "create", "Create a Letter"],
  ["/admin/correspondence/templates", "templates", "Document Templates"],
  ["/admin/correspondence/incoming", "incoming", "Incoming Correspondence"],
  ["/admin/correspondence/outgoing", "outgoing", "Outgoing Correspondence"],
  ["/admin/correspondence/pending", "pending", "Pending Approvals"],
  ["/admin/correspondence/archives", "archives", "Document Archives"],
  ["/admin/correspondence/letterhead", "letterhead", "Company Letterhead & Stamp"],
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

const STATUS_LABELS = {
  draft: "Draft",
  pending_approval: "Pending approval",
  approved: "Approved",
  signed: "Signed",
  issued: "Issued",
  archived: "Archived",
  cancelled: "Cancelled",
};

const PAGE_SIZE = 25;

const NEXT_ACTIONS = {
  draft: ["pending_approval", "cancelled"],
  pending_approval: ["approved", "draft", "cancelled"],
  approved: ["issued", "cancelled"],
  signed: ["issued", "cancelled"],
  issued: ["archived"],
  archived: [],
  cancelled: [],
};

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
    language: "fr",
    direction: "outgoing",
    subject: "",
    recipient_name: "",
    recipient_address: "",
    recipient_kind: "",
    recipient_record_id: "",
    recipient_email: "",
    city_name: "Nouakchott",
    place_of_issuance: "Nouakchott",
    issued_on: new Date().toISOString().slice(0, 10),
    greeting: "",
    body: "",
    closing: "",
    attachments_note: "",
    page_orientation: "portrait",
    page_margins: "normal",
    page_numbering: true,
    confidential: false,
    signatory_name: "Housseinou Sakho",
  };
}

function optionList(values) {
  return (values || []).map((value) =>
    typeof value === "string" ? { value, label: value } : value
  );
}

function fmtDate(value) {
  if (!value) return "—";
  return String(value).slice(0, 10);
}

function Fieldset({ legend, disabled, children }) {
  return (
    <fieldset className="corr-fieldset" disabled={disabled}>
      <legend>{legend}</legend>
      <div className="corr-form">{children}</div>
    </fieldset>
  );
}

export default function CorrespondenceCenter({ pathname }) {
  const { t, i18n } = useTranslation();
  const section = currentSection(pathname);
  const detailId = section === "detail" ? pathname.split("/").pop() : null;
  const shareToken = section === "shared" ? pathname.split("/").pop() : null;

  const [language, setLanguage] = useState("fr");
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
  const [templateQuery, setTemplateQuery] = useState("");
  const [templatePreview, setTemplatePreview] = useState(null);
  const [catFilter, setCatFilter] = useState("");
  const [subFilter, setSubFilter] = useState("");
  const [tplView, setTplView] = useState(() => {
    try {
      return localStorage.getItem("corr-tpl-view") || "grid";
    } catch {
      return "grid";
    }
  });
  const [tplPage, setTplPage] = useState(1);
  const [favorites, setFavorites] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("corr-fav-templates") || "[]");
    } catch {
      return [];
    }
  });
  const [recentKeys, setRecentKeys] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("corr-recent-templates") || "[]");
    } catch {
      return [];
    }
  });
  const [favOnly, setFavOnly] = useState(false);
  const [order, setOrder] = useState("-created_at");
  const [page, setPage] = useState(1);
  const [stampUsage, setStampUsage] = useState(null);
  const [stampUrl, setStampUrl] = useState("");
  const [signatureUrl, setSignatureUrl] = useState("");
  const [zoom, setZoom] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [copied, setCopied] = useState("");
  const [fitMode, setFitMode] = useState("width");
  const editorRef = useRef(null);
  const previewWrapRef = useRef(null);
  const [decision, setDecision] = useState(null);
  const [translating, setTranslating] = useState(false);
  const [translatedNote, setTranslatedNote] = useState("");
  const [translateDialog, setTranslateDialog] = useState(null);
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

  // The module defaults to French — reflect that in the translation engine.
  useEffect(() => {
    i18n.changeLanguage(language);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    setPage(1);
    setDecision(null);
  }, [section]);

  const buildParams = useCallback(() => {
    const params = { ...filters, order };
    if (section === "incoming") params.direction = "incoming";
    if (section === "outgoing") params.direction = "outgoing";
    if (section === "pending") params.status = "pending_approval";
    if (section === "archives") params.status = params.status || "archived";
    return params;
  }, [filters, order, section]);

  useEffect(() => {
    if (["incoming", "outgoing", "pending", "archives"].includes(section)) {
      fetchCorrespondenceDocuments(buildParams())
        .then((response) => setRows(response.data || []))
        .catch((err) => setError(apiErrorMessage(err, { resource: "Correspondence" })));
    }
  }, [section, buildParams]);

  useEffect(() => {
    if (section === "letterhead") {
      fetchStampUsage()
        .then((response) => setStampUsage(response.data))
        .catch((err) => setError(apiErrorMessage(err, { resource: "Correspondence" })));
    }
  }, [section]);

  // Stamp and signature artwork are fetched once — previews need them on every page.
  useEffect(() => {
    fetchStampPreview()
      .then((response) => setStampUrl(URL.createObjectURL(response.data)))
      .catch(() => setStampUrl(""));
    fetchSignaturePreview()
      .then((response) => setSignatureUrl(URL.createObjectURL(response.data)))
      .catch(() => setSignatureUrl(""));
  }, []);

  useEffect(() => {
    if (!detailId) return;
    fetchCorrespondenceDocument(detailId)
      .then((response) => {
        // Record the document's actual language so the translation effect
        // knows the loaded content is already in that language.
        pendingSourceLangRef.current = response.data.language || "fr";
        setSelected(response.data);
        setDraft({ ...emptyDraft(), ...response.data });
      })
      .catch((err) => setError(apiErrorMessage(err, { resource: "Correspondence" })));
  }, [detailId]);

  useEffect(() => {
    if (!shareToken) return;
    fetchSharedCorrespondence(shareToken)
      .then((response) => {
        pendingSourceLangRef.current = response.data.language || "fr";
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
      subcategory: row.subcategory || "",
      name: row[`name_${language}`] || row.name_en,
      subject: row[`subject_${language}`] || row.subject_en,
      body: row[`body_${language}`] || row.body_en,
      ceo_required: row.ceo_required,
    }));
    return [...builtIn, ...customRows];
  }, [catalog, language]);

  // The document language is independent from the interface language: letter
  // content always comes from a catalog fetched in draft.language, so a French
  // letter can never receive English template text.
  const [docCatalog, setDocCatalog] = useState(null);
  const [docIdentity, setDocIdentity] = useState(null);
  useEffect(() => {
    let cancelled = false;
    const docLanguage = draft.language;
    Promise.all([fetchCorrespondenceCatalog(docLanguage), fetchCorrespondenceIdentity(docLanguage)])
      .then(([catalogResponse, identityResponse]) => {
        if (cancelled) return;
        // Wrapped with the fetched language so a later switch always
        // produces a new object — the translation effect keys off it.
        setDocCatalog({ language: docLanguage, data: catalogResponse.data });
        setDocIdentity(identityResponse.data);
      })
      .catch(() => {
        if (!cancelled) {
          setDocCatalog(null);
          setDocIdentity(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [draft.language]);

  const docTemplates = useMemo(() => {
    const docLang = draft.language;
    const builtIn = docCatalog?.data?.templates || [];
    const customRows = (docCatalog?.data?.custom_templates || []).map((row) => ({
      key: row.key,
      category: row.category,
      name: row[`name_${docLang}`] || row.name_en,
      subject: row[`subject_${docLang}`] || row.subject_en,
      body: row[`body_${docLang}`] || row.body_en,
      ceo_required: row.ceo_required,
    }));
    return [...builtIn, ...customRows];
  }, [docCatalog, draft.language]);

  // Translated category label lookup — the interface language is independent
  // of the document language, so labels come from the interface catalog.
  const categoryLabels = useMemo(() => {
    const map = {};
    (catalog?.categories || []).forEach((item) => {
      map[item.key] = item.label;
    });
    return map;
  }, [catalog]);

  const subcategoryLabels = useMemo(() => {
    const map = {};
    (catalog?.categories || []).forEach((cat) => {
      (cat.subcategories || []).forEach((sub) => {
        map[`${cat.key}/${sub.key}`] = sub.label;
      });
    });
    return map;
  }, [catalog]);

  const catOptions = useMemo(() => {
    const counts = {};
    templates.forEach((item) => {
      counts[item.category] = (counts[item.category] || 0) + 1;
    });
    return (catalog?.categories || [])
      .map((cat) => ({ ...cat, total: counts[cat.key] || 0 }))
      .filter((cat) => cat.total > 0 || cat.key === "custom");
  }, [catalog, templates]);

  const subOptions = useMemo(() => {
    if (!catFilter) return [];
    const defined = (catalog?.categories || []).find((cat) => cat.key === catFilter)?.subcategories || [];
    const seen = new Set(defined.map((sub) => sub.key));
    const extra = templates
      .filter((item) => item.category === catFilter && item.subcategory && !seen.has(item.subcategory))
      .map((item) => ({ key: item.subcategory, label: item.subcategory_label || item.subcategory }));
    return [...defined, ...extra];
  }, [catalog, catFilter, templates]);

  const filteredTemplates = useMemo(() => {
    const needle = templateQuery.trim().toLowerCase();
    return templates.filter((item) => {
      if (catFilter && item.category !== catFilter) return false;
      if (subFilter && (item.subcategory || "") !== subFilter) return false;
      if (favOnly && !favorites.includes(item.key)) return false;
      if (!needle) return true;
      return (
        (item.name || "").toLowerCase().includes(needle) ||
        (item.subject || "").toLowerCase().includes(needle) ||
        (item.subcategory_label || "").toLowerCase().includes(needle) ||
        item.key.includes(needle)
      );
    });
  }, [templates, templateQuery, catFilter, subFilter, favOnly, favorites]);

  const TPL_PAGE_SIZE = 24;
  const tplPages = Math.max(1, Math.ceil(filteredTemplates.length / TPL_PAGE_SIZE));
  const pageTemplates = filteredTemplates.slice((tplPage - 1) * TPL_PAGE_SIZE, tplPage * TPL_PAGE_SIZE);

  const recentTemplates = useMemo(
    () => recentKeys.map((key) => templates.find((item) => item.key === key)).filter(Boolean).slice(0, 6),
    [recentKeys, templates]
  );

  const toggleFavorite = useCallback((key) => {
    setFavorites((prev) => {
      const next = prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key];
      try {
        localStorage.setItem("corr-fav-templates", JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }, []);

  const trackRecentTemplate = useCallback((key) => {
    setRecentKeys((prev) => {
      const next = [key, ...prev.filter((item) => item !== key)].slice(0, 12);
      try {
        localStorage.setItem("corr-recent-templates", JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }, []);

  useEffect(() => {
    setTplPage(1);
  }, [catFilter, subFilter, templateQuery, favOnly]);

  useEffect(() => {
    if (tplPage > tplPages) setTplPage(1);
  }, [tplPage, tplPages]);

  const templateSubLabel = useCallback(
    (item) => item.subcategory_label || subcategoryLabels[`${item.category}/${item.subcategory}`] || "",
    [subcategoryLabels]
  );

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
        label: row.detail
          ? `${row.name} — ${row.detail} (${t(`correspondence.recipientKind.${row.kind}`, { defaultValue: row.kind })})`
          : `${row.name} (${t(`correspondence.recipientKind.${row.kind}`, { defaultValue: row.kind })})`,
        name: row.name,
        kind: row.kind,
        id: row.id,
        email: row.email || "",
        phone: row.phone || "",
        city: row.city || "",
      }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookups]);

  useEffect(() => {
    if (section !== "create" || !docTemplates.length) return;
    const templateKey = new URLSearchParams(window.location.search).get("template");
    if (templateKey) applyTemplate(templateKey);
    // Apply the requested template once the catalog is available.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, docTemplates.length]);

  // Text the template last auto-generated — used to regenerate those fields in
  // the new document language while preserving anything the admin typed.
  const appliedRef = useRef(null);
  // The language the letter content is currently written in — recorded before
  // each language switch so the translation service knows the real source.
  const pendingSourceLangRef = useRef(draft.language);
  const draftRef = useRef(draft);
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  const applyTemplate = (key) => {
    const template = docTemplates.find((item) => item.key === key) || templates.find((item) => item.key === key);
    setDraft((prev) => {
      const recipient = prev.recipient_name;
      const city = prev.city_name;
      const fill = (text) =>
        (text || "")
          .replace(/\{recipient_name\}/g, recipient || "—")
          .replace(/\{city\}/g, city || "Nouakchott");
      appliedRef.current = { subject: template?.subject, greeting: template?.greeting, body: template?.body, closing: template?.closing };
      return {
        ...prev,
        template_key: key,
        category: template?.category || prev.category,
        subject: fill(template?.subject) || prev.subject,
        greeting: fill(template?.greeting) || prev.greeting,
        body: fill(template?.body) || prev.body,
        closing: fill(template?.closing) || prev.closing,
      };
    });
  };

  // When the document language changes, the letter content is translated —
  // never silently replaced by a generic template. Fields still holding
  // auto-generated template text take the template's authored localized
  // version (the most accurate translation available); everything the
  // administrator typed or customized is machine-translated by the
  // correspondence translation service. The result lands in the editor for
  // review before saving — nothing is persisted automatically.
  useEffect(() => {
    if (!docCatalog) return;
    const prev = draftRef.current;
    // A catalog fetched for a different language (out-of-order response) must
    // never translate the current content.
    if (docCatalog.language !== prev.language) return;
    const template = docTemplates.find((item) => item.key === prev.template_key);
    const fill = (text) =>
      (text || "")
        .replace(/\{recipient_name\}/g, prev.recipient_name || "—")
        .replace(/\{city\}/g, prev.city_name || "Nouakchott");
    const applied = appliedRef.current;
    const next = { ...prev };
    const needsTranslation = {};
    ["subject", "greeting", "body", "closing"].forEach((field) => {
      const fresh = template ? fill(template[field] || "") : "";
      if (!applied) {
        // Document loaded from the server (or content never generated
        // in-session): every filled field is authored content → translate it.
        if ((next[field] || "").trim()) {
          needsTranslation[field] = next[field];
        } else if (fresh) {
          next[field] = fresh;
        }
      } else if (!next[field] || next[field] === fill(applied[field] || "")) {
        // Untouched template text → authored localized template.
        if (fresh) next[field] = fresh;
      } else if ((next[field] || "").trim()) {
        // Customized content → machine translation.
        needsTranslation[field] = next[field];
      }
    });
    // Fields templates never provide are always administrator-authored.
    ["attachments_note", "recipient_address", "department", "signatory_title"].forEach((field) => {
      if ((next[field] || "").trim()) needsTranslation[field] = next[field];
    });
    if (template) {
      appliedRef.current = {
        subject: template.subject,
        greeting: template.greeting,
        body: template.body,
        closing: template.closing,
      };
    }
    setDraft(next);
    const source = pendingSourceLangRef.current;
    const target = prev.language;
    pendingSourceLangRef.current = target;
    if (source === target || !Object.keys(needsTranslation).length) return;
    setTranslating(true);
    setTranslatedNote("");
    translateCorrespondenceFields({
      source_language: source,
      target_language: target,
      fields: needsTranslation,
      confidential: Boolean(prev.confidential),
      protect: [
        prev.recipient_name,
        prev.signatory_name,
        selected?.reference,
        prev.city_name,
        prev.place_of_issuance,
      ].filter(Boolean),
    })
      .then((response) => {
        const translated = response.data?.fields || {};
        if (Object.keys(translated).length) {
          setDraft((current) => ({ ...current, ...translated }));
          setTranslatedNote(
            t("correspondence.translatedNote", {
              defaultValue:
                "The letter content was automatically translated — review and correct it before saving.",
            })
          );
        }
      })
      .catch((err) => setError(apiErrorMessage(err, { resource: "Correspondence" })))
      .finally(() => setTranslating(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docCatalog]);

  const missingLetterFields = useMemo(() => {
    const doc = selected?.locked ? selected || {} : { ...(selected || {}), ...draft };
    const missing = [];
    if (!(doc.recipient_name || "").trim()) missing.push("recipient_name");
    if (!(doc.subject || "").trim()) missing.push("subject");
    if (!(doc.greeting || "").trim()) missing.push("greeting");
    if (!(doc.body || "").trim()) missing.push("body");
    if (!(doc.closing || "").trim()) missing.push("closing");
    ["subject", "greeting", "body", "closing", "attachments_note"].forEach((field) => {
      if (/\[[^\]\n]{2,}\]/.test(doc[field] || "")) missing.push(`${field}_placeholders`);
      if (field !== "attachments_note" && /[{}]/.test(doc[field] || "")) missing.push(`${field}_tokens`);
    });
    return missing;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, selected]);

  const duplicateWarnings = useMemo(() => {
    if (selected?.duplicate_warnings?.length) return selected.duplicate_warnings;
    return findDuplicateWarnings(selected?.locked ? selected || {} : { ...(selected || {}), ...draft });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, selected]);

  const [emailForm, setEmailForm] = useState(null);
  const openEmailDialog = () => {
    setEmailForm({
      recipient_email: selected?.recipient_email || "",
      subject: `${selected?.reference || ""} — ${selected?.subject || ""}`,
      message: "",
    });
  };
  const submitEmail = async () => {
    setBusy(true);
    try {
      const response = await sendCorrespondenceEmail(selected.id, emailForm);
      setSelected(response.data);
      setEmailForm(null);
    } catch (err) {
      setError(apiErrorMessage(err, { resource: "Correspondence" }));
    } finally {
      setBusy(false);
    }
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

  const runTransition = async (status, reason = "") => {
    if (!selected?.id) return;
    if (["approved", "signed", "issued"].includes(status)) {
      const ok = window.confirm(
        t("correspondence.confirmTransition", {
          defaultValue:
            status === "approved"
              ? `Confirm approval for ${selected.reference}? The official company stamp is applied automatically.`
              : status === "issued"
                ? `Confirm issuance for ${selected.reference}? Your authorized signature is applied automatically.`
                : `Confirm ${status.replace("_", " ")} for ${selected.reference}?`,
        })
      );
      if (!ok) return;
    }
    setBusy(true);
    try {
      const response = await transitionCorrespondenceDocument(selected.id, status, reason);
      setSelected(response.data);
      setDraft({ ...emptyDraft(), ...response.data });
      setDecision(null);
    } catch (err) {
      // The backend reports machine-stable missing-field keys — render each one
      // in the selected interface language instead of a raw English payload.
      const missing = err?.response?.data?.missing_fields;
      if (Array.isArray(missing) && missing.length) {
        const items = missing
          .map((key) => t(`correspondence.missing.${key}`, { defaultValue: String(key).replace(/_/g, " ") }))
          .join(" · ");
        const lead = t(
          status === "issued" ? "correspondence.issueBlocked" : "correspondence.approvalBlocked",
          { defaultValue: status === "issued" ? "Issuance is blocked. Missing:" : "Approval is blocked. Missing:" }
        );
        setError(`${lead} ${items}.`);
      } else {
        setError(apiErrorMessage(err, { resource: "Correspondence" }));
      }
    } finally {
      setBusy(false);
    }
  };

  const deleteDocument = async () => {
    if (!selected?.id) return;
    const target = selected;
    const ok = window.confirm(
      t("correspondence.confirmDelete", {
        defaultValue: "Permanently delete {{ref}}? This cannot be undone.",
        ref: target.reference,
      })
    );
    if (!ok) return;
    setBusy(true);
    try {
      await deleteCorrespondenceDocument(target.id);
      setRows((prev) => prev.filter((row) => row.id !== target.id));
      const back =
        target.status === "pending_approval"
          ? "/admin/correspondence/pending"
          : target.direction === "incoming"
            ? "/admin/correspondence/incoming"
            : "/admin/correspondence/outgoing";
      window.location.href = back;
    } catch (err) {
      setError(apiErrorMessage(err, { resource: "Correspondence" }));
      setBusy(false);
    }
  };

  const submitTranslation = async () => {
    if (!selected?.id || !translateDialog?.target) return;
    setBusy(true);
    setTranslating(true);
    try {
      const response = await translateCorrespondenceDocument(selected.id, translateDialog.target);
      // The translated version is a new draft — open it for review before
      // it goes through the standard approval workflow.
      window.location.href = `/admin/correspondence/${response.data.id}`;
    } catch (err) {
      setError(apiErrorMessage(err, { resource: "Correspondence" }));
      setBusy(false);
      setTranslating(false);
    }
  };

  const flashCopied = (key) => {
    setCopied(key);
    setTimeout(() => setCopied(""), 2200);
  };

  const letterText = (mode) => {
    const doc = previewDoc;
    const bodyText = letterHtmlToText(doc.body || "");
    if (mode === "body") return bodyText;
    if (mode === "subject") return `${doc.subject || ""}\n\n${bodyText}`.trim();
    const lines = [
      `${doc.reference || ""}`,
      `${doc.recipient_name || ""}`,
      `${doc.subject || ""}`,
      `${doc.greeting || ""}`,
      bodyText,
      `${doc.closing || ""}`,
      `${doc.signatory_name || ""}`,
    ];
    return lines.filter((line) => line.trim()).join("\n\n");
  };

  const copyLetter = async (mode) => {
    try {
      await navigator.clipboard.writeText(letterText(mode));
      flashCopied("copied");
    } catch {
      setError(t("correspondence.copyFailed", { defaultValue: "Copy failed — your browser blocked the clipboard." }));
    }
  };

  const shareLink = async () => {
    if (!selected?.id) return "";
    const shared = await shareCorrespondenceDocument(selected.id, 30);
    return `${window.location.origin}/shared/document/${shared.data.share_path.split("/").pop()}`;
  };

  const sharePdf = async () => {
    if (!selected?.id) return;
    const pdf = await downloadCorrespondencePdf(selected.id);
    const file = new File([pdf.data], `${selected.reference}.pdf`, { type: "application/pdf" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: selected.reference });
        return;
      } catch {
        // user dismissed — fall through to download
      }
    }
    downloadBlob(pdf.data, `${selected.reference}.pdf`);
  };

  const shareWhatsApp = async () => {
    const link = await shareLink();
    const text = `${selected?.reference || ""} — ${selected?.subject || ""} · ${link}`.trim();
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  };

  const copyShareLink = async () => {
    try {
      const link = await shareLink();
      await navigator.clipboard.writeText(link);
      flashCopied("link");
    } catch {
      setError(apiErrorMessage({ response: { status: 500 } }, { resource: "Correspondence" }));
    }
  };

  const applyFit = (mode) => {
    setFitMode(mode);
    const wrap = previewWrapRef.current;
    const paperW = 794; // 210mm at 96dpi
    const paperH = 1123;
    if (mode === "actual" || !wrap) {
      setZoom(1);
      return;
    }
    const w = wrap.clientWidth / paperW;
    const h = wrap.clientHeight / paperH;
    setZoom(mode === "width" ? Math.min(2, Math.max(0.4, w)) : Math.min(2, Math.max(0.4, Math.min(w, h))));
  };

  const openPendingDocument = (row) => {
    fetchCorrespondenceDocument(row.id)
      .then((response) => {
        setSelected(response.data);
        setDraft({ ...emptyDraft(), ...response.data });
      })
      .catch((err) => setError(apiErrorMessage(err, { resource: "Correspondence" })));
  };

  const toggleSort = (field) => {
    setPage(1);
    setOrder((prev) => (prev === field ? `-${field}` : prev === `-${field}` ? "" : field));
  };

  const sortIndicator = (field) =>
    order === field ? " ▲" : order === `-${field}` ? " ▼" : "";

  const exportRegister = async () => {
    try {
      const response = await exportCorrespondenceDocuments(buildParams());
      downloadBlob(response.data, `correspondence-${section}.csv`);
    } catch (err) {
      setError(apiErrorMessage(err, { resource: "Correspondence" }));
    }
  };

  const showEditor = section === "create" || section === "detail" || section === "shared";
  const locked = Boolean(selected?.locked);
  const previewDoc = locked
    ? selected
    : {
        ...emptyDraft(),
        ...(selected || {}),
        ...draft,
        reference: selected?.reference || draft.reference || "",
        status: selected?.status || "draft",
        signature_applied: selected?.signature_applied,
        stamp_applied: selected?.stamp_applied,
      };
  const nextActions = NEXT_ACTIONS[selected?.status || "draft"] || [];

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

  const pagedRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));

  const filterBar = (
    <div className="corr-filters corr-form">
      <label>
        {t("correspondence.search", { defaultValue: "Search" })}
        <input
          value={filters.q}
          placeholder={t("correspondence.searchPlaceholder", {
            defaultValue: "Reference, subject or recipient",
          })}
          onChange={(event) => {
            setPage(1);
            setFilters({ ...filters, q: event.target.value });
          }}
        />
      </label>
      <label>
        {t("correspondence.category", { defaultValue: "Category" })}
        <select
          value={filters.category}
          onChange={(event) => {
            setPage(1);
            setFilters({ ...filters, category: event.target.value });
          }}
        >
          <option value="">{t("correspondence.all", { defaultValue: "All" })}</option>
          {(catalog?.categories || []).map((item) => (
            <option key={item.key} value={item.key}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("correspondence.department", { defaultValue: "Department" })}
        <select
          value={filters.department}
          onChange={(event) => {
            setPage(1);
            setFilters({ ...filters, department: event.target.value });
          }}
        >
          <option value="">{t("correspondence.all", { defaultValue: "All" })}</option>
          {(lookups?.departments || []).map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("correspondence.recipient", { defaultValue: "Recipient" })}
        <input
          value={filters.recipient}
          onChange={(event) => {
            setPage(1);
            setFilters({ ...filters, recipient: event.target.value });
          }}
        />
      </label>
      <label>
        {t("correspondence.city", { defaultValue: "City" })}
        <select
          className="notranslate"
          translate="no"
          value={filters.city_name}
          onChange={(event) => {
            setPage(1);
            setFilters({ ...filters, city_name: event.target.value });
          }}
        >
          <option value="">{t("correspondence.all", { defaultValue: "All" })}</option>
          {(lookups?.cities || []).map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("correspondence.status", { defaultValue: "Status" })}
        <select
          value={filters.status}
          onChange={(event) => {
            setPage(1);
            setFilters({ ...filters, status: event.target.value });
          }}
        >
          <option value="">{t("correspondence.all", { defaultValue: "All" })}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {t(`correspondence.statusName.${status}`, { defaultValue: STATUS_LABELS[status] })}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("correspondence.createdFrom", { defaultValue: "Created from" })}
        <input
          type="date"
          value={filters.created_from}
          onChange={(event) => {
            setPage(1);
            setFilters({ ...filters, created_from: event.target.value });
          }}
        />
      </label>
      <label>
        {t("correspondence.createdTo", { defaultValue: "Created to" })}
        <input
          type="date"
          value={filters.created_to}
          onChange={(event) => {
            setPage(1);
            setFilters({ ...filters, created_to: event.target.value });
          }}
        />
      </label>
    </div>
  );

  const registerTable = (rowsForTable, { actions = false } = {}) => (
    <div className="corr-table-wrap">
      <table className="corr-table">
        <thead>
          <tr>
            <th onClick={() => toggleSort("reference")} className="corr-sortable">
              {t("correspondence.reference", { defaultValue: "Reference" })}
              {sortIndicator("reference")}
            </th>
            <th onClick={() => toggleSort("subject")} className="corr-sortable">
              {t("correspondence.subject", { defaultValue: "Subject" })}
              {sortIndicator("subject")}
            </th>
            <th onClick={() => toggleSort("recipient_name")} className="corr-sortable">
              {section === "incoming"
                ? t("correspondence.sender", { defaultValue: "Sender" })
                : t("correspondence.recipient", { defaultValue: "Recipient" })}
              {sortIndicator("recipient_name")}
            </th>
            <th onClick={() => toggleSort("department")} className="corr-sortable">
              {t("correspondence.department", { defaultValue: "Department" })}
              {sortIndicator("department")}
            </th>
            <th onClick={() => toggleSort("created_at")} className="corr-sortable">
              {t("correspondence.date", { defaultValue: "Date" })}
              {sortIndicator("created_at")}
            </th>
            <th>{t("correspondence.letterType", { defaultValue: "Type" })}</th>
            <th onClick={() => toggleSort("status")} className="corr-sortable">
              {t("correspondence.status", { defaultValue: "Status" })}
              {sortIndicator("status")}
            </th>
            <th>{t("correspondence.responsible", { defaultValue: "Responsible" })}</th>
            {actions ? <th>{t("correspondence.actions", { defaultValue: "Actions" })}</th> : null}
          </tr>
        </thead>
        <tbody>
          {rowsForTable.map((row) => (
            <tr key={row.id} className={selected?.id === row.id ? "is-selected" : ""}>
              <td className="notranslate" translate="no">
                <a href={`/admin/correspondence/${row.id}`}>{row.reference}</a>
              </td>
              <td>{row.subject}</td>
              <td>{row.recipient_name || "—"}</td>
              <td>{row.department || "—"}</td>
              <td className="notranslate" translate="no">
                {fmtDate(row.created_at)}
              </td>
              <td>
                {templates.find((item) => item.key === row.template_key)?.name ||
                  categoryLabels[row.category] ||
                  row.category}
              </td>
              <td>
                <span className={`corr-status corr-status--${row.status}`}>
                  {t(`correspondence.statusName.${row.status}`, {
                    defaultValue: STATUS_LABELS[row.status] || row.status,
                  })}
                </span>
              </td>
              <td>{row.created_by_name || "—"}</td>
              {actions ? (
                <td>
                  <button
                    type="button"
                    className="corr-btn corr-btn--small"
                    onClick={() => openPendingDocument(row)}
                  >
                    {t("correspondence.review", { defaultValue: "Review" })}
                  </button>
                </td>
              ) : null}
            </tr>
          ))}
          {!rowsForTable.length ? (
            <tr>
              <td colSpan={actions ? 9 : 8} className="corr-empty">
                {t("correspondence.emptyRegister", {
                  defaultValue: "No correspondence matches the current filters.",
                })}
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
      {totalPages > 1 ? (
        <div className="corr-pagination">
          <button
            type="button"
            className="corr-btn corr-btn--small"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            {t("correspondence.previous", { defaultValue: "Previous" })}
          </button>
          <span>
            {page} / {totalPages}
          </span>
          <button
            type="button"
            className="corr-btn corr-btn--small"
            disabled={page >= totalPages}
            onClick={() => setPage(page + 1)}
          >
            {t("correspondence.next", { defaultValue: "Next" })}
          </button>
        </div>
      ) : null}
    </div>
  );

  return (
    <div className="corr-root notranslate" translate="no" dir={language === "ar" ? "rtl" : "ltr"}>
      <header className="corr-header">
        <div>
          <p className="corr-hint">
            {t("correspondence.lead", {
              defaultValue: "Official letters, approvals, archives and authenticity verification.",
            })}
          </p>
        </div>
        <div className="corr-header__tools">
          <a className="corr-btn corr-btn--primary" href="/admin/correspondence/create">
            {t("correspondence.nav.create", { defaultValue: "Create a Letter" })}
          </a>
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
              <option value="fr">Français</option>
              <option value="ar">العربية</option>
              <option value="en">English</option>
            </select>
          </label>
        </div>
      </header>

      <nav className="corr-subnav" aria-label={t("correspondence.menu.sections", { defaultValue: "Administrative Correspondence" })}>
        <CorrDropdown
          id="corr-nav"
          tone="sections"
          icon="layers"
          label={t("correspondence.menu.sections", { defaultValue: "Administrative Correspondence" })}
          items={SECTIONS.map(([path, id, label]) => ({
            key: id,
            href: path,
            icon: SECTION_ICONS[id],
            active: section === id,
            label: t(`correspondence.nav.${id}`, { defaultValue: label }),
          }))}
        />
      </nav>

      {error ? <p className="corr-error">{error}</p> : null}

      {section === "identity" ? (
        <section className="corr-panel">
          <h3>{t("correspondence.nav.identity", { defaultValue: "Company Information" })}</h3>
          <div className="corr-profile">
            <div className="corr-profile__card corr-profile__card--flag">
              <span>{t("correspondence.profile.legalName", { defaultValue: "Legal name" })}</span>
              <strong className="notranslate" translate="no">
                {identity?.legal_name || "YALA TECHNOLOGIES – MAURITANIA SUARL"}
              </strong>
              <span className="notranslate" translate="no">
                {identity?.arabic_name || "يالا تكنولوجيز – موريتانيا"}
              </span>
            </div>
            <div className="corr-profile__card">
              <span>{t("correspondence.profile.direction", { defaultValue: "Directorate" })}</span>
              <strong className="notranslate" translate="no">
                DIRECTION GÉNÉRALE
              </strong>
              <span className="notranslate" translate="no">
                الإدارة العامة
              </span>
            </div>
            <div className="corr-profile__card">
              <span>{t("correspondence.profile.address", { defaultValue: "Address" })}</span>
              <strong className="notranslate" translate="no">
                Lots 301 — EXT P5 — Sebkha — Nouakchott
              </strong>
            </div>
            <div className="corr-profile__card">
              <span>{t("correspondence.profile.contact", { defaultValue: "Contact" })}</span>
              <strong className="notranslate" translate="no">
                +222 22 11 43 73
              </strong>
              <span className="notranslate" translate="no">
                support@yalataxi.live
              </span>
              <span className="notranslate" translate="no">
                www.yalataxi.live
              </span>
            </div>
          </div>
          {identity?.letterhead_identifiers ? <p className="corr-hint">{identity.letterhead_identifiers}</p> : null}
          {identity?.can_configure ? (
            <details className="corr-details">
              <summary>{t("correspondence.ceoConfig", { defaultValue: "CEO — company registration identifiers" })}</summary>
              <p className="corr-hint">
                {t("correspondence.identityLead", {
                  defaultValue:
                    "NIF and company registration stay configurable and hidden until the official documents are available. The Founder & CEO can store them here without a new deployment; once saved, they appear on issued official letters. Issuance is not blocked while they are absent. Numbers are never invented.",
                })}
              </p>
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
                <button type="submit" className="corr-btn corr-btn--primary" disabled={busy}>
                  {t("correspondence.saveIdentity", { defaultValue: "Save company identifiers" })}
                </button>
              </form>
            </details>
          ) : (
            <p className="corr-hint">
              {t("correspondence.identityReadOnly", {
                defaultValue: "Only the Founder & CEO can update company registration identifiers.",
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
            <div className="corr-card corr-card--accent">
              <span>{t("correspondence.totalDocuments", { defaultValue: "Total documents" })}</span>
              <strong>{dashboard.incoming + dashboard.outgoing || 0}</strong>
            </div>
            <a className="corr-card" href="/admin/correspondence/incoming">
              <span>{t("correspondence.nav.incoming", { defaultValue: "Incoming Correspondence" })}</span>
              <strong>{dashboard.incoming ?? 0}</strong>
            </a>
            <a className="corr-card" href="/admin/correspondence/outgoing">
              <span>{t("correspondence.nav.outgoing", { defaultValue: "Outgoing Correspondence" })}</span>
              <strong>{dashboard.outgoing ?? 0}</strong>
            </a>
            {STATUSES.map((status) => (
              <div key={status} className="corr-card">
                <span>
                  {t(`correspondence.statusName.${status}`, { defaultValue: STATUS_LABELS[status] })}
                </span>
                <strong>{dashboard.counts?.[status] ?? 0}</strong>
              </div>
            ))}
          </div>
          <div className="corr-dashboard">
            <div className="corr-dashboard__col">
              <h4>{t("correspondence.pendingActions", { defaultValue: "Pending actions" })}</h4>
              {(dashboard.pending_actions || []).length ? (
                <ul className="corr-list">
                  {dashboard.pending_actions.map((row) => (
                    <li key={row.id}>
                      <a href={`/admin/correspondence/${row.id}`} className="notranslate" translate="no">
                        {row.reference}
                      </a>
                      <span>{row.subject}</span>
                      <a className="corr-btn corr-btn--small" href="/admin/correspondence/pending">
                        {t("correspondence.review", { defaultValue: "Review" })}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="corr-hint">
                  {t("correspondence.noPending", { defaultValue: "No documents awaiting approval." })}
                </p>
              )}
            </div>
            <div className="corr-dashboard__col">
              <h4>{t("correspondence.recent", { defaultValue: "Recent correspondence" })}</h4>
              <ul className="corr-list">
                {(dashboard.recent || []).map((row) => (
                  <li key={row.id}>
                    <a href={`/admin/correspondence/${row.id}`} className="notranslate" translate="no">
                      {row.reference}
                    </a>
                    <span>{row.subject}</span>
                    <span className={`corr-status corr-status--${row.status}`}>
                      {t(`correspondence.statusName.${row.status}`, {
                        defaultValue: STATUS_LABELS[row.status] || row.status,
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      ) : null}

      {section === "templates" ? (
        <section className="corr-panel corr-catalog">
          <div className="corr-catalog__bar">
            <input
              className="corr-toolbar__search"
              placeholder={t("correspondence.searchTemplates", {
                defaultValue: "Search the template library…",
              })}
              value={templateQuery}
              onChange={(event) => setTemplateQuery(event.target.value)}
            />
            <select
              className="corr-catalog__select"
              value={catFilter}
              onChange={(event) => {
                setCatFilter(event.target.value);
                setSubFilter("");
              }}
              aria-label={t("correspondence.category", { defaultValue: "Category" })}
            >
              <option value="">
                {t("correspondence.allCategories", { defaultValue: "All Categories" })} ({templates.length})
              </option>
              {catOptions.map((cat) => (
                <option key={cat.key} value={cat.key}>
                  {cat.label} ({cat.total})
                </option>
              ))}
            </select>
            <select
              className="corr-catalog__select"
              value={subFilter}
              onChange={(event) => setSubFilter(event.target.value)}
              disabled={!catFilter}
              aria-label={t("correspondence.subcategory", { defaultValue: "Subcategory" })}
            >
              <option value="">
                {t("correspondence.allSubcategories", { defaultValue: "All subcategories" })}
              </option>
              {subOptions.map((sub) => (
                <option key={sub.key} value={sub.key}>
                  {sub.label}
                </option>
              ))}
            </select>
            <div className="corr-viewtoggle" role="group">
              <button
                type="button"
                className={`corr-viewtoggle__btn${tplView === "grid" ? " is-active" : ""}`}
                title={t("correspondence.gridView", { defaultValue: "Grid view" })}
                aria-label={t("correspondence.gridView", { defaultValue: "Grid view" })}
                onClick={() => {
                  setTplView("grid");
                  try {
                    localStorage.setItem("corr-tpl-view", "grid");
                  } catch {}
                }}
              >
                <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                  <rect x="1" y="1" width="6" height="6" rx="1" />
                  <rect x="9" y="1" width="6" height="6" rx="1" />
                  <rect x="1" y="9" width="6" height="6" rx="1" />
                  <rect x="9" y="9" width="6" height="6" rx="1" />
                </svg>
              </button>
              <button
                type="button"
                className={`corr-viewtoggle__btn${tplView === "list" ? " is-active" : ""}`}
                title={t("correspondence.listView", { defaultValue: "List view" })}
                aria-label={t("correspondence.listView", { defaultValue: "List view" })}
                onClick={() => {
                  setTplView("list");
                  try {
                    localStorage.setItem("corr-tpl-view", "list");
                  } catch {}
                }}
              >
                <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                  <rect x="1" y="2" width="14" height="2.4" rx="1" />
                  <rect x="1" y="6.8" width="14" height="2.4" rx="1" />
                  <rect x="1" y="11.6" width="14" height="2.4" rx="1" />
                </svg>
              </button>
            </div>
            <button
              type="button"
              className={`corr-chipbtn${favOnly ? " is-active" : ""}`}
              onClick={() => setFavOnly((value) => !value)}
            >
              ★ {t("correspondence.favorites", { defaultValue: "Favorites" })} ({favorites.length})
            </button>
          </div>

          <div className="corr-catalog__meta">
            <span className="corr-hint">
              {t("correspondence.templatesCount", {
                count: filteredTemplates.length,
                defaultValue: "{{count}} templates",
              })}
            </span>
            {recentTemplates.length ? (
              <div className="corr-chiprow">
                <span>{t("correspondence.recentlyUsed", { defaultValue: "Recently used" })}:</span>
                {recentTemplates.map((item) => (
                  <a
                    key={item.key}
                    className="corr-chip"
                    href={`/admin/correspondence/create?template=${item.key}`}
                    onClick={() => trackRecentTemplate(item.key)}
                  >
                    {item.name}
                  </a>
                ))}
              </div>
            ) : null}
          </div>

          {templatePreview ? (
            <div className="corr-tplpreview">
              <h5>
                {templatePreview.name}
                <button
                  type="button"
                  className="corr-iconbtn"
                  title={t("correspondence.close", { defaultValue: "Close" })}
                  aria-label={t("correspondence.close", { defaultValue: "Close" })}
                  onClick={() => setTemplatePreview(null)}
                >
                  ×
                </button>
              </h5>
              <p className="corr-tplpreview__cat">
                {categoryLabels[templatePreview.category] || templatePreview.category}
                {templateSubLabel(templatePreview) ? ` — ${templateSubLabel(templatePreview)}` : ""}
              </p>
              <p>
                <strong>{templatePreview.subject}</strong>
              </p>
              {templatePreview.greeting ? <p>{templatePreview.greeting}</p> : null}
              <p>{templatePreview.body}</p>
              {templatePreview.closing ? <p>{templatePreview.closing}</p> : null}
              {templatePreview.ceo_required ? (
                <p className="corr-hint">
                  {t("correspondence.ceoRequired", {
                    defaultValue: "CEO signature authorization is required for this template.",
                  })}
                </p>
              ) : null}
            </div>
          ) : null}

          {pageTemplates.length ? (
            tplView === "grid" ? (
              <div className="corr-grid">
                {pageTemplates.map((item) => (
                  <div key={item.key} className="corr-card corr-card--tpl">
                    <div className="corr-card__head">
                      <span className="corr-card__cat">
                        {categoryLabels[item.category] || item.category}
                        {templateSubLabel(item) ? ` — ${templateSubLabel(item)}` : ""}
                      </span>
                      <button
                        type="button"
                        className={`corr-star${favorites.includes(item.key) ? " is-on" : ""}`}
                        title={t("correspondence.favorite", { defaultValue: "Favorite" })}
                        aria-label={t("correspondence.favorite", { defaultValue: "Favorite" })}
                        onClick={() => toggleFavorite(item.key)}
                      >
                        {favorites.includes(item.key) ? "★" : "☆"}
                      </button>
                    </div>
                    <strong>{item.name}</strong>
                    <small>{item.subject}</small>
                    <div className="corr-card__actions">
                      <button
                        type="button"
                        className="corr-btn corr-btn--small"
                        onClick={() =>
                          setTemplatePreview(templatePreview?.key === item.key ? null : item)
                        }
                      >
                        {t("correspondence.preview", { defaultValue: "Preview" })}
                      </button>
                      <a
                        className="corr-btn corr-btn--small corr-btn--primary"
                        href={`/admin/correspondence/create?template=${item.key}`}
                        onClick={() => trackRecentTemplate(item.key)}
                      >
                        {t("correspondence.createDocument", { defaultValue: "Create Document" })}
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="corr-tbllist">
                <div className="corr-tbllist__head">
                  <span>{t("correspondence.template", { defaultValue: "Template" })}</span>
                  <span>{t("correspondence.category", { defaultValue: "Category" })}</span>
                  <span>{t("correspondence.subcategory", { defaultValue: "Subcategory" })}</span>
                  <span>{t("correspondence.subject", { defaultValue: "Subject" })}</span>
                  <span>{t("correspondence.actions", { defaultValue: "Actions" })}</span>
                </div>
                {pageTemplates.map((item) => (
                  <div key={item.key} className="corr-tbllist__row">
                    <span className="corr-tbllist__name">
                      <button
                        type="button"
                        className={`corr-star${favorites.includes(item.key) ? " is-on" : ""}`}
                        title={t("correspondence.favorite", { defaultValue: "Favorite" })}
                        aria-label={t("correspondence.favorite", { defaultValue: "Favorite" })}
                        onClick={() => toggleFavorite(item.key)}
                      >
                        {favorites.includes(item.key) ? "★" : "☆"}
                      </button>
                      {item.name}
                    </span>
                    <span>{categoryLabels[item.category] || item.category}</span>
                    <span>{templateSubLabel(item) || "—"}</span>
                    <span className="corr-tbllist__subj">{item.subject}</span>
                    <span className="corr-tbllist__actions">
                      <button
                        type="button"
                        className="corr-btn corr-btn--small"
                        onClick={() =>
                          setTemplatePreview(templatePreview?.key === item.key ? null : item)
                        }
                      >
                        {t("correspondence.preview", { defaultValue: "Preview" })}
                      </button>
                      <a
                        className="corr-btn corr-btn--small corr-btn--primary"
                        href={`/admin/correspondence/create?template=${item.key}`}
                        onClick={() => trackRecentTemplate(item.key)}
                      >
                        {t("correspondence.createDocument", { defaultValue: "Create" })}
                      </a>
                    </span>
                  </div>
                ))}
              </div>
            )
          ) : (
            <p className="corr-hint">
              {t("correspondence.noTemplatesMatch", {
                defaultValue: "No templates match the current filters.",
              })}
            </p>
          )}

          {tplPages > 1 ? (
            <div className="corr-pagination">
              <button
                type="button"
                className="corr-btn corr-btn--small"
                disabled={tplPage <= 1}
                onClick={() => setTplPage((value) => Math.max(1, value - 1))}
              >
                ← {t("correspondence.previous", { defaultValue: "Previous" })}
              </button>
              <span>
                {t("correspondence.pageOf", {
                  page: tplPage,
                  pages: tplPages,
                  defaultValue: "Page {{page}} of {{pages}}",
                })}
              </span>
              <button
                type="button"
                className="corr-btn corr-btn--small"
                disabled={tplPage >= tplPages}
                onClick={() => setTplPage((value) => Math.min(tplPages, value + 1))}
              >
                {t("correspondence.next", { defaultValue: "Next" })} →
              </button>
            </div>
          ) : null}
          <h4>{t("correspondence.customTemplate", { defaultValue: "Custom template" })}</h4>
          <div className="corr-form">
            <label>
              Key
              <input value={custom.key} onChange={(event) => setCustom({ ...custom, key: event.target.value })} />
            </label>
            <label>
              {t("correspondence.nameEn", { defaultValue: "English name" })}
              <input value={custom.name_en} onChange={(event) => setCustom({ ...custom, name_en: event.target.value })} />
            </label>
            <label>
              {t("correspondence.nameFr", { defaultValue: "French name" })}
              <input value={custom.name_fr} onChange={(event) => setCustom({ ...custom, name_fr: event.target.value })} />
            </label>
            <label>
              {t("correspondence.nameAr", { defaultValue: "Arabic name" })}
              <input value={custom.name_ar} onChange={(event) => setCustom({ ...custom, name_ar: event.target.value })} />
            </label>
            <label>
              {t("correspondence.bodyEn", { defaultValue: "English body" })}
              <textarea value={custom.body_en} onChange={(event) => setCustom({ ...custom, body_en: event.target.value })} />
            </label>
            <label>
              {t("correspondence.bodyFr", { defaultValue: "French body" })}
              <textarea value={custom.body_fr} onChange={(event) => setCustom({ ...custom, body_fr: event.target.value })} />
            </label>
            <label>
              {t("correspondence.bodyAr", { defaultValue: "Arabic body" })}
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
              {t("correspondence.subject", { defaultValue: "Subject" })}
              <input value={draft.subject} onChange={(event) => setDraft({ ...draft, subject: event.target.value, direction: "incoming" })} />
            </label>
            <label>
              {t("correspondence.sender", { defaultValue: "Sender" })}
              <input
                value={draft.recipient_name}
                onChange={(event) => setDraft({ ...draft, recipient_name: event.target.value, direction: "incoming" })}
              />
            </label>
            <label>
              {t("correspondence.receivedContent", { defaultValue: "Received content" })}
              <textarea value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value, direction: "incoming" })} />
            </label>
          </div>
          <button type="button" className="corr-btn corr-btn--primary" disabled={busy} onClick={() => saveDraft("incoming")}>
            {t("correspondence.saveIncoming", { defaultValue: "Save incoming record" })}
          </button>
        </section>
      ) : null}

      {showEditor ? (
        <section className="corr-panel corr-create">
          <div className="corr-create__form">
            <Fieldset disabled={locked} legend={t("correspondence.section.category", { defaultValue: "Document category and template" })}>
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
                label={t("correspondence.language", { defaultValue: "Language" })}
                value={draft.language}
                onChange={(value) => {
                  pendingSourceLangRef.current = draft.language;
                  setTranslatedNote("");
                  setDraft({ ...draft, language: value });
                }}
                options={[
                  { value: "fr", label: "Français" },
                  { value: "ar", label: "العربية" },
                  { value: "en", label: "English" },
                ]}
              />
              <button
                type="button"
                className="corr-btn"
                disabled={locked || busy}
                onClick={() => applyTemplate(draft.template_key)}
              >
                {t("correspondence.generateLetter", { defaultValue: "Generate Letter" })}
              </button>
            </Fieldset>
            <Fieldset disabled={locked} legend={t("correspondence.section.recipient", { defaultValue: "Recipient information" })}>
              <label>
                {t("correspondence.recipient", { defaultValue: "Recipient" })}
                <input
                  value={draft.recipient_name}
                  autoComplete="off"
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      recipient_name: event.target.value,
                      recipient_kind: "",
                      recipient_record_id: "",
                    })
                  }
                />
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
                    recipient_email: match?.email || draft.recipient_email,
                    recipient_address: match?.city || draft.recipient_address,
                    city_name: match?.city || draft.city_name,
                  });
                }}
                options={[{ value: "", label: "—" }, ...recipientOptions]}
              />
              <label>
                {t("correspondence.recipientEmail", { defaultValue: "Recipient email" })}
                <input
                  type="email"
                  value={draft.recipient_email}
                  onChange={(event) => setDraft({ ...draft, recipient_email: event.target.value })}
                />
              </label>
              <label>
                {t("correspondence.recipientAddress", { defaultValue: "Recipient address" })}
                <input
                  value={draft.recipient_address}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      recipient_address: event.target.value,
                    })
                  }
                />
              </label>
            </Fieldset>
            <Fieldset disabled={locked} legend={t("correspondence.section.department", { defaultValue: "Department and signatory" })}>
              <SearchableSelect
                label={t("correspondence.department", { defaultValue: "Department" })}
                value={draft.department}
                onChange={(value) => setDraft({ ...draft, department: value })}
                options={optionList(lookups?.departments)}
              />
              <SearchableSelect
                label={t("correspondence.signatory", { defaultValue: "Authorized signatory" })}
                value="ceo"
                onChange={() => {}}
                options={[
                  {
                    value: "ceo",
                    label:
                      draft.language === "ar"
                        ? "حسينو ساغو — المؤسس والمدير العام"
                        : "Housseinou Sakho — Founder and Chief Executive Officer",
                  },
                ]}
              />
              <SearchableSelect
                label={t("correspondence.city", { defaultValue: "City" })}
                value={draft.city_name}
                onChange={(value) => setDraft({ ...draft, city_name: value })}
                options={optionList(lookups?.cities)}
              />
            </Fieldset>
            <Fieldset disabled={locked} legend={t("correspondence.section.subject", { defaultValue: "Subject and reference" })}>
              <label>
                {t("correspondence.subject", { defaultValue: "Subject" })}
                <input value={draft.subject} onChange={(event) => setDraft({ ...draft, subject: event.target.value })} />
              </label>
              <label>
                {t("correspondence.reference", { defaultValue: "Reference number" })}
                <input className="notranslate" translate="no" value={selected?.reference || tr("ui.assigned_on_save", "Assigned on save")} readOnly />
              </label>
              <label>
                {t("correspondence.date", { defaultValue: "Date" })}
                <input
                  type="date"
                  value={draft.issued_on}
                  onChange={(event) => setDraft({ ...draft, issued_on: event.target.value })}
                />
              </label>
            </Fieldset>
            <Fieldset disabled={locked} legend={t("correspondence.section.content", { defaultValue: "Letter content" })}>
              <label>
                {t("correspondence.greeting", { defaultValue: "Greeting" })}
                <input value={draft.greeting} onChange={(event) => setDraft({ ...draft, greeting: event.target.value })} />
              </label>
              <div className="corr-form__full">
                <span className="corr-label">{t("correspondence.body", { defaultValue: "Letter content" })}</span>
                <RichBodyEditor
                  ref={editorRef}
                  value={draft.body}
                  onChange={(html) => setDraft((prev) => ({ ...prev, body: html }))}
                  disabled={locked}
                  language={draft.language}
                  layout={draft}
                  onLayout={(patch) => setDraft((prev) => ({ ...prev, ...patch }))}
                  fitMode={fitMode}
                  onFitMode={applyFit}
                />
              </div>
              <label>
                {t("correspondence.closing", { defaultValue: "Closing statement" })}
                <input value={draft.closing} onChange={(event) => setDraft({ ...draft, closing: event.target.value })} />
              </label>
            </Fieldset>
            <Fieldset disabled={locked} legend={t("correspondence.section.attachments", { defaultValue: "Attachments" })}>
              <label className="corr-form__full">
                {t("correspondence.attachments", { defaultValue: "Attachments" })}
                <input
                  value={draft.attachments_note}
                  onChange={(event) => setDraft({ ...draft, attachments_note: event.target.value })}
                />
              </label>
            </Fieldset>
            <Fieldset disabled={locked} legend={t("correspondence.section.confidentiality", { defaultValue: "Document confidentiality" })}>
              <label className="corr-check">
                <input
                  type="checkbox"
                  checked={Boolean(draft.confidential)}
                  onChange={(event) => setDraft({ ...draft, confidential: event.target.checked })}
                />
                {t("correspondence.confidential", { defaultValue: "Confidential document" })}
              </label>
            </Fieldset>
            <Fieldset disabled={locked} legend={t("correspondence.section.authorization", { defaultValue: "Authorization" })}>
              <label>
                {t("correspondence.status", { defaultValue: "Document status" })}
                <input
                  value={t(`correspondence.statusName.${selected?.status || "draft"}`, {
                    defaultValue: STATUS_LABELS[selected?.status || "draft"],
                  })}
                  readOnly
                />
              </label>
              <p className="corr-hint corr-form__full">
                {t("correspondence.authHint", {
                  defaultValue:
                    "The official company stamp is applied automatically on approval. Your authorized signature is applied automatically at issuance.",
                })}
              </p>
            </Fieldset>
            {selected?.decision_reason ? (
              <p className="corr-decision">
                <strong>{t("correspondence.decisionReason", { defaultValue: "Decision reason" })}:</strong>{" "}
                {selected.decision_reason}
              </p>
            ) : null}
            {selected?.issuance_blocked ? (
              <p className="corr-missing" role="alert">
                {t("correspondence.issuanceBlocked", {
                  defaultValue:
                    "Official issuance is blocked because the NIF and company registration number are not stored. Open Company Information and save both official numbers. Numbers are never invented.",
                })}
              </p>
            ) : null}
            {translating ? (
              <p className="corr-hint" role="status">
                {t("correspondence.translating", { defaultValue: "Translating the letter content…" })}
              </p>
            ) : null}
            {translatedNote ? (
              <p className="corr-missing corr-missing--warn" role="status">
                {translatedNote}
              </p>
            ) : null}
            {!locked && missingLetterFields.length ? (
              <p className="corr-missing" role="status">
                <strong>
                  {t("correspondence.missingInfo", { defaultValue: "Missing information" })}:
                </strong>{" "}
                {missingLetterFields.map((field) =>
                  t(`correspondence.missing.${field}`, { defaultValue: field.replace(/_/g, " ") })
                ).join(" · ")}
              </p>
            ) : null}
            {duplicateWarnings.length ? (
              <p className="corr-missing corr-missing--warn" role="status">
                <strong>
                  {t("correspondence.dupe.title", {
                    defaultValue: "Possible duplicated information — the letter should contain each element only once",
                  })}
                  :
                </strong>{" "}
                {duplicateWarnings.map((w) =>
                  t(`correspondence.dupe.${w}`, { defaultValue: w.replace(/_/g, " ") })
                ).join(" · ")}
              </p>
            ) : null}
            {selected?.sent_at ? (
              <p className="corr-hint">
                {t("correspondence.sentRecord", {
                  defaultValue: "Sent to {{to}} on {{at}} by {{by}}",
                  to: selected.sent_to,
                  at: String(selected.sent_at).slice(0, 16).replace("T", " "),
                  by: selected.sent_by_name || "—",
                })}
              </p>
            ) : null}
            <div className="corr-actions">
              <CorrDropdown
                id="corr-actions"
                tone="actions"
                icon="check-square"
                label={t("correspondence.menu.actions", { defaultValue: "Document Actions" })}
                items={[
                  ...(!locked
                    ? [{
                        key: "save",
                        icon: "file-plus",
                        disabled: busy,
                        label: t("correspondence.saveDraft", { defaultValue: "Save draft" }),
                        onClick: () => saveDraft(),
                      }]
                    : []),
                  ...(selected?.id && nextActions.includes("pending_approval")
                    ? [{
                        key: "submit",
                        icon: "send",
                        disabled: busy,
                        label: t("correspondence.submit", { defaultValue: "Submit for approval" }),
                        onClick: () => runTransition("pending_approval"),
                      }]
                    : []),
                  ...(selected?.id && nextActions.includes("approved")
                    ? [{
                        key: "approve",
                        icon: "check-square",
                        disabled: busy,
                        label: t("correspondence.approve", { defaultValue: "Approve" }),
                        onClick: () => runTransition("approved"),
                      }]
                    : []),
                  ...(selected?.id && nextActions.includes("draft") && selected.status === "pending_approval"
                    ? [{
                        key: "revision",
                        icon: "repeat",
                        disabled: busy,
                        label: t("correspondence.requestRevision", { defaultValue: "Request revision" }),
                        onClick: () => setDecision({ action: "revision", target: "draft" }),
                      }]
                    : []),
                  ...(selected?.id && nextActions.includes("issued")
                    ? [{
                        key: "issue",
                        icon: "scroll",
                        disabled: busy || Boolean(selected?.issuance_blocked),
                        label: t("correspondence.issue", { defaultValue: "Issue" }),
                        onClick: () => runTransition("issued"),
                      }]
                    : []),
                  ...(selected?.id && nextActions.includes("archived")
                    ? [{
                        key: "archive",
                        icon: "folder",
                        disabled: busy,
                        label: t("correspondence.archive", { defaultValue: "Archive" }),
                        onClick: () => runTransition("archived"),
                      }]
                    : []),
                  ...(selected?.id && !selected.voided
                    ? [{
                        key: "translate",
                        icon: "globe",
                        disabled: busy,
                        label: t("correspondence.translate", { defaultValue: "Translate…" }),
                        onClick: () =>
                          setTranslateDialog({
                            target: draft.language === "ar" ? "fr" : "ar",
                          }),
                      }]
                    : []),
                  ...(selected?.id && nextActions.includes("cancelled")
                    ? [{
                        key: "reject-cancel",
                        icon: "x-circle",
                        danger: true,
                        disabled: busy,
                        label:
                          selected.status === "pending_approval"
                            ? t("correspondence.reject", { defaultValue: "Reject" })
                            : t("correspondence.cancel", { defaultValue: "Cancel" }),
                        onClick: () =>
                          setDecision({
                            action: selected.status === "pending_approval" ? "reject" : "cancelled",
                            target: "cancelled",
                          }),
                      }]
                    : []),
                  ...(selected?.id && ["draft", "pending_approval", "cancelled"].includes(selected.status)
                    ? [{
                        key: "delete",
                        icon: "trash",
                        danger: true,
                        disabled: busy,
                        label: t("correspondence.delete", { defaultValue: "Delete" }),
                        onClick: () => deleteDocument(),
                      }]
                    : []),
                ]}
              />
            </div>
            {selected?.id ? (
              <div className="corr-actions corr-actions--tools">
                <CorrDropdown
                  id="corr-export"
                  tone="export"
                  icon="eye"
                  label={t("correspondence.menu.exports", { defaultValue: "Preview & Export" })}
                  items={[
                    {
                      key: "pdf-preview",
                      icon: "eye",
                      disabled: busy,
                      label: t("correspondence.previewPdf", { defaultValue: "Preview PDF" }),
                      onClick: async () => {
                        const pdf = await downloadCorrespondencePdf(selected.id, { preview: true });
                        const url = URL.createObjectURL(pdf.data);
                        window.open(url, "_blank", "noopener");
                        setTimeout(() => URL.revokeObjectURL(url), 60000);
                      },
                    },
                    {
                      key: "pdf-download",
                      icon: "download",
                      disabled: busy,
                      label: t("correspondence.downloadPdf", { defaultValue: "Download PDF" }),
                      onClick: async () => {
                        const pdf = await downloadCorrespondencePdf(selected.id);
                        downloadBlob(pdf.data, `${selected.reference}.pdf`);
                      },
                    },
                    {
                      key: "word-download",
                      icon: "download",
                      disabled: busy,
                      label: t("correspondence.downloadWord", { defaultValue: "Download Word" }),
                      onClick: async () => {
                        const word = await downloadCorrespondenceWord(selected.id);
                        downloadBlob(word.data, `${selected.reference}.doc`);
                      },
                    },
                    {
                      key: "print",
                      icon: "printer",
                      label: t("correspondence.print", { defaultValue: "Print" }),
                      onClick: () => window.print(),
                    },
                    ...(["issued", "archived"].includes(selected.status)
                      ? [
                          {
                            key: "share",
                            icon: "link",
                            disabled: busy,
                            label: t("correspondence.editor.copyLink", { defaultValue: "Copy secure document link" }),
                            onClick: copyShareLink,
                          },
                          ...(selected.share_token
                            ? [{
                                key: "share-revoke",
                                icon: "x-circle",
                                disabled: busy,
                                label: t("correspondence.revokeShare", { defaultValue: "Revoke share link" }),
                                onClick: async () => {
                                  await revokeCorrespondenceShare(selected.id);
                                  const refreshed = await fetchCorrespondenceDocument(selected.id);
                                  setSelected(refreshed.data);
                                },
                              }]
                            : []),
                        ]
                      : []),
                    ...(["approved", "signed", "issued", "archived"].includes(selected.status)
                      ? [{
                          key: "email",
                          icon: "mail",
                          disabled: busy,
                          label: t("correspondence.sendEmail", { defaultValue: "Send by Email" }),
                          onClick: openEmailDialog,
                        }]
                      : []),
                  ]}
                />
              </div>
            ) : null}
          </div>
          <div className="corr-create__preview">
            {selected?.versions?.length ? (
              <details className="corr-details corr-versions">
                <summary>
                  {t("correspondence.versions", { defaultValue: "Version history" })} ({selected.versions.length})
                </summary>
                <ul>
                  {selected.versions.map((row) => (
                    <li key={row.version_number}>
                      v{row.version_number} · {row.snapshot?.status} · {String(row.created_at || "").slice(0, 19)}
                      {row.snapshot?.decision_reason ? ` — ${row.snapshot.decision_reason}` : ""}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            <div className="corr-previewbar corr-previewbar--tools" role="toolbar" aria-label="Document actions">
              <a className="corr-btn corr-btn--small" href="/admin/correspondence/create" title={t("correspondence.editor.newDoc", { defaultValue: "New document" })}>
                {t("correspondence.editor.newDoc", { defaultValue: "New" })}
              </a>
              {!locked ? (
                <button type="button" className="corr-btn corr-btn--small" disabled={busy} title={t("correspondence.saveDraft", { defaultValue: "Save draft" })} onClick={() => saveDraft()}>
                  {t("correspondence.saveDraft", { defaultValue: "Save" })}
                </button>
              ) : null}
              <button type="button" className="corr-btn corr-btn--small" disabled={locked || busy} title={t("correspondence.editor.undo", { defaultValue: "Undo" })} onClick={() => editorRef.current?.undo()}>
                ↶ {t("correspondence.editor.undo", { defaultValue: "Undo" })}
              </button>
              <button type="button" className="corr-btn corr-btn--small" disabled={locked || busy} title={t("correspondence.editor.redo", { defaultValue: "Redo" })} onClick={() => editorRef.current?.redo()}>
                ↷ {t("correspondence.editor.redo", { defaultValue: "Redo" })}
              </button>
              <CorrDropdown
                id="corr-copy"
                tone="export"
                icon="clipboard"
                label={t("correspondence.editor.copy", { defaultValue: "Copy" })}
                items={[
                  { key: "copy-body", icon: "file-text", label: t("correspondence.editor.copyBody", { defaultValue: "Copy letter body" }), onClick: () => copyLetter("body") },
                  { key: "copy-subject", icon: "file-text", label: t("correspondence.editor.copySubjectBody", { defaultValue: "Copy subject + body" }), onClick: () => copyLetter("subject") },
                  { key: "copy-full", icon: "clipboard", label: t("correspondence.editor.copyFull", { defaultValue: "Copy complete letter text" }), onClick: () => copyLetter("full") },
                ]}
              />
              <CorrDropdown
                id="corr-share"
                tone="export"
                icon="link"
                label={t("correspondence.editor.share", { defaultValue: "Share" })}
                items={[
                  ...(selected?.id ? [
                    { key: "share-pdf", icon: "download", disabled: busy, label: t("correspondence.editor.sharePdf", { defaultValue: "Share PDF" }), onClick: sharePdf },
                  ] : []),
                  ...(["issued", "archived"].includes(selected?.status) ? [
                    { key: "share-link", icon: "link", disabled: busy, label: t("correspondence.editor.copyLink", { defaultValue: "Copy secure document link" }), onClick: copyShareLink },
                    { key: "share-wa", icon: "send", disabled: busy, label: t("correspondence.editor.shareWhatsApp", { defaultValue: "Share via WhatsApp" }), onClick: shareWhatsApp },
                  ] : []),
                  ...(["approved", "signed", "issued", "archived"].includes(selected?.status) ? [
                    { key: "share-email", icon: "mail", disabled: busy, label: t("correspondence.sendEmail", { defaultValue: "Send by Email" }), onClick: openEmailDialog },
                  ] : []),
                  ...(selected?.id ? [
                    { key: "share-download", icon: "download", disabled: busy, label: t("correspondence.editor.downloadOfficial", { defaultValue: "Download official document" }), onClick: sharePdf },
                  ] : []),
                ]}
              />
              <button type="button" className="corr-btn corr-btn--small" disabled={!selected?.id || busy} title={t("correspondence.downloadPdf", { defaultValue: "Download PDF" })}
                onClick={async () => { const pdf = await downloadCorrespondencePdf(selected.id); downloadBlob(pdf.data, `${selected.reference}.pdf`); }}>
                PDF
              </button>
              <button type="button" className="corr-btn corr-btn--small" disabled={!selected?.id || busy} title={t("correspondence.downloadWord", { defaultValue: "Download Word" })}
                onClick={async () => { const word = await downloadCorrespondenceWord(selected.id); downloadBlob(word.data, `${selected.reference}.doc`); }}>
                Word
              </button>
              <button type="button" className="corr-btn corr-btn--small" onClick={() => window.print()} title={t("correspondence.print", { defaultValue: "Print" })}>
                {t("correspondence.print", { defaultValue: "Print" })}
              </button>
              <button type="button" className="corr-btn corr-btn--small" onClick={() => setFullscreen(true)} title={t("correspondence.fullscreen", { defaultValue: "Full screen" })}>
                {t("correspondence.fullscreen", { defaultValue: "Full screen" })}
              </button>
              <button type="button" className="corr-btn corr-btn--small" onClick={() => { setFitMode("actual"); setZoom(Math.max(0.5, zoom - 0.1)); }} title={t("correspondence.editor.zoomOut", { defaultValue: "Zoom out" })}>
                −
              </button>
              <span className="corr-previewbar__zoom">{Math.round(zoom * 100)}%</span>
              <button type="button" className="corr-btn corr-btn--small" onClick={() => { setFitMode("actual"); setZoom(Math.min(2, zoom + 0.1)); }} title={t("correspondence.editor.zoomIn", { defaultValue: "Zoom in" })}>
                +
              </button>
              <button type="button" className="corr-btn corr-btn--small" onClick={() => { setFitMode("actual"); setZoom(1); }}>
                {t("correspondence.zoomReset", { defaultValue: "Reset" })}
              </button>
              {copied ? <span className="corr-copied">{t(`correspondence.${copied === "link" ? "linkCopied" : "copied"}`, { defaultValue: copied === "link" ? "Secure link copied" : "Copied" })}</span> : null}
            </div>
            <div className="corr-a4" ref={previewWrapRef} style={{ transform: `scale(${zoom})`, transformOrigin: "top left" }}>
              <LetterPreview identity={docIdentity || identity} document={previewDoc} stampUrl={stampUrl} signatureUrl={signatureUrl} />
            </div>
          </div>
        </section>
      ) : null}

      {section === "pending" ? (
        <section className="corr-panel">
          <div className="corr-toolbar">
            <h3>{t("correspondence.approvalQueue", { defaultValue: "Administrative approval queue" })}</h3>
            <button type="button" className="corr-btn" onClick={exportRegister}>
              {t("correspondence.exportCsv", { defaultValue: "Export CSV" })}
            </button>
          </div>
          {registerTable(pagedRows, { actions: true })}
          {selected && selected.status === "pending_approval" ? (
            <div className="corr-review">
              <h4 className="notranslate" translate="no">
                {selected.reference} — {selected.subject}
              </h4>
              <p className="corr-hint">
                {t("correspondence.submittedBy", { defaultValue: "Submitted by" })}:{" "}
                {selected.created_by_name || "—"} · {t("correspondence.department", { defaultValue: "Department" })}:{" "}
                {selected.department || "—"} · {fmtDate(selected.created_at)}
              </p>
              <div className="corr-actions">
                <CorrDropdown
                  id="corr-review-actions"
                  tone="actions"
                  icon="check-square"
                  label={t("correspondence.menu.actions", { defaultValue: "Document Actions" })}
                  items={[
                    {
                      key: "approve",
                      icon: "check-square",
                      disabled: busy,
                      label: t("correspondence.approve", { defaultValue: "Approve" }),
                      onClick: () => runTransition("approved"),
                    },
                    {
                      key: "revision",
                      icon: "repeat",
                      disabled: busy,
                      label: t("correspondence.requestRevision", { defaultValue: "Request revision" }),
                      onClick: () => setDecision({ action: "revision", target: "draft" }),
                    },
                    {
                      key: "reject",
                      icon: "x-circle",
                      danger: true,
                      disabled: busy,
                      label: t("correspondence.reject", { defaultValue: "Reject" }),
                      onClick: () => setDecision({ action: "reject", target: "cancelled" }),
                    },
                  ]}
                />
              </div>
              <div className="corr-a4 corr-a4--review">
                <LetterPreview
                  identity={docIdentity || identity}
                  document={selected}
                  stampUrl={stampUrl}
                  signatureUrl={signatureUrl}
                />
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {["incoming", "outgoing", "archives"].includes(section) ? (
        <section className="corr-panel">
          <div className="corr-toolbar">
            <h3>{t(`correspondence.nav.${section}`, { defaultValue: "Register" })}</h3>
            <button type="button" className="corr-btn" onClick={exportRegister}>
              {t("correspondence.exportCsv", { defaultValue: "Export CSV" })}
            </button>
          </div>
          {filterBar}
          {registerTable(pagedRows)}
        </section>
      ) : null}

      {section === "letterhead" ? (
        <section className="corr-panel">
          <div className="corr-brandgrid">
            <div className="corr-brandcard">
              <h3>{t("correspondence.letterheadTitle", { defaultValue: "Official letterhead" })}</h3>
              <div className="corr-actions">
                <button
                  type="button"
                  className="corr-btn"
                  onClick={async () => {
                    const pdf = await downloadLetterheadPdf(language);
                    downloadBlob(pdf.data, `yala-letterhead-${language}.pdf`);
                  }}
                >
                  {t("correspondence.blankPdf", { defaultValue: "Blank PDF download" })}
                </button>
                <button
                  type="button"
                  className="corr-btn"
                  onClick={async () => {
                    const word = await downloadLetterheadWord(language);
                    downloadBlob(word.data, `yala-letterhead-${language}.doc`);
                  }}
                >
                  {t("correspondence.blankWord", { defaultValue: "Blank Word download" })}
                </button>
                <button type="button" className="corr-btn" onClick={() => window.print()}>
                  {t("correspondence.print", { defaultValue: "Print" })}
                </button>
              </div>
              <div className="corr-a4">
                <LetterPreview
                  identity={identity}
                  stampUrl={stampUrl}
                  document={{
                    language,
                    reference: "",
                    subject: "",
                    recipient_name: "",
                    body: "",
                    place_of_issuance: identity?.place_of_issuance_display,
                  }}
                />
              </div>
            </div>
            <div className="corr-brandcard">
              <h3>{t("correspondence.stampTitle", { defaultValue: "Official company stamp" })}</h3>
              <div className="corr-stamp">
                {stampUrl ? (
                  <img
                    src={stampUrl}
                    alt={t("correspondence.stampTitle", { defaultValue: "Official company stamp" })}
                  />
                ) : (
                  <div className="corr-stamp__placeholder" style={{ display: "flex" }}>
                    {t("correspondence.stampSecure", {
                      defaultValue: "Secure authorized preview — stamp artwork is restricted.",
                    })}
                  </div>
                )}
              </div>
              <p className="corr-hint">
                {stampUsage?.can_apply
                  ? t("correspondence.stampAuthorized", {
                      defaultValue:
                        "You are authorized to apply the official stamp through the approval workflow.",
                    })
                  : t("correspondence.stampRestricted", {
                      defaultValue:
                        "Stamp application requires CEO authorization through the approval workflow.",
                    })}
              </p>
              <h4>{t("correspondence.stampUsage", { defaultValue: "Usage history" })}</h4>
              <div className="corr-table-wrap">
                <table className="corr-table">
                  <thead>
                    <tr>
                      <th>{t("correspondence.reference", { defaultValue: "Reference" })}</th>
                      <th>{t("correspondence.subject", { defaultValue: "Subject" })}</th>
                      <th>{t("correspondence.appliedBy", { defaultValue: "Applied by" })}</th>
                      <th>{t("correspondence.date", { defaultValue: "Date" })}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(stampUsage?.rows || []).map((row) => (
                      <tr key={row.id}>
                        <td className="notranslate" translate="no">
                          <a href={`/admin/correspondence/${row.id}`}>{row.reference}</a>
                        </td>
                        <td>{row.subject}</td>
                        <td>{row.signed_by || "—"}</td>
                        <td className="notranslate" translate="no">
                          {fmtDate(row.signed_at)}
                        </td>
                      </tr>
                    ))}
                    {stampUsage && !stampUsage.rows?.length ? (
                      <tr>
                        <td colSpan={4} className="corr-empty">
                          {t("correspondence.noStampUsage", {
                            defaultValue: "The official stamp has not been applied to any document yet.",
                          })}
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {fullscreen ? (
        <div className="corr-modal corr-modal--preview" role="dialog" aria-modal="true">
          <div className="corr-modal__previewcard">
            <div className="corr-previewbar">
              <button type="button" className="corr-btn corr-btn--small" onClick={() => setZoom(Math.max(0.5, zoom - 0.1))}>
                −
              </button>
              <span className="corr-previewbar__zoom">{Math.round(zoom * 100)}%</span>
              <button type="button" className="corr-btn corr-btn--small" onClick={() => setZoom(Math.min(2, zoom + 0.1))}>
                +
              </button>
              <CorrDropdown
                id="corr-copy-fs"
                tone="export"
                icon="clipboard"
                label={t("correspondence.editor.copy", { defaultValue: "Copy" })}
                items={[
                  { key: "copy-body", icon: "file-text", label: t("correspondence.editor.copyBody", { defaultValue: "Copy letter body" }), onClick: () => copyLetter("body") },
                  { key: "copy-subject", icon: "file-text", label: t("correspondence.editor.copySubjectBody", { defaultValue: "Copy subject + body" }), onClick: () => copyLetter("subject") },
                  { key: "copy-full", icon: "clipboard", label: t("correspondence.editor.copyFull", { defaultValue: "Copy complete letter text" }), onClick: () => copyLetter("full") },
                ]}
              />
              <CorrDropdown
                id="corr-share-fs"
                tone="export"
                icon="link"
                label={t("correspondence.editor.share", { defaultValue: "Share" })}
                items={[
                  ...(selected?.id ? [
                    { key: "share-pdf", icon: "download", disabled: busy, label: t("correspondence.editor.sharePdf", { defaultValue: "Share PDF" }), onClick: sharePdf },
                  ] : []),
                  ...(["issued", "archived"].includes(selected?.status) ? [
                    { key: "share-link", icon: "link", disabled: busy, label: t("correspondence.editor.copyLink", { defaultValue: "Copy secure document link" }), onClick: copyShareLink },
                    { key: "share-wa", icon: "send", disabled: busy, label: t("correspondence.editor.shareWhatsApp", { defaultValue: "Share via WhatsApp" }), onClick: shareWhatsApp },
                  ] : []),
                  ...(["approved", "signed", "issued", "archived"].includes(selected?.status) ? [
                    { key: "share-email", icon: "mail", disabled: busy, label: t("correspondence.sendEmail", { defaultValue: "Send by Email" }), onClick: openEmailDialog },
                  ] : []),
                  ...(selected?.id ? [
                    { key: "share-download", icon: "download", disabled: busy, label: t("correspondence.editor.downloadOfficial", { defaultValue: "Download official document" }), onClick: sharePdf },
                  ] : []),
                ]}
              />
              <button type="button" className="corr-btn corr-btn--small" onClick={() => window.print()}>
                {t("correspondence.print", { defaultValue: "Print" })}
              </button>
              <button type="button" className="corr-btn corr-btn--small" onClick={() => setFullscreen(false)}>
                {t("correspondence.dismiss", { defaultValue: "Close" })}
              </button>
            </div>
            <div className="corr-modal__previewscroll">
              <div className="corr-a4" style={{ transform: `scale(${zoom})`, transformOrigin: "top center" }}>
                <LetterPreview identity={docIdentity || identity} document={previewDoc} stampUrl={stampUrl} signatureUrl={signatureUrl} />
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {decision ? (
        <div className="corr-modal" role="dialog" aria-modal="true">
          <div className="corr-modal__card">
            <h4>
              {decision.action === "reject"
                ? t("correspondence.reject", { defaultValue: "Reject" })
                : decision.action === "revision"
                ? t("correspondence.requestRevision", { defaultValue: "Request revision" })
                : t("correspondence.cancel", { defaultValue: "Cancel" })}
            </h4>
            <p className="corr-hint">
              {t("correspondence.reasonRequired", {
                defaultValue: "A reason is required. It is recorded in the document audit history.",
              })}
            </p>
            <textarea
              autoFocus
              value={decision.reason || ""}
              onChange={(event) => setDecision({ ...decision, reason: event.target.value })}
              placeholder={t("correspondence.reasonPlaceholder", {
                defaultValue: "Reason for this decision…",
              })}
            />
            <div className="corr-actions">
              <button
                type="button"
                className="corr-btn corr-btn--danger"
                disabled={busy || !(decision.reason || "").trim()}
                onClick={() => runTransition(decision.target, decision.reason)}
              >
                {t("correspondence.confirmDecision", { defaultValue: "Confirm" })}
              </button>
              <button type="button" className="corr-btn" onClick={() => setDecision(null)}>
                {t("correspondence.dismiss", { defaultValue: "Dismiss" })}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {translateDialog ? (
        <div className="corr-modal" role="dialog" aria-modal="true">
          <div className="corr-modal__card">
            <h4>{t("correspondence.translateTitle", { defaultValue: "Create a translated version" })}</h4>
            <p className="corr-hint">
              {t("correspondence.translateHint", {
                defaultValue:
                  "A new draft is created in the selected language — the original {{ref}} is never modified. The translated version goes through the standard approval, signature and issuance workflow.",
                ref: selected?.reference || "",
              })}
            </p>
            <label>
              {t("correspondence.translateTarget", { defaultValue: "Target language" })}
              <select
                value={translateDialog.target}
                onChange={(event) => setTranslateDialog({ ...translateDialog, target: event.target.value })}
              >
                <option value="fr">Français</option>
                <option value="ar">العربية</option>
                <option value="en">English</option>
              </select>
            </label>
            <div className="corr-actions">
              <button
                type="button"
                className="corr-btn corr-btn--primary"
                disabled={busy || translating}
                onClick={submitTranslation}
              >
                {translating
                  ? t("correspondence.translating", { defaultValue: "Translating…" })
                  : t("correspondence.translateConfirm", { defaultValue: "Translate" })}
              </button>
              <button type="button" className="corr-btn" onClick={() => setTranslateDialog(null)}>
                {t("correspondence.dismiss", { defaultValue: "Dismiss" })}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {emailForm ? (
        <div className="corr-modal" role="dialog" aria-modal="true">
          <div className="corr-modal__card">
            <h4>{t("correspondence.sendEmail", { defaultValue: "Send by Email" })}</h4>
            <p className="corr-hint">
              {t("correspondence.emailConfirm", {
                defaultValue:
                  "The official PDF {{file}} will be attached and sent from the company email. Review the recipient and subject before confirming.",
                file: `${selected?.reference || "document"}.pdf`,
              })}
            </p>
            <label>
              {t("correspondence.recipientEmail", { defaultValue: "Recipient email" })}
              <input
                type="email"
                autoFocus
                value={emailForm.recipient_email}
                onChange={(event) => setEmailForm({ ...emailForm, recipient_email: event.target.value })}
              />
            </label>
            <label>
              {t("correspondence.subject", { defaultValue: "Subject" })}
              <input
                value={emailForm.subject}
                onChange={(event) => setEmailForm({ ...emailForm, subject: event.target.value })}
              />
            </label>
            <label>
              {t("correspondence.emailMessage", { defaultValue: "Message" })}
              <textarea
                value={emailForm.message}
                onChange={(event) => setEmailForm({ ...emailForm, message: event.target.value })}
                placeholder={t("correspondence.emailMessagePlaceholder", {
                  defaultValue: "Please find attached the official document…",
                })}
              />
            </label>
            <div className="corr-actions">
              <button
                type="button"
                className="corr-btn corr-btn--primary"
                disabled={busy || !(emailForm.recipient_email || "").includes("@")}
                onClick={submitEmail}
              >
                {t("correspondence.confirmSend", { defaultValue: "Confirm send" })}
              </button>
              <button type="button" className="corr-btn" onClick={() => setEmailForm(null)}>
                {t("correspondence.dismiss", { defaultValue: "Dismiss" })}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

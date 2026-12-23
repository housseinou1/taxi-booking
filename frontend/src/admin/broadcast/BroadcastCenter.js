import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { apiErrorMessage } from "../layouts/errors/apiErrorMessage";
import {
  cancelBroadcast,
  createBroadcast,
  createBroadcastTemplate,
  deleteBroadcastTemplate,
  fetchBroadcast,
  fetchBroadcastDashboard,
  fetchBroadcastLookups,
  fetchBroadcastReport,
  fetchBroadcasts,
  fetchBroadcastTemplates,
  previewBroadcast,
  scheduleBroadcast,
  searchBroadcastRecipients,
  sendBroadcast,
  updateBroadcast,
  uploadBroadcastImage,
} from "./broadcastApi";
import "./broadcast.css";

const SECTIONS = [
  ["/admin/broadcast", "dashboard", "broadcast.nav.dashboard"],
  ["/admin/broadcast/create", "create", "broadcast.nav.create"],
  ["/admin/broadcast/scheduled", "scheduled", "broadcast.nav.scheduled"],
  ["/admin/broadcast/emergency", "emergency", "broadcast.nav.emergency"],
  ["/admin/broadcast/updates", "updates", "broadcast.nav.updates"],
  ["/admin/broadcast/templates", "templates", "broadcast.nav.templates"],
  ["/admin/broadcast/history", "history", "broadcast.nav.history"],
  ["/admin/broadcast/reports", "reports", "broadcast.nav.reports"],
];

function currentSection(pathname) {
  const entry = SECTIONS.find(([path]) => pathname === path);
  return entry ? entry[1] : "dashboard";
}

const STATUS_CHIPS = {
  draft: "bc-chip--muted",
  scheduled: "bc-chip--gold",
  sending: "bc-chip--gold",
  sent: "bc-chip--green",
  cancelled: "bc-chip--muted",
  failed: "bc-chip--red",
  expired: "bc-chip--red",
};

const LANGS = ["en", "fr", "ar"];

function emptyForm() {
  return {
    id: null,
    title_en: "",
    title_fr: "",
    title_ar: "",
    body_en: "",
    body_fr: "",
    body_ar: "",
    category: "general",
    priority: "normal",
    groups: [],
    cities: [],
    platforms: [],
    apps: [],
    appVersions: [],
    userIds: [],
    selectedUsers: [],
    channels: ["push", "in_app"],
    actionLabel: "",
    actionUrl: "",
    scheduledAt: "",
    smsApproved: false,
    isTest: false,
    targetAppForUpdate: "",
    announcedVersion: "",
  };
}

function formFromBroadcast(b) {
  return {
    ...emptyForm(),
    id: b.id,
    title_en: b.title_en || "",
    title_fr: b.title_fr || "",
    title_ar: b.title_ar || "",
    body_en: b.body_en || "",
    body_fr: b.body_fr || "",
    body_ar: b.body_ar || "",
    category: b.category || "general",
    priority: b.priority || "normal",
    groups: b.recipient_groups || [],
    cities: b.cities || [],
    platforms: b.target_platforms || [],
    apps: b.target_apps || [],
    appVersions: b.target_app_versions || [],
    userIds: b.manual_user_ids || [],
    selectedUsers: (b.manual_user_ids || []).map((id) => ({ id, name: `#${id}` })),
    channels: b.channels?.length ? b.channels : ["push", "in_app"],
    actionLabel: b.action_label || "",
    actionUrl: b.action_url || "",
    scheduledAt: b.scheduled_at ? b.scheduled_at.slice(0, 16) : "",
    smsApproved: !!b.sms_approved,
    targetAppForUpdate: b.target_app_for_update || "",
    announcedVersion: b.announced_version || "",
  };
}

function broadcastPayload(form) {
  return {
    title_en: form.title_en,
    title_fr: form.title_fr,
    title_ar: form.title_ar,
    body_en: form.body_en,
    body_fr: form.body_fr,
    body_ar: form.body_ar,
    category: form.category,
    priority: form.priority,
    recipient_groups: form.groups,
    cities: form.cities,
    target_platforms: form.platforms,
    target_apps: form.apps,
    target_app_versions: form.appVersions,
    channels: form.channels,
    action_label: form.actionLabel,
    action_url: form.actionUrl,
    is_test: form.isTest,
    sms_approved: form.smsApproved,
    target_app_for_update: form.targetAppForUpdate,
    announced_version: form.announcedVersion,
    user_ids: form.userIds,
  };
}

function Toggle({ list, value, onChange, render }) {
  return (
    <div className="bc-checkrow">
      {list.map((item) => {
        const key = item.key ?? item;
        const on = value.includes(key);
        return (
          <button
            key={key}
            type="button"
            className={`bc-chipbtn${on ? " is-active" : ""}`}
            onClick={() =>
              onChange(on ? value.filter((v) => v !== key) : [...value, key])
            }
          >
            {render ? render(item) : item.label || key}
          </button>
        );
      })}
    </div>
  );
}

export default function BroadcastCenter({ pathname }) {
  const { t } = useTranslation();
  const section = currentSection(pathname);
  const [lookups, setLookups] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [broadcasts, setBroadcasts] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [form, setForm] = useState(emptyForm());
  const [lang, setLang] = useState("fr");
  const [confirm, setConfirm] = useState(null);
  const [scheduleFor, setScheduleFor] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [userQuery, setUserQuery] = useState("");
  const [userResults, setUserResults] = useState([]);
  const [report, setReport] = useState(null);
  const [reportId, setReportId] = useState("");
  const [tplForm, setTplForm] = useState({ key: "", name: "", category: "general", title_en: "", title_fr: "", title_ar: "", body_en: "", body_fr: "", body_ar: "" });
  const [imageFile, setImageFile] = useState(null);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2600);
  }, []);

  const reload = useCallback(() => {
    fetchBroadcastLookups().then((r) => setLookups(r.data)).catch(() => {});
    fetchBroadcasts().then((r) => setBroadcasts(r.data)).catch(() => {});
    fetchBroadcastTemplates().then((r) => setTemplates(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    reload();
    fetchBroadcastDashboard().then((r) => setDashboard(r.data)).catch(() => {});
  }, [reload]);

  useEffect(() => {
    if (section === "emergency") {
      setForm((f) => ({ ...emptyForm(), category: "emergency", priority: "urgent", channels: ["push", "in_app"] }));
    } else if (section === "updates") {
      setForm((f) => ({ ...emptyForm(), category: "app_update", actionLabel: t("broadcast.updateButton", { defaultValue: "Update Application" }) }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section]);

  useEffect(() => {
    if (section !== "create") return;
    try {
      const edit = sessionStorage.getItem("bc-edit");
      if (edit) {
        sessionStorage.removeItem("bc-edit");
        setForm(formFromBroadcast(JSON.parse(edit)));
        return;
      }
      const raw = sessionStorage.getItem("bc-tpl");
      if (raw) {
        sessionStorage.removeItem("bc-tpl");
        applyTemplate(JSON.parse(raw));
      }
    } catch (_) { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section]);

  useEffect(() => {
    if (userQuery.trim().length < 2) {
      setUserResults([]);
      return;
    }
    const timer = setTimeout(() => {
      searchBroadcastRecipients(userQuery.trim())
        .then((r) => setUserResults(r.data))
        .catch(() => setUserResults([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [userQuery]);

  const categoryLabel = useCallback(
    (key) => lookups?.categories?.find((c) => c.key === key)?.label || key,
    [lookups]
  );

  const groups = lookups?.groups || [];
  const categories = lookups?.categories || [];
  const capabilities = lookups?.capabilities || {};

  const latestVersion = useMemo(() => {
    if (!form.targetAppForUpdate) return "";
    const v = lookups?.latest_app_versions || {};
    return v[form.targetAppForUpdate] || v[`${form.targetAppForUpdate}_android`] || "";
  }, [lookups, form.targetAppForUpdate]);

  function applyTemplate(tpl) {
    setForm((f) => ({
      ...f,
      title_en: tpl.title_en || "",
      title_fr: tpl.title_fr || "",
      title_ar: tpl.title_ar || "",
      body_en: tpl.body_en || "",
      body_fr: tpl.body_fr || "",
      body_ar: tpl.body_ar || "",
      category: tpl.category || f.category,
      actionLabel: tpl.action_label || "",
      actionUrl: tpl.action_url || "",
    }));
    showToast(t("broadcast.templateApplied", { defaultValue: "Template applied" }));
  }

  async function saveDraft() {
    setBusy(true);
    setError("");
    try {
      const payload = broadcastPayload(form);
      const res = form.id
        ? await updateBroadcast(form.id, payload)
        : await createBroadcast(payload);
      const broadcast = res.data;
      if (imageFile) {
        await uploadBroadcastImage(broadcast.id, imageFile);
        const refreshed = await fetchBroadcast(broadcast.id);
        Object.assign(broadcast, refreshed.data);
      }
      setForm({ ...form, id: broadcast.id });
      reload();
      showToast(t("broadcast.saved", { defaultValue: "Broadcast saved" }));
      return broadcast;
    } catch (err) {
      setError(apiErrorMessage(err, { resource: "Broadcast" }));
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function requestSend() {
    const saved = await saveDraft();
    if (!saved) return;
    try {
      const res = await previewBroadcast(saved.id);
      setConfirm({ broadcast: saved, preview: res.data });
    } catch (err) {
      setError(apiErrorMessage(err, { resource: "Broadcast" }));
    }
  }

  async function confirmSend() {
    setBusy(true);
    try {
      await sendBroadcast(confirm.broadcast.id);
      setConfirm(null);
      showToast(t("broadcast.sent", { defaultValue: "Broadcast released" }));
      reload();
    } catch (err) {
      setConfirm(null);
      setError(apiErrorMessage(err, { resource: "Broadcast" }));
    } finally {
      setBusy(false);
    }
  }

  async function confirmSchedule() {
    if (!scheduleFor) return;
    setBusy(true);
    try {
      // Nouakchott is UTC+0 year-round — interpret the datetime-local value
      // as Nouakchott wall time, i.e. literal UTC.
      const iso = scheduleFor.length === 16 ? `${scheduleFor}:00Z` : `${scheduleFor}Z`;
      await scheduleBroadcast(confirm.broadcast.id, new Date(iso).toISOString());
      setConfirm(null);
      showToast(t("broadcast.scheduled", { defaultValue: "Broadcast scheduled" }));
      reload();
    } catch (err) {
      setError(apiErrorMessage(err, { resource: "Broadcast" }));
    } finally {
      setBusy(false);
    }
  }

  async function cancelOne(id) {
    try {
      await cancelBroadcast(id);
      showToast(t("broadcast.cancelled", { defaultValue: "Broadcast cancelled" }));
      reload();
    } catch (err) {
      setError(apiErrorMessage(err, { resource: "Broadcast" }));
    }
  }

  async function openReport(id) {
    setReportId(id);
    try {
      const res = await fetchBroadcastReport(id);
      setReport(res.data);
    } catch (err) {
      setError(apiErrorMessage(err, { resource: "Broadcast" }));
    }
  }

  async function loadForEdit(id) {
    try {
      const res = await fetchBroadcast(id);
      sessionStorage.setItem("bc-edit", JSON.stringify(res.data));
      window.location.href = "/admin/broadcast/create";
    } catch (err) {
      setError(apiErrorMessage(err, { resource: "Broadcast" }));
    }
  }

  function addUser(u) {
    if (form.userIds.includes(u.id)) return;
    setForm({
      ...form,
      userIds: [...form.userIds, u.id],
      selectedUsers: [...form.selectedUsers, u],
    });
    setUserQuery("");
    setUserResults([]);
  }

  const title = form[`title_${lang}`] || form.title_fr || form.title_en || "";
  const body = form[`body_${lang}`] || form.body_fr || form.body_en || "";
  const isEmergency = form.category === "emergency";

  const composer = (
    <div className="bc-compose">
      <div className="bc-compose__form">
        <div className="bc-card">
          <h4>{t("broadcast.editor", { defaultValue: "Message editor" })}</h4>
          <div className="bc-tabs">
            {LANGS.map((l) => (
              <button
                key={l}
                type="button"
                className={`bc-tab${lang === l ? " is-active" : ""}`}
                onClick={() => setLang(l)}
              >
                {l.toUpperCase()}
              </button>
            ))}
          </div>
          <label className="bc-label">
            {t("broadcast.title", { defaultValue: "Message title" })}
            <input
              dir={lang === "ar" ? "rtl" : "ltr"}
              value={form[`title_${lang}`]}
              maxLength={200}
              onChange={(e) => setForm({ ...form, [`title_${lang}`]: e.target.value })}
            />
            <small className="bc-count">
              {(form[`title_${lang}`] || "").length}/200
            </small>
          </label>
          <label className="bc-label">
            {t("broadcast.body", { defaultValue: "Message body" })}
            <textarea
              dir={lang === "ar" ? "rtl" : "ltr"}
              rows={5}
              value={form[`body_${lang}`]}
              onChange={(e) => setForm({ ...form, [`body_${lang}`]: e.target.value })}
            />
            <small className="bc-count">
              {(form[`body_${lang}`] || "").length} {t("broadcast.chars", { defaultValue: "characters" })}
            </small>
          </label>
          <div className="bc-row">
            <label className="bc-label">
              {t("broadcast.category", { defaultValue: "Category" })}
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {categories.map((c) => (
                  <option key={c.key} value={c.key}>
                    {t(`broadcast.categories.${c.key}`, { defaultValue: c.label })}
                  </option>
                ))}
              </select>
            </label>
            <label className="bc-label">
              {t("broadcast.priority", { defaultValue: "Priority" })}
              <select
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
              >
                {(lookups?.priorities || []).map((p) => (
                  <option key={p.key} value={p.key}>
                    {t(`broadcast.priorities.${p.key}`, { defaultValue: p.label })}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {section === "updates" || form.category === "app_update" ? (
            <div className="bc-row">
              <label className="bc-label">
                {t("broadcast.targetApp", { defaultValue: "Target application" })}
                <select
                  value={form.targetAppForUpdate}
                  onChange={(e) => {
                    const app = e.target.value;
                    const versions = lookups?.latest_app_versions || {};
                    setForm({
                      ...form,
                      targetAppForUpdate: app,
                      announcedVersion: versions[app] || form.announcedVersion,
                    });
                  }}
                >
                  <option value="">—</option>
                  <option value="rider">YALA Rider</option>
                  <option value="driver">YALA Driver</option>
                  <option value="delivery">YALA Delivery</option>
                </select>
              </label>
              <label className="bc-label">
                {t("broadcast.announcedVersion", { defaultValue: "Announced version" })}
                <input
                  value={form.announcedVersion}
                  onChange={(e) => setForm({ ...form, announcedVersion: e.target.value })}
                  placeholder="1.4.2"
                />
                {latestVersion && form.announcedVersion && form.announcedVersion !== latestVersion ? (
                  <small className="bc-warn">
                    {t("broadcast.versionMismatch", {
                      latest: latestVersion,
                      defaultValue: "Latest published version is {{latest}}",
                    })}
                  </small>
                ) : null}
              </label>
            </div>
          ) : null}
          <div className="bc-row">
            <label className="bc-label">
              {t("broadcast.actionLabel", { defaultValue: "Action button label (optional)" })}
              <input
                value={form.actionLabel}
                maxLength={80}
                onChange={(e) => setForm({ ...form, actionLabel: e.target.value })}
              />
            </label>
            <label className="bc-label">
              {t("broadcast.actionUrl", { defaultValue: "Approved destination link (optional)" })}
              <input
                value={form.actionUrl}
                onChange={(e) => setForm({ ...form, actionUrl: e.target.value })}
                placeholder="https://…"
              />
            </label>
          </div>
          <label className="bc-label">
            {t("broadcast.image", { defaultValue: "Optional image" })}
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setImageFile(e.target.files?.[0] || null)}
            />
          </label>
          {templates.length ? (
            <label className="bc-label">
              {t("broadcast.useTemplate", { defaultValue: "Use a message template" })}
              <select defaultValue="" onChange={(e) => {
                const tpl = templates.find((x) => String(x.id) === e.target.value);
                if (tpl) applyTemplate(tpl);
              }}>
                <option value="">—</option>
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>{tpl.name}</option>
                ))}
              </select>
            </label>
          ) : null}
        </div>

        <div className="bc-card">
          <h4>{t("broadcast.recipients", { defaultValue: "Recipients" })}</h4>
          <p className="bc-hint">
            {t("broadcast.recipientsHint", {
              defaultValue: "Select one or more recipient groups — users matching several groups receive the notification only once.",
            })}
          </p>
          <Toggle
            list={groups}
            value={form.groups}
            onChange={(v) => setForm({ ...form, groups: v })}
            render={(g) => t(`broadcast.groups.${g.key}`, { defaultValue: g.label })}
          />
          <label className="bc-label">
            {t("broadcast.cities", { defaultValue: "Specific cities" })}
            <div className="bc-checkrow">
              {(lookups?.cities || []).map((city) => (
                <button
                  key={city}
                  type="button"
                  className={`bc-chipbtn${form.cities.includes(city) ? " is-active" : ""}`}
                  onClick={() =>
                    setForm({
                      ...form,
                      cities: form.cities.includes(city)
                        ? form.cities.filter((c) => c !== city)
                        : [...form.cities, city],
                    })
                  }
                >
                  {city}
                </button>
              ))}
            </div>
          </label>
          <div className="bc-row">
            <label className="bc-label">
              {t("broadcast.platforms", { defaultValue: "Platforms" })}
              <Toggle
                list={["android", "ios"]}
                value={form.platforms}
                onChange={(v) => setForm({ ...form, platforms: v })}
              />
            </label>
            <label className="bc-label">
              {t("broadcast.appVersions", { defaultValue: "Specific application versions" })}
              <input
                value={form.appVersions.join(", ")}
                onChange={(e) =>
                  setForm({
                    ...form,
                    appVersions: e.target.value.split(",").map((v) => v.trim()).filter(Boolean),
                  })
                }
                placeholder="1.4.0, 1.4.1"
              />
            </label>
          </div>
          <label className="bc-label">
            {t("broadcast.individualUsers", { defaultValue: "Selected individual users" })}
            <input
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
              placeholder={t("broadcast.searchUsers", { defaultValue: "Search by name, email or phone…" })}
            />
          </label>
          {userResults.length ? (
            <div className="bc-userresults">
              {userResults.map((u) => (
                <button key={u.id} type="button" className="bc-userresult" onClick={() => addUser(u)}>
                  <strong>{u.name}</strong>
                  <small>{u.email} · {u.user_type}{u.city ? ` · ${u.city}` : ""}</small>
                </button>
              ))}
            </div>
          ) : null}
          {form.selectedUsers.length ? (
            <div className="bc-checkrow">
              {form.selectedUsers.map((u) => (
                <span key={u.id} className="bc-chip">
                  {u.name}
                  <button
                    type="button"
                    className="bc-chip__x"
                    onClick={() =>
                      setForm({
                        ...form,
                        userIds: form.userIds.filter((id) => id !== u.id),
                        selectedUsers: form.selectedUsers.filter((x) => x.id !== u.id),
                      })
                    }
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : null}
        </div>

        <div className="bc-card">
          <h4>{t("broadcast.channels", { defaultValue: "Delivery channels" })}</h4>
          <Toggle
            list={["push", "in_app", "email", "sms"]}
            value={form.channels}
            onChange={(v) => setForm({ ...form, channels: v })}
            render={(ch) => t(`broadcast.channelsList.${ch}`, { defaultValue: ch })}
          />
          {form.channels.includes("sms") ? (
            <label className="bc-checkline">
              <input
                type="checkbox"
                checked={form.smsApproved}
                disabled={!capabilities.can_send}
                onChange={(e) => setForm({ ...form, smsApproved: e.target.checked })}
              />
              {t("broadcast.smsApproval", {
                defaultValue: "I authorize this SMS campaign (paid channel — CEO approval required)",
              })}
            </label>
          ) : null}
          <label className="bc-checkline">
            <input
              type="checkbox"
              checked={form.isTest}
              onChange={(e) => setForm({ ...form, isTest: e.target.checked })}
            />
            {t("broadcast.testOnly", { defaultValue: "Send test notification (reaches only my account)" })}
          </label>
        </div>

        {error ? <p className="bc-error">{error}</p> : null}
        <div className="bc-actions">
          <button type="button" className="bc-btn" disabled={busy} onClick={saveDraft}>
            {t("broadcast.saveDraft", { defaultValue: "Save as draft" })}
          </button>
          <button
            type="button"
            className={`bc-btn bc-btn--primary${isEmergency ? " bc-btn--red" : ""}`}
            disabled={
              busy ||
              !capabilities.can_send ||
              (isEmergency && !capabilities.can_emergency) ||
              (!form.title_en && !form.title_fr && !form.title_ar)
            }
            title={!capabilities.can_send ? t("broadcast.sendDenied", { defaultValue: "Sending is restricted to the CEO and authorized administrators" }) : undefined}
            onClick={requestSend}
          >
            {form.isTest
              ? t("broadcast.sendTest", { defaultValue: "Send test notification" })
              : isEmergency
                ? t("broadcast.sendEmergency", { defaultValue: "Send emergency alert" })
                : t("broadcast.send", { defaultValue: "Review and send" })}
          </button>
        </div>
      </div>

      <div className="bc-compose__preview">
        <h4>{t("broadcast.preview", { defaultValue: "Notification preview" })}</h4>
        <div className={`bc-phone${isEmergency ? " bc-phone--emergency" : ""}`}>
          <div className="bc-phone__notif" dir={lang === "ar" ? "rtl" : "ltr"}>
            <div className="bc-phone__head">
              <span className="bc-phone__app">YALA{form.targetAppForUpdate ? ` ${form.targetAppForUpdate}` : ""}</span>
              <span className="bc-phone__time">{t("broadcast.now", { defaultValue: "now" })}</span>
            </div>
            <strong className="bc-phone__title">{title || t("broadcast.titlePlaceholder", { defaultValue: "Message title" })}</strong>
            <p className="bc-phone__body">{body || t("broadcast.bodyPlaceholder", { defaultValue: "Message body preview…" })}</p>
            {imageFile ? (
              <img className="bc-phone__img" src={URL.createObjectURL(imageFile)} alt="" />
            ) : null}
            {form.actionLabel && form.actionUrl ? (
              <button type="button" className="bc-phone__action">{form.actionLabel}</button>
            ) : null}
          </div>
        </div>
        <dl className="bc-facts">
          <div><dt>{t("broadcast.category")}</dt><dd>{categoryLabel(form.category)}</dd></div>
          <div><dt>{t("broadcast.channels")}</dt><dd>{form.channels.join(" · ") || "—"}</dd></div>
          <div><dt>{t("broadcast.recipientGroups", { defaultValue: "Recipient groups" })}</dt><dd>{form.groups.length || "—"}</dd></div>
          <div><dt>{t("broadcast.cities")}</dt><dd>{form.cities.join(", ") || t("broadcast.allCities", { defaultValue: "All cities" })}</dd></div>
        </dl>
      </div>
    </div>
  );

  return (
    <div className="bc-root">
      {toast ? <div className="bc-toast">{toast}</div> : null}

      {section === "dashboard" ? (
        <section className="bc-panel">
          <h3>{t("broadcast.nav.dashboard", { defaultValue: "Notifications Dashboard" })}</h3>
          <div className="bc-kpis">
            {[
              ["broadcasts", t("broadcast.kpiBroadcasts", { defaultValue: "Total broadcasts" })],
              ["scheduled", t("broadcast.kpiScheduled", { defaultValue: "Scheduled" })],
              ["recipients_targeted", t("broadcast.kpiTargeted", { defaultValue: "Targeted recipients" })],
              ["submitted", t("broadcast.kpiSubmitted", { defaultValue: "Submitted to provider" })],
              ["failed", t("broadcast.kpiFailed", { defaultValue: "Failed" })],
              ["read", t("broadcast.kpiRead", { defaultValue: "Read (confirmed)" })],
            ].map(([key, label]) => (
              <div key={key} className="bc-kpi">
                <small>{label}</small>
                <strong>{dashboard?.totals?.[key] ?? "—"}</strong>
              </div>
            ))}
          </div>
          <h4>{t("broadcast.recent", { defaultValue: "Recent broadcasts" })}</h4>
          <BroadcastTable
            items={dashboard?.recent || broadcasts.slice(0, 10)}
            t={t}
            chips={STATUS_CHIPS}
            onReport={openReport}
            onCancel={cancelOne}
          />
        </section>
      ) : null}

      {section === "create" || section === "emergency" || section === "updates" ? (
        <section className="bc-panel">
          <h3>
            {t(`broadcast.nav.${section}`, { defaultValue: "Create Broadcast" })}
            {section === "emergency" ? <span className="bc-emg">{t("broadcast.emergencyBadge", { defaultValue: " — high-priority alert" })}</span> : null}
          </h3>
          {composer}
        </section>
      ) : null}

      {section === "scheduled" ? (
        <section className="bc-panel">
          <h3>{t("broadcast.nav.scheduled", { defaultValue: "Scheduled Messages" })}</h3>
          <BroadcastTable
            items={broadcasts.filter((b) => b.status === "scheduled")}
            t={t}
            chips={STATUS_CHIPS}
            onReport={openReport}
            onEdit={loadForEdit}
            onCancel={cancelOne}
          />
        </section>
      ) : null}

      {section === "templates" ? (
        <section className="bc-panel">
          <h3>{t("broadcast.nav.templates", { defaultValue: "Message Templates" })}</h3>
          <div className="bc-tplgrid">
            {templates.map((tpl) => (
              <div key={tpl.id} className="bc-tplcard">
                <span className="bc-card__cat">{categoryLabel(tpl.category)}</span>
                <strong>{tpl.name}</strong>
                <small>{tpl.title_en}</small>
                <div className="bc-card__actions">
                  <a
                    className="bc-btn bc-btn--small bc-btn--primary"
                    href="/admin/broadcast/create"
                    onClick={() => {
                      sessionStorage.setItem("bc-tpl", JSON.stringify(tpl));
                    }}
                  >
                    {t("broadcast.useTemplate", { defaultValue: "Use" })}
                  </a>
                  <button
                    type="button"
                    className="bc-btn bc-btn--small"
                    onClick={async () => {
                      await deleteBroadcastTemplate(tpl.id);
                      reload();
                    }}
                  >
                    {t("broadcast.delete", { defaultValue: "Delete" })}
                  </button>
                </div>
              </div>
            ))}
          </div>
          <h4>{t("broadcast.newTemplate", { defaultValue: "New template" })}</h4>
          <div className="bc-form">
            <div className="bc-row">
              <label className="bc-label">Key<input value={tplForm.key} onChange={(e) => setTplForm({ ...tplForm, key: e.target.value })} /></label>
              <label className="bc-label">{t("broadcast.templateName", { defaultValue: "Name" })}<input value={tplForm.name} onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })} /></label>
              <label className="bc-label">{t("broadcast.category")}
                <select value={tplForm.category} onChange={(e) => setTplForm({ ...tplForm, category: e.target.value })}>
                  {categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                </select>
              </label>
            </div>
            {LANGS.map((l) => (
              <div className="bc-row" key={l}>
                <label className="bc-label">Title ({l.toUpperCase()})<input dir={l === "ar" ? "rtl" : "ltr"} value={tplForm[`title_${l}`]} onChange={(e) => setTplForm({ ...tplForm, [`title_${l}`]: e.target.value })} /></label>
                <label className="bc-label">Body ({l.toUpperCase()})<input dir={l === "ar" ? "rtl" : "ltr"} value={tplForm[`body_${l}`]} onChange={(e) => setTplForm({ ...tplForm, [`body_${l}`]: e.target.value })} /></label>
              </div>
            ))}
            <button
              type="button"
              className="bc-btn bc-btn--primary"
              onClick={async () => {
                try {
                  await createBroadcastTemplate(tplForm);
                  setTplForm({ key: "", name: "", category: "general", title_en: "", title_fr: "", title_ar: "", body_en: "", body_fr: "", body_ar: "" });
                  reload();
                } catch (err) {
                  setError(apiErrorMessage(err, { resource: "Broadcast" }));
                }
              }}
            >
              {t("broadcast.saveTemplate", { defaultValue: "Save template" })}
            </button>
          </div>
        </section>
      ) : null}

      {section === "history" ? (
        <section className="bc-panel">
          <h3>{t("broadcast.nav.history", { defaultValue: "Message History" })}</h3>
          <BroadcastTable
            items={broadcasts}
            t={t}
            chips={STATUS_CHIPS}
            onReport={openReport}
            onEdit={loadForEdit}
            onCancel={cancelOne}
          />
        </section>
      ) : null}

      {section === "reports" ? (
        <section className="bc-panel">
          <h3>{t("broadcast.nav.reports", { defaultValue: "Delivery Reports" })}</h3>
          <label className="bc-label bc-label--wide">
            {t("broadcast.pickBroadcast", { defaultValue: "Broadcast" })}
            <select value={reportId} onChange={(e) => openReport(e.target.value)}>
              <option value="">—</option>
              {broadcasts.map((b) => (
                <option key={b.id} value={b.id}>{b.reference} — {b.title_en}</option>
              ))}
            </select>
          </label>
          {report ? (
            <>
              <div className="bc-kpis">
                {[
                  ["recipients", t("broadcast.kpiTargeted")],
                  ["submitted", t("broadcast.kpiSubmitted")],
                  ["failed", t("broadcast.kpiFailed")],
                  ["skipped", t("broadcast.kpiSkipped", { defaultValue: "Skipped (opt-out / unreachable)" })],
                  ["pending", t("broadcast.kpiPending", { defaultValue: "Pending" })],
                  ["read", t("broadcast.kpiRead")],
                  ["unread", t("broadcast.kpiUnread", { defaultValue: "Unread" })],
                ].map(([key, label]) => (
                  <div key={key} className="bc-kpi">
                    <small>{label}</small>
                    <strong>{report.broadcast.stats?.[key] ?? 0}</strong>
                  </div>
                ))}
              </div>
              <div className="bc-tablewrap">
                <table className="bc-table">
                  <thead>
                    <tr>
                      <th>{t("broadcast.colUser", { defaultValue: "Recipient" })}</th>
                      <th>{t("broadcast.colStatus", { defaultValue: "Status" })}</th>
                      <th>{t("broadcast.colChannels", { defaultValue: "Channels" })}</th>
                      <th>{t("broadcast.colSubmitted", { defaultValue: "Submitted" })}</th>
                      <th>{t("broadcast.colRead", { defaultValue: "Read" })}</th>
                      <th>{t("broadcast.colError", { defaultValue: "Error" })}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.recipients.map((r) => (
                      <tr key={r.id}>
                        <td>{r.user_name}<br /><small>{r.user_email}</small></td>
                        <td><span className={`bc-chip ${STATUS_CHIPS[r.status] || "bc-chip--muted"}`}>{r.status}</span></td>
                        <td>{(r.channels_attempted || []).join(", ") || "—"}</td>
                        <td>{r.submitted_at ? String(r.submitted_at).slice(0, 16).replace("T", " ") : "—"}</td>
                        <td>{r.read_at ? String(r.read_at).slice(0, 16).replace("T", " ") : "—"}</td>
                        <td className="bc-err">{r.provider_error || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </section>
      ) : null}

      {confirm ? (
        <div className="bc-modal" role="dialog" aria-modal="true">
          <div className="bc-modal__box">
            <h4>{t("broadcast.confirmTitle", { defaultValue: "Confirm broadcast" })}</h4>
            <dl className="bc-facts">
              <div><dt>{t("broadcast.title")}</dt><dd>{confirm.preview.title_en}</dd></div>
              <div><dt>{t("broadcast.category")}</dt><dd>{categoryLabel(confirm.preview.category)}</dd></div>
              <div><dt>{t("broadcast.channels")}</dt><dd>{(confirm.preview.channels || []).join(", ")}</dd></div>
              <div><dt>{t("broadcast.recipientGroups")}</dt>
                <dd>
                  {(confirm.preview.groups || []).map((g) => `${g.label} (${g.count})`).join(" · ") || "—"}
                  {confirm.preview.skipped_opt_out ? ` — ${confirm.preview.skipped_opt_out} opt-out` : ""}
                </dd>
              </div>
              <div><dt>{t("broadcast.estimated", { defaultValue: "Estimated recipients" })}</dt><dd><strong>{confirm.preview.total}</strong></dd></div>
            </dl>
            <div className="bc-row">
              <label className="bc-label bc-label--wide">
                {t("broadcast.scheduleFor", { defaultValue: "Schedule for (Nouakchott time)" })}
                <input type="datetime-local" value={scheduleFor} onChange={(e) => setScheduleFor(e.target.value)} />
              </label>
            </div>
            <div className="bc-actions">
              <button type="button" className="bc-btn" onClick={() => setConfirm(null)}>
                {t("broadcast.cancel", { defaultValue: "Cancel" })}
              </button>
              <button
                type="button"
                className="bc-btn"
                disabled={busy || !scheduleFor}
                onClick={confirmSchedule}
              >
                {t("broadcast.schedule", { defaultValue: "Schedule" })}
              </button>
              <button
                type="button"
                className={`bc-btn bc-btn--primary${isEmergency ? " bc-btn--red" : ""}`}
                disabled={busy}
                onClick={confirmSend}
              >
                {t("broadcast.sendNow", { defaultValue: "Send now" })}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function BroadcastTable({ items, t, chips, onReport, onEdit, onCancel }) {
  if (!items?.length) {
    return <p className="bc-hint">{t("broadcast.empty", { defaultValue: "No broadcasts yet." })}</p>;
  }
  return (
    <div className="bc-tablewrap">
      <table className="bc-table">
        <thead>
          <tr>
            <th>{t("broadcast.colRef", { defaultValue: "Reference" })}</th>
            <th>{t("broadcast.title")}</th>
            <th>{t("broadcast.category")}</th>
            <th>{t("broadcast.colStatus", { defaultValue: "Status" })}</th>
            <th>{t("broadcast.colSent", { defaultValue: "Sent" })}</th>
            <th>{t("broadcast.kpiSubmitted")}</th>
            <th>{t("broadcast.kpiFailed")}</th>
            <th>{t("broadcast.kpiRead")}</th>
            <th>{t("broadcast.actions", { defaultValue: "Actions" })}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((b) => (
            <tr key={b.id} className={b.category === "emergency" ? "bc-row--emg" : ""}>
              <td><code>{b.reference}</code></td>
              <td>{b.title_en || b.title_fr || "—"}</td>
              <td>{t(`broadcast.categories.${b.category}`, { defaultValue: b.category })}</td>
              <td><span className={`bc-chip ${chips[b.status] || "bc-chip--muted"}`}>{b.status}</span></td>
              <td>{b.sent_at ? String(b.sent_at).slice(0, 16).replace("T", " ") : (b.scheduled_at ? `⏰ ${String(b.scheduled_at).slice(0, 16).replace("T", " ")}` : "—")}</td>
              <td>{b.stats?.submitted ?? 0}</td>
              <td>{b.stats?.failed ?? 0}</td>
              <td>{b.stats?.read ?? 0}</td>
              <td>
                <span className="bc-rowactions">
                  <button type="button" className="bc-btn bc-btn--small" onClick={() => onReport(b.id)}>
                    {t("broadcast.report", { defaultValue: "Report" })}
                  </button>
                  {onEdit && (b.status === "draft" || b.status === "scheduled") ? (
                    <button type="button" className="bc-btn bc-btn--small" onClick={() => onEdit(b.id)}>
                      {t("broadcast.edit", { defaultValue: "Edit" })}
                    </button>
                  ) : null}
                  {onCancel && (b.status === "draft" || b.status === "scheduled" || b.status === "sending") ? (
                    <button type="button" className="bc-btn bc-btn--small bc-btn--danger" onClick={() => onCancel(b.id)}>
                      {t("broadcast.cancel", { defaultValue: "Cancel" })}
                    </button>
                  ) : null}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

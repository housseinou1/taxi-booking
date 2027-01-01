import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { StatusChip, useToast } from "../components/library";
import { useOptionalPermissions } from "../permissions/PermissionContext";
import { fetchAppUpdates, updateAppRelease } from "./systemAdminApi";
import "../finance/FinanceDashboard.css";
import { tr } from "../../i18nText";

const APP_LABELS = { rider: "YALA Rider", driver: "YALA Driver", delivery: "YALA Delivery" };
const PLATFORM_LABELS = { android: "Android", ios: "iOS" };
const SEVERITY_LABELS = { normal: "Optional", important: "Recommended", critical: "Mandatory" };

const EMPTY_FORM = {
  latest_version: "",
  latest_build: "",
  min_version: "",
  severity: "normal",
  release_date: "",
  store_url: "",
  notes: { en: "", fr: "", ar: "" },
};

export default function AppUpdateManagement() {
  const { i18n } = useTranslation();
  const isArabic = String(i18n.language || "").toLowerCase().startsWith("ar");
  const permissions = useOptionalPermissions();
  const isCeo = permissions?.permissions?.role === "ceo" || permissions?.canAction?.("users.delete");
  const { push } = useToast();
  const [rows, setRows] = useState([]);
  const [severities, setSeverities] = useState(["normal", "important", "critical"]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null); // {app, platform}
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const payload = await fetchAppUpdates();
      setRows(payload.rows || []);
      if (payload.severities?.length) setSeverities(payload.severities);
    } catch (err) {
      setError(err?.response?.data?.detail || err.message || tr("ui.could_not_load_app_update_matrix", "Could not load app update matrix."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openEditor = (row) => {
    const src = row.override || {};
    const resolved = row.resolved || {};
    setEditing({ app: row.app, platform: row.platform });
    setForm({
      latest_version: src.latest_version || resolved.latest_version || "",
      latest_build: src.latest_build ?? resolved.latest_build ?? "",
      min_version: src.min_version || resolved.min_version || "",
      severity: src.severity || resolved.severity || "normal",
      release_date: src.release_date || row.release_date || "",
      store_url: src.store_url || row.store_url || "",
      notes: {
        en: (src.notes || resolved.notes || {}).en || "",
        fr: (src.notes || resolved.notes || {}).fr || "",
        ar: (src.notes || resolved.notes || {}).ar || "",
      },
    });
    setError("");
  };

  const submit = async () => {
    if (!editing) return;
    if (form.severity === "critical" && !isCeo) {
      setError("CEO authorization is required to activate a mandatory update.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await updateAppRelease({
        app: editing.app,
        platform: editing.platform,
        latest_version: form.latest_version,
        latest_build: form.latest_build === "" ? undefined : Number(form.latest_build),
        min_version: form.min_version,
        severity: form.severity,
        release_date: form.release_date,
        store_url: form.store_url,
        notes: form.notes,
      });
      push({ tone: "success", title: "Release updated", message: `${APP_LABELS[editing.app]} (${PLATFORM_LABELS[editing.platform]})` });
      setEditing(null);
      await load();
    } catch (err) {
      setError(err?.response?.data?.detail || err.message || tr("ui.could_not_save_release_settings", "Could not save release settings."));
    } finally {
      setBusy(false);
    }
  };

  const setField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
  const setNote = (lang, value) =>
    setForm((prev) => ({ ...prev, notes: { ...prev.notes, [lang]: value } }));

  return (
    <section className="fin-dash__panel" dir={isArabic ? "rtl" : "ltr"}>
      <header>
        <h3>Application Update Management</h3>
        <p>
          Published store versions for all six YALA applications. These values drive the
          in-app update prompt (<code>/api/health/app-version/</code>). Only publish versions that
          are already live on the store — mandatory updates require CEO authorization.
        </p>
      </header>

      {error ? <p className="fin-dash__error">{error}</p> : null}
      {loading && rows.length === 0 ? <p>Loading release matrix…</p> : null}

      <div className="fin-dash__table-wrap">
        <table className="fin-dash__table">
          <thead>
            <tr>
              <th>Application</th>
              <th>Platform</th>
              <th>Published Version</th>
              <th>Build</th>
              <th>Min Supported</th>
              <th>Release Date</th>
              <th>Update Live</th>
              <th>Mode</th>
              <th>Store URL</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const resolved = row.resolved || {};
              const overridden = Boolean(
                row.override && (row.override.latest_version || row.override.severity || row.override.min_version)
              );
              return (
                <tr key={`${row.app}-${row.platform}`}>
                  <td>{APP_LABELS[row.app] || row.app}</td>
                  <td>{PLATFORM_LABELS[row.platform] || row.platform}</td>
                  <td>
                    {resolved.latest_version || "—"}
                    {overridden ? <small> (override)</small> : null}
                  </td>
                  <td>{resolved.latest_build || "—"}</td>
                  <td>{resolved.min_version || "—"}</td>
                  <td>{row.release_date || "—"}</td>
                  <td>
                    <StatusChip
                      label={row.update_live ? "Advertising" : "None"}
                      tone={row.update_live ? "success" : "neutral"}
                    />
                  </td>
                  <td>
                    <StatusChip
                      label={SEVERITY_LABELS[resolved.severity] || resolved.severity || "Optional"}
                      tone={row.mandatory ? "danger" : resolved.severity === "important" ? "warning" : "neutral"}
                    />
                  </td>
                  <td>
                    {row.store_url ? (
                      <a href={row.store_url} target="_blank" rel="noreferrer">
                        Open
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>
                    <button type="button" className="admin-lib-btn admin-lib-btn--ghost" onClick={() => openEditor(row)}>
                      Edit
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {editing ? (
        <div className="fin-dash__panel" style={{ marginTop: "1rem" }}>
          <h4>
            Edit {APP_LABELS[editing.app]} — {PLATFORM_LABELS[editing.platform]}
          </h4>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "0.75rem" }}>
            <label>
              Published version
              <input value={form.latest_version} onChange={(e) => setField("latest_version", e.target.value)} placeholder="1.4.3" />
            </label>
            <label>
              Build number
              <input type="number" min="0" value={form.latest_build} onChange={(e) => setField("latest_build", e.target.value)} />
            </label>
            <label>
              Minimum supported
              <input value={form.min_version} onChange={(e) => setField("min_version", e.target.value)} placeholder="1.0.0" />
            </label>
            <label>
              Update mode
              <select value={form.severity} onChange={(e) => setField("severity", e.target.value)}>
                {severities.map((s) => (
                  <option key={s} value={s} disabled={s === "critical" && !isCeo}>
                    {SEVERITY_LABELS[s] || s}
                    {s === "critical" ? " (CEO only)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Release date
              <input type="date" value={form.release_date} onChange={(e) => setField("release_date", e.target.value)} />
            </label>
            <label>
              Store URL
              <input value={form.store_url} onChange={(e) => setField("store_url", e.target.value)} />
            </label>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "0.75rem", marginTop: "0.75rem" }}>
            <label>
              Release notes (English)
              <textarea rows={2} value={form.notes.en} onChange={(e) => setNote("en", e.target.value)} />
            </label>
            <label>
              Release notes (Français)
              <textarea rows={2} value={form.notes.fr} onChange={(e) => setNote("fr", e.target.value)} />
            </label>
            <label>
              ملاحظات الإصدار (العربية)
              <textarea rows={2} dir="rtl" value={form.notes.ar} onChange={(e) => setNote("ar", e.target.value)} />
            </label>
          </div>
          <div style={{ marginTop: "0.75rem", display: "flex", gap: "0.5rem" }}>
            <button type="button" className="admin-lib-btn" disabled={busy} onClick={submit}>
              {busy ? "Saving…" : "Save release"}
            </button>
            <button type="button" className="admin-lib-btn admin-lib-btn--ghost" disabled={busy} onClick={() => setEditing(null)}>
              Cancel
            </button>
          </div>
          <p style={{ marginTop: "0.5rem", fontSize: "0.85rem", opacity: 0.75 }}>
            To stop advertising an update, set the published version equal to the minimum supported
            version. Changes are audited and take effect within about a minute.
          </p>
        </div>
      ) : null}
    </section>
  );
}

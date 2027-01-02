import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { AlertBanner, StatusChip } from "../components/library";
import { useOptionalPermissions } from "../permissions/PermissionContext";
import {
  bulkArchivePending,
  getAccountHistory,
  getRegistrationArchives,
  permanentlyDeleteRegistration,
  restoreRegistration,
} from "./accountLifecycleApi";
import { tr } from "../../i18nText";
import "./accountLifecycle.css";

const EMPTY = {
  search: "",
  city: "",
  reason: "",
  administrator: "",
  archived_from: "",
  archived_to: "",
};

const DOMAIN_TITLES = {
  driver: ["Archived Drivers", "Chauffeurs archivés", "السائقون المؤرشفون"],
  rider: ["Archived Riders", "Clients archivés", "العملاء المؤرشفون"],
  courier: ["Archived Delivery Couriers", "Coursiers archivés", "مناديب التوصيل المؤرشفون"],
};

export default function RegistrationArchivesPage({ domain }) {
  const { i18n } = useTranslation();
  const isArabic = String(i18n.language || "").toLowerCase().startsWith("ar");
  const permissions = useOptionalPermissions();
  const isCeo =
    permissions?.permissions?.role === "ceo" || permissions?.canAction?.("users.delete");

  const [filters, setFilters] = useState(EMPTY);
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(new Set());
  const [dialog, setDialog] = useState(null); // {mode, row}
  const [form, setForm] = useState({});
  const [history, setHistory] = useState(null);
  const [busy, setBusy] = useState(false);

  const title = (DOMAIN_TITLES[domain] || DOMAIN_TITLES.rider)[isArabic ? 2 : 0];

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const payload = await getRegistrationArchives(domain, filters);
      setRows(payload.results || []);
      setSelected(new Set());
    } catch (err) {
      setError(err.message || tr("ui.could_not_load_archives", "Could not load archives."));
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [domain, filters]);

  useEffect(() => {
    load();
  }, [load]);

  const activeRows = useMemo(() => rows.filter((r) => r.is_active), [rows]);
  const allSelected =
    activeRows.length > 0 && activeRows.every((r) => selected.has(r.id));

  const setField = (key, value) => setFilters((prev) => ({ ...prev, [key]: value }));
  const toggleRow = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  const toggleAll = () =>
    setSelected(allSelected ? new Set() : new Set(activeRows.map((r) => r.id)));

  const openDialog = async (mode, row = null) => {
    setForm({ reason: "", password: "", confirmation: "" });
    setError("");
    setHistory(null);
    setDialog({ mode, row });
    if (mode === "history" && row) {
      try {
        const payload = await getAccountHistory(row.user_id);
        setHistory(payload.results || []);
      } catch (err) {
        setHistory([]);
        setError(err.message);
      }
    }
  };

  const reasonRequired = ["delete", "bulk_delete", "bulk_archive"].includes(dialogMode);
  const reasonValid = !reasonRequired || (form.reason || "").trim().length >= 5;
  const isDeleteMode = dialogMode === "delete" || dialogMode === "bulk_delete";
  const passwordValid = !isDeleteMode || (form.password || "").length > 0;
  const confirmationValid =
    !isDeleteMode ||
    (form.confirmation || "").trim().toUpperCase() === "PERMANENTLY DELETE";
  const canSubmit = reasonValid && passwordValid && confirmationValid;

  const localizeError = (message) => {
    const map = {
      "A reason of at least 5 characters is required.": tr(
        "ui.error_reason_min_length",
        "A reason of at least 5 characters is required."
      ),
      "Type PERMANENTLY DELETE to confirm.": tr(
        "ui.error_type_permanently_delete",
        "Type PERMANENTLY DELETE to confirm."
      ),
      "Strong authentication failed. Confirm your administrator password.": tr(
        "ui.error_strong_auth_failed",
        "Strong authentication failed. Confirm your administrator password."
      ),
      "Permanent deletion requires CEO authorization.": tr(
        "ui.error_ceo_required",
        "Permanent deletion requires CEO authorization."
      ),
      "You cannot change your own account.": tr(
        "ui.error_cannot_change_own_account",
        "You cannot change your own account."
      ),
    };
    return map[message] || message;
  };

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      if (dialog.mode === "restore") {
        await restoreRegistration(dialog.row.id, { reason: form.reason });
        setNotice(tr("ui.registration_restored_to_pending", "Registration restored to pending review."));
      } else if (dialog.mode === "delete") {
        await permanentlyDeleteRegistration(dialog.row.id, {
          reason: form.reason,
          password: form.password,
          confirmation: form.confirmation,
        });
        setNotice(tr("ui.registration_permanently_deleted", "Registration permanently deleted."));
      } else if (dialog.mode === "bulk_restore") {
        const targets = rows.filter((r) => selected.has(r.id));
        for (const row of targets) {
          await restoreRegistration(row.id, { reason: form.reason });
        }
        setNotice(
          tr("ui.registrations_restored", "{count} registration(s) restored to pending.").replace(
            "{count}",
            String(targets.length)
          )
        );
      } else if (dialog.mode === "bulk_delete") {
        const targets = rows.filter((r) => selected.has(r.id));
        let deleted = 0;
        const failed = [];
        for (const row of targets) {
          try {
            await permanentlyDeleteRegistration(row.id, {
              reason: form.reason,
              password: form.password,
              confirmation: form.confirmation,
            });
            deleted += 1;
          } catch (err) {
            failed.push(`${row.name || row.email}: ${localizeError(err.message)}`);
          }
        }
        setNotice(
          tr("ui.registrations_deleted", "{count} registration(s) permanently deleted.").replace(
            "{count}",
            String(deleted)
          )
        );
        if (failed.length) {
          setError(
            tr("ui.registrations_delete_failed", "{count} deletion(s) failed: {details}")
              .replace("{count}", String(failed.length))
              .replace("{details}", failed.join(" · "))
          );
        }
        setDialog(null);
        setBusy(false);
        await load();
        return;
      } else if (dialog.mode === "bulk_archive") {
        const result = await bulkArchivePending(domain, {
          reason: form.reason,
          notes: form.notes || "",
        });
        setNotice(
          tr("ui.pending_registrations_archived", "{count} pending registration(s) archived.").replace(
            "{count}",
            String(result.archived || 0)
          ) +
            (result.skipped?.length
              ? ` ${tr("ui.skipped", "Skipped")}: ${result.skipped.length}`
              : "")
        );
      }
      setDialog(null);
      await load();
    } catch (err) {
      setError(err.message || tr("ui.the_action_failed", "The action failed."));
    } finally {
      setBusy(false);
    }
  };

  const fmt = (v) => (v ? new Date(v).toLocaleString() : "—");
  const dialogMode = dialog?.mode;

  return (
    <section className="account-archives" dir={isArabic ? "rtl" : "ltr"}>
      <header>
        <p>YALA TECHNOLOGIES – MAURITANIA SUARL</p>
        <h2>{title}</h2>
        <p>
          {tr("ui.total_archived", "Total archived")}: {activeRows.length}
          {rows.length !== activeRows.length ? ` (${rows.length} ${tr("ui.entries", "entries")})` : ""}
        </p>
      </header>

      {error && !dialog ? <AlertBanner tone="danger">{error}</AlertBanner> : null}
      {notice ? <AlertBanner tone="success">{notice}</AlertBanner> : null}

      <div className="account-archives__filters">
        <label>
          {tr("ui.search_name_email_phone", "Search name, email or phone")}
          <input value={filters.search} onChange={(e) => setField("search", e.target.value)} />
        </label>
        <label>
          {tr("ui.filter_city", "City")}
          <input value={filters.city} onChange={(e) => setField("city", e.target.value)} />
        </label>
        <label>
          {tr("ui.archive_reason", "Archive reason")}
          <input value={filters.reason} onChange={(e) => setField("reason", e.target.value)} />
        </label>
        <label>
          {tr("ui.administrator", "Administrator")}
          <input value={filters.administrator} onChange={(e) => setField("administrator", e.target.value)} />
        </label>
        <label>
          {tr("ui.archived_from", "Archived from")}
          <input type="date" value={filters.archived_from} onChange={(e) => setField("archived_from", e.target.value)} />
        </label>
        <label>
          {tr("ui.archived_to", "Archived to")}
          <input type="date" value={filters.archived_to} onChange={(e) => setField("archived_to", e.target.value)} />
        </label>
      </div>

      <div className="account-archives__toolbar" style={{ display: "flex", gap: 8, margin: "8px 0", flexWrap: "wrap" }}>
        <button
          type="button"
          className="admin-lib-btn"
          onClick={() => openDialog("bulk_archive")}
        >
          {tr("ui.archive_all_pending", "Archive all pending registrations")}
        </button>
        {selected.size > 0 ? (
          <>
            <button
              type="button"
              className="admin-lib-btn"
              onClick={() => openDialog("bulk_restore")}
            >
              {tr("ui.restore_selected", "Restore selected")} ({selected.size})
            </button>
            {isCeo ? (
              <button
                type="button"
                className="admin-lib-btn admin-lib-btn--danger"
                onClick={() => openDialog("bulk_delete")}
              >
                {tr("ui.delete_selected", "Delete selected")} ({selected.size})
              </button>
            ) : null}
          </>
        ) : null}
      </div>

      <div className="account-archives__table">
        <table>
          <thead>
            <tr>
              <th>
                <input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label={tr("ui.select_all", "Select all")} />
              </th>
              <th>{tr("ui.name", "Name")}</th>
              <th>{tr("ui.email", "Email")}</th>
              <th>{tr("ui.phone", "Phone")}</th>
              <th>{tr("ui.city", "City")}</th>
              <th>{tr("ui.prior_status", "Prior status")}</th>
              <th>{tr("ui.archived", "Archived")}</th>
              <th>{tr("ui.archive_reason", "Archive reason")}</th>
              <th>{tr("ui.administrator", "Administrator")}</th>
              <th>{tr("ui.actions", "Actions")}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={10}>{tr("ui.loading", "Loading…")}</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={10}>{tr("ui.no_archived_registrations", "No archived registrations match these filters.")}</td></tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} style={row.is_active ? undefined : { opacity: 0.55 }}>
                  <td>
                    {row.is_active ? (
                      <input type="checkbox" checked={selected.has(row.id)} onChange={() => toggleRow(row.id)} />
                    ) : null}
                  </td>
                  <td>{row.name}</td>
                  <td>{row.email}</td>
                  <td>{row.phone_number || "—"}</td>
                  <td>{row.city || "—"}</td>
                  <td>
                    <StatusChip
                      label={row.is_active ? `${row.previous_status} → ${tr("ui.archived", "Archived")}` : row.deleted_at ? tr("ui.deleted", "Deleted") : tr("ui.restored", "Restored")}
                      tone={row.is_active ? "warning" : "neutral"}
                    />
                  </td>
                  <td>{fmt(row.archived_at)}</td>
                  <td>{row.reason || "—"}</td>
                  <td>{row.archived_by || "—"}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {row.is_active ? (
                      <>
                        <button type="button" className="admin-lib-btn admin-lib-btn--ghost" onClick={() => openDialog("restore", row)}>
                          {tr("ui.restore_account", "Restore Account")}
                        </button>{" "}
                        {isCeo ? (
                          <button type="button" className="admin-lib-btn admin-lib-btn--danger" onClick={() => openDialog("delete", row)}>
                            {tr("ui.permanently_delete", "Permanently Delete")}
                          </button>
                        ) : null}{" "}
                      </>
                    ) : null}
                    <button type="button" className="admin-lib-btn admin-lib-btn--ghost" onClick={() => openDialog("history", row)}>
                      {tr("ui.history", "History")}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {dialog ? (
        <div className="account-dialog-backdrop" role="presentation">
          <div className="account-dialog" role="dialog" aria-modal="true" dir={isArabic ? "rtl" : "ltr"}>
            <h3>
              {
                {
                  restore: tr("ui.restore_registration", "Restore Registration"),
                  delete: tr("ui.permanently_delete_registration", "Permanently Delete Registration"),
                  bulk_restore: tr("ui.restore_selected", "Restore selected"),
                  bulk_delete: tr("ui.permanently_delete", "Permanently Delete"),
                  bulk_archive: tr("ui.archive_all_pending", "Archive all pending registrations"),
                  history: tr("ui.administrative_history", "Administrative History"),
                }[dialogMode]
              }
            </h3>
            {dialog.row ? <p>{dialog.row.name} — {dialog.row.email}</p> : null}
            {dialogMode === "bulk_restore" || dialogMode === "bulk_delete" ? <p>{selected.size} {tr("ui.selected", "selected")}</p> : null}
            {error ? <p className="account-dialog__error">{localizeError(error)}</p> : null}

            {dialogMode === "history" ? (
              <ul>
                {(history || []).map((event) => (
                  <li key={event.id}>
                    <strong>{event.action}</strong> — {event.reason || "—"} — {event.actor || "—"} —{" "}
                    {event.created_at ? new Date(event.created_at).toLocaleString() : ""}
                  </li>
                ))}
                {history && history.length === 0 ? (
                  <li>{tr("ui.no_history", "No administrative history yet.")}</li>
                ) : null}
              </ul>
            ) : null}

            {["restore", "delete", "bulk_restore", "bulk_delete", "bulk_archive"].includes(dialogMode) ? (
              <label>
                {tr("ui.reason", "Reason")}
                {reasonRequired ? <span aria-hidden="true"> *</span> : null}
                <textarea value={form.reason || ""} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
              </label>
            ) : null}
            {reasonRequired && (form.reason || "").trim().length < 5 ? (
              <p className="account-dialog__hint">
                {tr("ui.error_reason_min_length", "A reason of at least 5 characters is required.")}
              </p>
            ) : null}

            {dialogMode === "bulk_archive" ? (
              <label>
                {tr("ui.notes", "Administrative notes")}
                <textarea value={form.notes || ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </label>
            ) : null}

            {dialogMode === "delete" || dialogMode === "bulk_delete" ? (
              <>
                <label>
                  {tr("ui.administrator_password", "Administrator password")}
                  <span aria-hidden="true"> *</span>
                  <input type="password" value={form.password || ""} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                </label>
                <label>
                  {tr("ui.type_permanently_delete", "Type PERMANENTLY DELETE")}
                  <span aria-hidden="true"> *</span>
                  <input value={form.confirmation || ""} onChange={(e) => setForm({ ...form, confirmation: e.target.value })} />
                </label>
                {!confirmationValid ? (
                  <p className="account-dialog__hint">
                    {tr("ui.confirmation_hint", 'Enter PERMANENTLY DELETE exactly to enable deletion.')}
                  </p>
                ) : null}
              </>
            ) : null}

            <div className="account-dialog__actions">
              <button type="button" className="admin-lib-btn admin-lib-btn--ghost" onClick={() => setDialog(null)}>
                {tr("ui.cancel", "Cancel")}
              </button>
              {dialogMode !== "history" ? (
                <button
                  type="button"
                  className={`admin-lib-btn ${["delete", "bulk_delete", "bulk_archive"].includes(dialogMode) ? "admin-lib-btn--danger" : ""}`}
                  disabled={busy || !canSubmit}
                  onClick={submit}
                >
                  {tr("ui.confirm", "Confirm")}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

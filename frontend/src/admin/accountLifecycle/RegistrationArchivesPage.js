import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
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

const PAGE_SIZE = 10;
const REASON_PREVIEW = 56;

const EMPTY = {
  search: "",
  city: "",
  previous_status: "",
  reason: "",
  administrator: "",
  archived_from: "",
  archived_to: "",
};

const DOMAIN_TITLES = {
  driver: ["Driver Archives", "Archives des chauffeurs", "أرشيف السائقين"],
  rider: ["Rider Archives", "Archives des passagers", "أرشيف الركاب"],
  courier: ["Courier Archives", "Archives des coursiers", "أرشيف السعاة"],
};

const STATUS_FALLBACK = {
  pending: "pending_approval",
  pending_review: "pending_approval",
  pending_approval: "pending_approval",
  approved: "approved",
  active: "active",
  rejected: "rejected",
  suspended: "suspended",
  deactivated: "deactivated",
  removed: "removed",
};

function ActionsMenu({ items, label, isArabic }) {
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState({});
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    const onDoc = (event) => {
      const inTrigger = rootRef.current && rootRef.current.contains(event.target);
      const inMenu = menuRef.current && menuRef.current.contains(event.target);
      if (!inTrigger && !inMenu) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return undefined;
    const place = () => {
      const rect = triggerRef.current.getBoundingClientRect();
      const width = 220;
      const estimatedHeight = items.length * 38 + 16;
      const top = rect.bottom + 6 + estimatedHeight > window.innerHeight
        ? Math.max(8, rect.top - estimatedHeight)
        : rect.bottom + 6;
      const left = isArabic
        ? Math.max(8, rect.left)
        : Math.min(window.innerWidth - width - 8, Math.max(8, rect.right - width));
      setMenuStyle({ top, left, width });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, isArabic, items.length]);

  return (
    <div className="account-actions" ref={rootRef}>
      <button
        type="button"
        ref={triggerRef}
        className="admin-lib-btn admin-lib-btn--ghost account-actions__trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen((value) => !value)}
      >
        {tr("ui.actions", "Actions")} ▾
      </button>
      {open ? createPortal(
        <div
          className="account-actions__menu account-actions__menu--portal"
          role="menu"
          ref={menuRef}
          dir={isArabic ? "rtl" : "ltr"}
          style={menuStyle}
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              className={item.danger ? "is-danger" : ""}
              disabled={item.disabled}
              title={item.title || undefined}
              onClick={() => { setOpen(false); item.onClick(); }}
            >
              {item.label}
            </button>
          ))}
        </div>,
        document.body
      ) : null}
    </div>
  );
}

export default function RegistrationArchivesPage({ domain }) {
  const { t, i18n } = useTranslation();
  const lang = String(i18n.language || "").toLowerCase();
  const isArabic = lang.startsWith("ar");
  const langIndex = isArabic ? 2 : lang.startsWith("fr") ? 1 : 0;
  const permissions = useOptionalPermissions();
  const isCeo =
    permissions?.permissions?.role === "ceo" || permissions?.canAction?.("users.delete");

  const [filters, setFilters] = useState(EMPTY);
  const [applied, setApplied] = useState(EMPTY);
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(new Set());
  const [dialog, setDialog] = useState(null); // {mode, row}
  const [form, setForm] = useState({});
  const [history, setHistory] = useState(null);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);

  const title = (DOMAIN_TITLES[domain] || DOMAIN_TITLES.rider)[langIndex];

  useEffect(() => {
    const timer = setTimeout(() => setApplied(filters), 350);
    return () => clearTimeout(timer);
  }, [filters]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const payload = await getRegistrationArchives(domain, applied);
      setRows(payload.results || []);
      setSummary(payload.summary || null);
      setSelected(new Set());
      setPage(1);
    } catch (err) {
      setError(err.message || tr("ui.could_not_load_archives", "Could not load archives."));
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [domain, applied]);

  useEffect(() => {
    load();
  }, [load]);

  const activeRows = useMemo(() => rows.filter((r) => r.is_active), [rows]);
  const allSelected =
    activeRows.length > 0 && activeRows.every((r) => selected.has(r.id));

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const pageRows = useMemo(
    () => rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [rows, page]
  );

  const setField = (key, value) => setFilters((prev) => ({ ...prev, [key]: value }));
  const resetFilters = () => {
    setFilters(EMPTY);
    setApplied(EMPTY);
    setPage(1);
  };
  const toggleRow = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  const toggleAll = () =>
    setSelected(allSelected ? new Set() : new Set(activeRows.map((r) => r.id)));

  const statusLabel = (value) => {
    const key = STATUS_FALLBACK[value] || value;
    const translated = t(`accountLifecycle.status.${key}`, { defaultValue: "" });
    return translated || value || "—";
  };

  const openDialog = async (mode, row = null) => {
    setForm({ reason: "", password: "", confirmation: "" });
    setError("");
    setHistory(null);
    setDialog({ mode, row });
    if (mode === "details" && row) {
      try {
        const payload = await getAccountHistory(row.user_id);
        setHistory(payload.results || []);
      } catch (err) {
        setHistory([]);
        setError(err.message);
      }
    }
  };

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
      "This driver registration has ride history that must be retained.": tr(
        "ui.block_driver_rides",
        "This driver registration has ride history that must be retained."
      ),
      "This driver registration has operational history that must be retained.": tr(
        "ui.block_driver_ops",
        "This driver registration has operational history that must be retained."
      ),
      "This courier registration has delivery history that must be retained.": tr(
        "ui.block_courier_deliveries",
        "This courier registration has delivery history that must be retained."
      ),
      "This rider registration has ride or delivery history that must be retained.": tr(
        "ui.block_rider_history",
        "This rider registration has ride or delivery history that must be retained."
      ),
      "This rider registration has wallet or payment records that must be retained.": tr(
        "ui.block_rider_wallet",
        "This rider registration has wallet or payment records that must be retained."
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

  const fmtDate = (v) => (v ? new Date(v).toLocaleDateString() : "—");
  const fmtFull = (v) => (v ? new Date(v).toLocaleString() : "—");
  const dialogMode = dialog?.mode;

  const reasonRequired = ["delete", "bulk_delete", "bulk_archive"].includes(dialogMode);
  const reasonValid = !reasonRequired || (form.reason || "").trim().length >= 5;
  const isDeleteMode = dialogMode === "delete" || dialogMode === "bulk_delete";
  const passwordValid = !isDeleteMode || (form.password || "").length > 0;
  const confirmationValid =
    !isDeleteMode ||
    (form.confirmation || "").trim().toUpperCase() === "PERMANENTLY DELETE";
  const canSubmit = reasonValid && passwordValid && confirmationValid;

  const rowActions = (row) => {
    const items = [
      {
        id: "details",
        label: tr("ui.view_details", "View Details"),
        onClick: () => openDialog("details", row),
      },
    ];
    if (row.is_active) {
      items.push({
        id: "restore",
        label: tr("ui.restore_registration", "Restore Registration"),
        onClick: () => openDialog("restore", row),
      });
      if (isCeo) {
        items.push({
          id: "delete",
          label: tr("ui.permanently_delete", "Permanently Delete"),
          danger: true,
          disabled: row.deletion_eligible === false,
          title:
            row.deletion_eligible === false
              ? localizeError(row.deletion_block_reason || "")
              : undefined,
          onClick: () => openDialog("delete", row),
        });
      }
    }
    return items;
  };

  return (
    <section className="account-archives" dir={isArabic ? "rtl" : "ltr"}>
      <header className="account-archives__header">
        <div>
          <p className="account-archives__brand">YALA TECHNOLOGIES – MAURITANIA SUARL</p>
          <h2>{title}</h2>
        </div>
        <button
          type="button"
          className="admin-lib-btn"
          onClick={() => openDialog("bulk_archive")}
        >
          {tr("ui.archive_all_pending", "Archive all pending registrations")}
        </button>
      </header>

      <div className="account-archives__summary">
        <div className="account-archives__stat">
          <span className="account-archives__stat-value">{summary?.total ?? "—"}</span>
          <span className="account-archives__stat-label">{tr("ui.total_archived", "Total archived")}</span>
        </div>
        <div className="account-archives__stat">
          <span className="account-archives__stat-value">{summary?.restorable ?? "—"}</span>
          <span className="account-archives__stat-label">{tr("ui.restorable_registrations", "Restorable Registrations")}</span>
        </div>
        <div className="account-archives__stat account-archives__stat--danger">
          <span className="account-archives__stat-value">{summary?.deletion_eligible ?? "—"}</span>
          <span className="account-archives__stat-label">{tr("ui.eligible_permanent_deletion", "Eligible for Permanent Deletion")}</span>
        </div>
      </div>

      {error && !dialog ? <AlertBanner tone="danger">{error}</AlertBanner> : null}
      {notice ? <AlertBanner tone="success">{notice}</AlertBanner> : null}

      <div className="account-archives__filters">
        <label>
          {tr("ui.search_name_email_phone", "Search name, email or phone")}
          <input value={filters.search} onChange={(e) => setField("search", e.target.value)} />
        </label>
        <label>
          {tr("ui.filter_city", "City")}
          <input
            list={`archive-cities-${domain}`}
            value={filters.city}
            onChange={(e) => setField("city", e.target.value)}
            placeholder={tr("ui.all_cities", "All cities")}
          />
          <datalist id={`archive-cities-${domain}`}>
            {(summary?.cities || []).map((city) => (
              <option key={city} value={city} />
            ))}
          </datalist>
        </label>
        <label>
          {tr("ui.previous_status", "Previous Status")}
          <select
            value={filters.previous_status}
            onChange={(e) => setField("previous_status", e.target.value)}
          >
            <option value="">{tr("ui.all_statuses", "All statuses")}</option>
            {(summary?.previous_statuses || []).map((s) => (
              <option key={s} value={s}>{statusLabel(s)}</option>
            ))}
          </select>
        </label>
        <label>
          {tr("ui.archive_reason", "Archive reason")}
          <input value={filters.reason} onChange={(e) => setField("reason", e.target.value)} />
        </label>
        <label>
          {tr("ui.archived_by", "Archived By")}
          <select
            value={filters.administrator}
            onChange={(e) => setField("administrator", e.target.value)}
          >
            <option value="">{tr("ui.all_administrators", "All administrators")}</option>
            {(summary?.administrators || []).map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          {tr("ui.archived_from", "Archived from")}
          <input type="date" value={filters.archived_from} onChange={(e) => setField("archived_from", e.target.value)} />
        </label>
        <label>
          {tr("ui.archived_to", "Archived to")}
          <input type="date" value={filters.archived_to} onChange={(e) => setField("archived_to", e.target.value)} />
        </label>
        <div className="account-archives__filters-actions">
          <button type="button" className="admin-lib-btn admin-lib-btn--ghost" onClick={resetFilters}>
            {tr("ui.reset_filters", "Reset Filters")}
          </button>
        </div>
      </div>

      {selected.size > 0 ? (
        <div className="account-archives__toolbar">
          <span className="account-archives__selected">
            {selected.size} {tr("ui.selected", "selected")}
          </span>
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
        </div>
      ) : null}

      <div className="account-archives__table">
        <table>
          <thead>
            <tr>
              <th>
                <input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label={tr("ui.select_all", "Select all")} />
              </th>
              <th>{tr("ui.full_name", "Full Name")}</th>
              <th>{tr("ui.email_address", "Email Address")}</th>
              <th>{tr("ui.telephone_number", "Telephone Number")}</th>
              <th>{tr("ui.filter_city", "City")}</th>
              <th>{tr("ui.previous_status", "Previous Status")}</th>
              <th>{tr("ui.archive_date", "Archive Date")}</th>
              <th>{tr("ui.archive_reason", "Archive Reason")}</th>
              <th>{tr("ui.archived_by", "Archived By")}</th>
              <th>{tr("ui.actions", "Actions")}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={10}>{tr("ui.loading", "Loading…")}</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={10}>{tr("ui.no_archived_registrations", "No archived registrations match these filters.")}</td></tr>
            ) : (
              pageRows.map((row) => (
                <tr key={row.id} className={row.is_active ? undefined : "account-archives__row--inactive"}>
                  <td>
                    {row.is_active ? (
                      <input type="checkbox" checked={selected.has(row.id)} onChange={() => toggleRow(row.id)} aria-label={row.name} />
                    ) : null}
                  </td>
                  <td className="account-archives__cell-name">{row.name}</td>
                  <td>{row.email}</td>
                  <td dir="ltr">{row.phone_number || "—"}</td>
                  <td>{row.city || "—"}</td>
                  <td>
                    <StatusChip
                      label={row.is_active ? statusLabel(row.previous_status) : row.deleted_at ? tr("ui.deleted", "Deleted") : tr("ui.restored", "Restored")}
                      tone={row.is_active ? "warning" : "neutral"}
                    />
                  </td>
                  <td>{fmtDate(row.archived_at)}</td>
                  <td className="account-archives__cell-reason">
                    {row.reason ? (
                      <button
                        type="button"
                        className="account-archives__reason"
                        title={row.reason}
                        onClick={() => openDialog("details", row)}
                      >
                        {row.reason.length > REASON_PREVIEW
                          ? `${row.reason.slice(0, REASON_PREVIEW)}…`
                          : row.reason}
                      </button>
                    ) : "—"}
                  </td>
                  <td>{row.archived_by || "—"}</td>
                  <td>
                    <ActionsMenu items={rowActions(row)} label={`${tr("ui.actions", "Actions")} ${row.name || row.email}`} isArabic={isArabic} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="account-archives__pagination">
        <span>
          {tr("ui.showing_x_of_y", "Showing {shown} of {total}")
            .replace("{shown}", String(pageRows.length))
            .replace("{total}", String(rows.length))}
        </span>
        <div className="account-archives__pager">
          <button
            type="button"
            className="admin-lib-btn admin-lib-btn--ghost"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            {tr("ui.previous_page", "Previous")}
          </button>
          <span>
            {tr("ui.page_x_of_y", "Page {page} of {pages}")
              .replace("{page}", String(page))
              .replace("{pages}", String(pageCount))}
          </span>
          <button
            type="button"
            className="admin-lib-btn admin-lib-btn--ghost"
            disabled={page >= pageCount}
            onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
          >
            {tr("ui.next_page", "Next")}
          </button>
        </div>
      </div>

      {dialog ? (
        <div className="account-dialog-backdrop" role="presentation">
          <div className="account-dialog" role="dialog" aria-modal="true" dir={isArabic ? "rtl" : "ltr"}>
            <h3>
              {
                {
                  details: tr("ui.view_details", "View Details"),
                  restore: tr("ui.restore_registration", "Restore Registration"),
                  delete: tr("ui.permanently_delete_registration", "Permanently Delete Registration"),
                  bulk_restore: tr("ui.restore_selected", "Restore selected"),
                  bulk_delete: tr("ui.permanently_delete", "Permanently Delete"),
                  bulk_archive: tr("ui.archive_all_pending", "Archive all pending registrations"),
                }[dialogMode]
              }
            </h3>
            {dialog.row ? <p>{dialog.row.name} — {dialog.row.email}</p> : null}
            {dialogMode === "bulk_restore" || dialogMode === "bulk_delete" ? <p>{selected.size} {tr("ui.selected", "selected")}</p> : null}
            {error ? <p className="account-dialog__error">{localizeError(error)}</p> : null}

            {isDeleteMode ? (
              <p className="account-dialog__warning">
                {tr("ui.delete_irreversible_warning", "This action is irreversible. The archived registration will be permanently deleted and cannot be recovered.")}
              </p>
            ) : null}

            {dialogMode === "details" ? (
              <div className="account-archives__details">
                <dl>
                  <dt>{tr("ui.previous_status", "Previous Status")}</dt>
                  <dd>{statusLabel(dialog.row?.previous_status)}</dd>
                  <dt>{tr("ui.archive_date", "Archive Date")}</dt>
                  <dd>{fmtFull(dialog.row?.archived_at)}</dd>
                  <dt>{tr("ui.archive_reason", "Archive Reason")}</dt>
                  <dd>{dialog.row?.reason || "—"}</dd>
                  {dialog.row?.notes ? (
                    <>
                      <dt>{tr("ui.notes", "Administrative notes")}</dt>
                      <dd>{dialog.row.notes}</dd>
                    </>
                  ) : null}
                  <dt>{tr("ui.archived_by", "Archived By")}</dt>
                  <dd>{dialog.row?.archived_by || "—"}</dd>
                </dl>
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
              </div>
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
              {dialogMode !== "details" ? (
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

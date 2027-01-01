import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import { useOptionalPermissions } from "../permissions/PermissionContext";
import {
  anonymizeAccount,
  archiveRegistration,
  deactivateAccount,
  editAccount,
  getAccountDependencies,
  getAccountHistory,
  permanentlyDeleteAccount,
  reactivateAccount,
  removeAccount,
  suspendAccount,
} from "./accountLifecycleApi";
import { resolveAccountStatus } from "./accountStatus";
import "./accountLifecycle.css";
import { tr } from "../../i18nText";

function todayValue() {
  return new Date().toISOString().slice(0, 10);
}

const DEPENDENCY_KEYS = [
  "active_rides",
  "active_deliveries",
  "outstanding_orders",
  "pending_payments",
  "unpaid_earnings",
  "pending_withdrawals",
  "refunds",
  "disputes",
  "outstanding_commissions",
];

export default function AccountActionsMenu({
  userId,
  name,
  row,
  onViewProfile,
  onChanged,
  extraItems = [],
  archiveDomain = null,
}) {
  const { t, i18n } = useTranslation();
  const isArabic = String(i18n.language || "").toLowerCase().startsWith("ar");
  const permissions = useOptionalPermissions();
  const isCeo = permissions?.permissions?.role === "ceo" || permissions?.canAction?.("users.delete");
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(null);
  const [menuStyle, setMenuStyle] = useState({});
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const status = resolveAccountStatus(row);
  const label = name || row?.full_name || row?.driver_name || row?.email || "account";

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
      const width = 260;
      const estimatedHeight = 360;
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
  }, [open, isArabic]);

  const closeDialog = () => {
    setDialog(null);
    setForm({});
    setError("");
    setHistory(null);
  };

  const openDialog = async (mode) => {
    setOpen(false);
    setError("");
    setForm({
      reason: "",
      notes: "",
      starts_at: todayValue(),
      ends_at: "",
      first_name: row?.first_name || "",
      last_name: row?.last_name || "",
      phone_number: row?.phone_number || "",
      email: row?.email || "",
      password: "",
      confirmation: "",
    });
    setDialog(mode);
    if (mode === "history") {
      try {
        const payload = await getAccountHistory(userId);
        setHistory(payload.results || []);
      } catch (err) {
        setHistory([]);
        setError(err.message);
      }
    }
    if (mode === "deactivate" || mode === "remove") {
      try {
        const deps = await getAccountDependencies(userId);
        setForm((prev) => ({ ...prev, dependencies: deps.items || deps }));
      } catch {
        /* dependency preview is advisory; the backend remains authoritative */
      }
    }
  };

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      if (dialog === "suspend") {
        if (String(form.reason || "").trim().length < 5) {
          throw new Error(t("accountLifecycle.reasonRequired", { defaultValue: "A reason of at least 5 characters is required." }));
        }
        await suspendAccount(userId, {
          reason: form.reason,
          notes: form.notes,
          starts_at: form.starts_at,
          ends_at: form.ends_at || null,
        });
      } else if (dialog === "reactivate") {
        await reactivateAccount(userId, { reason: form.reason || tr("ui.account_reactivated", "Account reactivated") });
      } else if (dialog === "deactivate") {
        await deactivateAccount(userId, { reason: form.reason, notes: form.notes });
      } else if (dialog === "archive") {
        if (String(form.reason || "").trim().length < 5) {
          throw new Error(t("accountLifecycle.reasonRequired", { defaultValue: "A reason of at least 5 characters is required." }));
        }
        await archiveRegistration(userId, {
          domain: archiveDomain,
          reason: form.reason,
          notes: form.notes,
        });
      } else if (dialog === "remove") {
        await removeAccount(userId, { reason: form.reason, notes: form.notes });
      } else if (dialog === "delete") {
        await permanentlyDeleteAccount(userId, {
          reason: form.reason,
          password: form.password,
          confirmation: form.confirmation,
        });
      } else if (dialog === "anonymize") {
        await anonymizeAccount(userId, {
          reason: form.reason,
          password: form.password,
          confirmation: form.confirmation,
        });
      } else if (dialog === "edit") {
        await editAccount(userId, {
          first_name: form.first_name,
          last_name: form.last_name,
          phone_number: form.phone_number,
          email: form.email,
        });
      }
      closeDialog();
      onChanged?.();
    } catch (err) {
      setError(err.message || t("accountLifecycle.actionFailed", { defaultValue: "The account action could not be completed." }));
    } finally {
      setBusy(false);
    }
  };

  const dialogTitle = {
    history: t("accountLifecycle.history", { defaultValue: "View Administrative History" }),
    edit: t("accountLifecycle.editInformation", { defaultValue: "Edit Information" }),
    suspend: t("accountLifecycle.suspend", { defaultValue: "Suspend Account" }),
    reactivate: t("accountLifecycle.reactivate", { defaultValue: "Reactivate Account" }),
    deactivate: t("accountLifecycle.deactivate", { defaultValue: "Deactivate Account" }),
    archive: tr("ui.archive_registration", "Archive Registration"),
    remove: t("accountLifecycle.remove", { defaultValue: "Remove from Platform" }),
    delete: t("accountLifecycle.delete", { defaultValue: "Permanently Delete Account" }),
    anonymize: t("accountLifecycle.anonymize", { defaultValue: "Personal-data anonymization" }),
  }[dialog];

  const items = [
    { id: "view", label: t("accountLifecycle.viewProfile", { defaultValue: "View Profile" }), onClick: () => { setOpen(false); onViewProfile?.(); } },
    { id: "edit", label: t("accountLifecycle.editInformation", { defaultValue: "Edit Information" }), onClick: () => openDialog("edit") },
    ...extraItems,
    status === "suspended" || status === "deactivated"
      ? { id: "reactivate", label: t("accountLifecycle.reactivate", { defaultValue: "Reactivate Account" }), onClick: () => openDialog("reactivate") }
      : { id: "suspend", label: t("accountLifecycle.suspend", { defaultValue: "Suspend Account" }), danger: true, onClick: () => openDialog("suspend") },
    { id: "deactivate", label: t("accountLifecycle.deactivate", { defaultValue: "Deactivate Account" }), danger: true, onClick: () => openDialog("deactivate") },
    archiveDomain && status === "pending_approval"
      ? { id: "archive", label: tr("ui.archive_registration", "Archive Registration"), danger: true, onClick: () => openDialog("archive") }
      : null,
    isCeo ? { id: "remove", label: t("accountLifecycle.remove", { defaultValue: "Remove from Platform" }), danger: true, onClick: () => openDialog("remove") } : null,
    isCeo ? { id: "delete", label: t("accountLifecycle.delete", { defaultValue: "Permanently Delete Account" }), danger: true, onClick: () => openDialog("delete") } : null,
    isCeo ? { id: "anonymize", label: t("accountLifecycle.anonymize", { defaultValue: "Personal-data anonymization" }), danger: true, onClick: () => openDialog("anonymize") } : null,
    { id: "history", label: t("accountLifecycle.history", { defaultValue: "View Administrative History" }), onClick: () => openDialog("history") },
  ].filter(Boolean);

  return (
    <div className="account-actions" ref={rootRef} dir={isArabic ? "rtl" : "ltr"}>
      <button
        type="button"
        ref={triggerRef}
        className="admin-lib-btn admin-lib-btn--ghost account-actions__trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t("accountLifecycle.actions", { defaultValue: "Actions" })} ${label}`}
        onClick={() => setOpen((value) => !value)}
      >
        {t("accountLifecycle.actions", { defaultValue: "Actions" })}
      </button>
      {open ? createPortal(
        <div
          className="account-actions__menu account-actions__menu--portal"
          role="menu"
          ref={menuRef}
          dir={isArabic ? "rtl" : "ltr"}
          style={menuStyle}
        >
          {items.map((item) => {
            const blocked = item.action && permissions?.canAction && !permissions.canAction(item.action);
            return (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                className={item.danger ? "is-danger" : ""}
                disabled={item.disabled || blocked}
                title={item.title || (blocked ? t("accountLifecycle.noPermission", { defaultValue: "You do not have permission for this action" }) : undefined)}
                onClick={() => { setOpen(false); item.onClick(); }}
              >
                {item.label}
              </button>
            );
          })}
        </div>,
        document.body
      ) : null}

      {dialog ? (
        <div className="account-dialog-backdrop" role="presentation">
          <div className="account-dialog" role="dialog" aria-modal="true" aria-label={dialogTitle || dialog} dir={isArabic ? "rtl" : "ltr"}>
            <h3>{dialogTitle}</h3>
            <p>{label}</p>
            {error ? <p className="account-dialog__error">{error}</p> : null}

            {dialog === "history" ? (
              <ul>
                {(history || []).map((event) => (
                  <li key={event.id}>
                    <strong>{event.action}</strong> — {event.reason || "—"} — {event.actor || "—"} —{" "}
                    {event.created_at ? new Date(event.created_at).toLocaleString() : ""}
                  </li>
                ))}
                {history && history.length === 0 ? <li>{t("accountLifecycle.noHistory", { defaultValue: "No administrative history yet." })}</li> : null}
              </ul>
            ) : null}

            {dialog === "edit" ? (
              <>
                <label>{t("accountLifecycle.firstName", { defaultValue: "First name" })}<input value={form.first_name || ""} onChange={(e) => setForm({ ...form, first_name: e.target.value })} /></label>
                <label>{t("accountLifecycle.lastName", { defaultValue: "Last name" })}<input value={form.last_name || ""} onChange={(e) => setForm({ ...form, last_name: e.target.value })} /></label>
                <label>{t("accountLifecycle.phone", { defaultValue: "Phone" })}<input value={form.phone_number || ""} onChange={(e) => setForm({ ...form, phone_number: e.target.value })} /></label>
                <label>{t("accountLifecycle.email", { defaultValue: "Email" })}<input value={form.email || ""} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
              </>
            ) : null}

            {["suspend", "deactivate", "archive", "remove", "delete", "anonymize", "reactivate"].includes(dialog) ? (
              <label>
                {t("accountLifecycle.reason", { defaultValue: "Reason" })}
                <textarea value={form.reason || ""} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
              </label>
            ) : null}

            {dialog === "suspend" ? (
              <>
                <label>
                  {t("accountLifecycle.startDate", { defaultValue: "Start date" })}
                  <input type="date" value={form.starts_at || ""} onChange={(e) => setForm({ ...form, starts_at: e.target.value })} />
                </label>
                <label>
                  {t("accountLifecycle.endDate", { defaultValue: "End date, if applicable" })}
                  <input type="date" value={form.ends_at || ""} onChange={(e) => setForm({ ...form, ends_at: e.target.value })} />
                </label>
                <label>
                  {t("accountLifecycle.notes", { defaultValue: "Administrative notes" })}
                  <textarea value={form.notes || ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
                </label>
              </>
            ) : null}

            {dialog === "deactivate" || dialog === "remove" || dialog === "archive" ? (
              <label>
                {t("accountLifecycle.notes", { defaultValue: "Administrative notes" })}
                <textarea value={form.notes || ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </label>
            ) : null}

            {form.dependencies ? (
              <div className="account-dialog__deps">
                <strong>{t("accountLifecycle.dependencies", { defaultValue: "Operational and financial checks" })}</strong>
                <ul>
                  {DEPENDENCY_KEYS.map((key) => (
                    <li key={key}>
                      {t(`accountLifecycle.dep.${key}`, { defaultValue: key.replace(/_/g, " ") })}: {String(form.dependencies[key] ?? 0)}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {dialog === "delete" || dialog === "anonymize" ? (
              <>
                <label>
                  {t("accountLifecycle.password", { defaultValue: "Administrator password" })}
                  <input type="password" value={form.password || ""} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                </label>
                <label>
                  {dialog === "delete"
                    ? t("accountLifecycle.confirmDelete", { defaultValue: "Type PERMANENTLY DELETE" })
                    : t("accountLifecycle.confirmAnonymize", { defaultValue: "Type ANONYMIZE" })}
                  <input value={form.confirmation || ""} onChange={(e) => setForm({ ...form, confirmation: e.target.value })} />
                </label>
              </>
            ) : null}

            <div className="account-dialog__actions">
              <button type="button" className="admin-lib-btn admin-lib-btn--ghost" onClick={closeDialog}>
                {t("accountLifecycle.cancel", { defaultValue: "Cancel" })}
              </button>
              {dialog !== "history" ? (
                <button
                  type="button"
                  className={`admin-lib-btn ${["remove", "delete", "anonymize", "deactivate", "suspend", "archive"].includes(dialog) ? "admin-lib-btn--danger" : ""}`}
                  disabled={busy}
                  onClick={submit}
                >
                  {t("accountLifecycle.confirm", { defaultValue: "Confirm" })}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

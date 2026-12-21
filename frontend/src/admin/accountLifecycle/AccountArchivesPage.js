import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { AlertBanner, StatusChip } from "../components/library";
import { getAccountArchives } from "./accountLifecycleApi";
import { accountStatusLabel, accountStatusTone } from "./accountStatus";
import "./accountLifecycle.css";

const EMPTY = {
  name: "",
  identification: "",
  phone: "",
  city: "",
  status: "removed",
  reason: "",
  administrator: "",
  removed_from: "",
  removed_to: "",
};

export default function AccountArchivesPage({ domain }) {
  const { t, i18n } = useTranslation();
  const isArabic = String(i18n.language || "").toLowerCase().startsWith("ar");
  const [filters, setFilters] = useState(EMPTY);
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const payload = await getAccountArchives(domain, filters);
      setRows(payload.results || []);
    } catch (err) {
      setError(err.message || t("accountLifecycle.archiveError", { defaultValue: "Could not load archives." }));
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [domain, filters, t]);

  useEffect(() => {
    load();
  }, [load]);

  const setField = (key, value) => setFilters((prev) => ({ ...prev, [key]: value }));

  return (
    <section className="account-archives" dir={isArabic ? "rtl" : "ltr"}>
      <header>
        <p>YALA TECHNOLOGIES – MAURITANIA SUARL</p>
        <h2>{t("accountLifecycle.archivesTitle", { defaultValue: "Account archives" })}</h2>
        <p>{t("accountLifecycle.archivesLead", { defaultValue: "Removed accounts are archived here and excluded from active operational lists." })}</p>
      </header>
      {error ? <AlertBanner tone="danger">{error}</AlertBanner> : null}
      <div className="account-archives__filters">
        <label>{t("accountLifecycle.filterName", { defaultValue: "Name" })}<input value={filters.name} onChange={(e) => setField("name", e.target.value)} /></label>
        <label>{t("accountLifecycle.filterId", { defaultValue: "Identification number" })}<input value={filters.identification} onChange={(e) => setField("identification", e.target.value)} /></label>
        <label>{t("accountLifecycle.filterPhone", { defaultValue: "Phone number" })}<input value={filters.phone} onChange={(e) => setField("phone", e.target.value)} /></label>
        <label>{t("accountLifecycle.filterCity", { defaultValue: "City" })}<input value={filters.city} onChange={(e) => setField("city", e.target.value)} /></label>
        <label>{t("accountLifecycle.filterStatus", { defaultValue: "Account status" })}<input value={filters.status} onChange={(e) => setField("status", e.target.value)} /></label>
        <label>{t("accountLifecycle.filterReason", { defaultValue: "Removal reason" })}<input value={filters.reason} onChange={(e) => setField("reason", e.target.value)} /></label>
        <label>{t("accountLifecycle.filterAdmin", { defaultValue: "Responsible administrator" })}<input value={filters.administrator} onChange={(e) => setField("administrator", e.target.value)} /></label>
        <label>{t("accountLifecycle.filterFrom", { defaultValue: "Removed from" })}<input type="date" value={filters.removed_from} onChange={(e) => setField("removed_from", e.target.value)} /></label>
        <label>{t("accountLifecycle.filterTo", { defaultValue: "Removed to" })}<input type="date" value={filters.removed_to} onChange={(e) => setField("removed_to", e.target.value)} /></label>
      </div>
      <div className="account-archives__table">
        <table>
          <thead>
            <tr>
              <th>{t("accountLifecycle.filterName", { defaultValue: "Name" })}</th>
              <th>{t("accountLifecycle.filterId", { defaultValue: "Identification number" })}</th>
              <th>{t("accountLifecycle.filterPhone", { defaultValue: "Phone number" })}</th>
              <th>{t("accountLifecycle.filterCity", { defaultValue: "City" })}</th>
              <th>{t("accountLifecycle.filterStatus", { defaultValue: "Account status" })}</th>
              <th>{t("accountLifecycle.removalDate", { defaultValue: "Removal date" })}</th>
              <th>{t("accountLifecycle.filterReason", { defaultValue: "Removal reason" })}</th>
              <th>{t("accountLifecycle.filterAdmin", { defaultValue: "Responsible administrator" })}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8}>{t("accountLifecycle.loading", { defaultValue: "Loading…" })}</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={8}>{t("accountLifecycle.archiveEmpty", { defaultValue: "No archived accounts match these filters." })}</td></tr>
            ) : (
              rows.map((row) => (
                <tr key={row.user_id}>
                  <td>{row.archive_name || row.full_name}</td>
                  <td>{row.archive_identification || row.national_id_number || "—"}</td>
                  <td>{row.archive_phone || row.phone_number || "—"}</td>
                  <td>{row.archive_city || row.city || "—"}</td>
                  <td><StatusChip label={accountStatusLabel(row, t)} tone={accountStatusTone(row.account_status)} /></td>
                  <td>{row.removed_at ? new Date(row.removed_at).toLocaleString() : "—"}</td>
                  <td>{row.removal_reason || "—"}</td>
                  <td>{row.removed_by || "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

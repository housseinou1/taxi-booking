import { useCallback, useEffect, useMemo, useState } from "react";

import { API_URL } from "../../apiConfig";
import authenticatedApi from "../../auth/authenticatedApi";
import { fetchCityOperations } from "../city/cityManagementApi";
import { MAJOR_OPERATING_CITIES, operatingCityKey, operatingCityLabel } from "../city/majorOperatingCities";
import { useOperatingCityOptions } from "../layouts/useOperatingCityOptions";
import {
  AlertBanner,
  ConfirmationDialog,
  KPICard,
  Modal,
  SearchableSelect,
  StatusChip,
  WarningBanner,
} from "../components/library";
import { formatMoneyOrDash } from "../components/library/utils/formatters";

import "./AmbassadorAdmin.css";

const CATEGORY_ORDER = ["driver", "rider", "courier"];
const CATEGORY_LABELS = { driver: "Driver", rider: "Rider", courier: "Delivery" };

function money(value) {
  if (value === null || value === undefined || value === "") return "—";
  return formatMoneyOrDash(value);
}

function cityMoney(value, catalog) {
  if (value === null || value === undefined || value === "") return catalog ? formatMoneyOrDash("0") : "—";
  return formatMoneyOrDash(value);
}

function count(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toLocaleString() : "—";
}

function categoryPoints(row, referrals) {
  if (row?.points_earned != null && row.points_earned !== "") return count(row.points_earned);
  if (Number(row?.validated) === 0) return "0";
  if (referrals.length >= 200) return "—";
  const total = referrals
    .filter((item) => item.category === row.category && item.status === "validated")
    .reduce((sum, item) => sum + Number(item.points || 0), 0);
  return count(total);
}

const EMPTY_CITY = {
  referred_drivers: 0,
  referred_riders: 0,
  referred_couriers: 0,
  pending: 0,
  validated: 0,
  points_earned: 0,
};

function addMoney(values) {
  let cents = 0;
  for (const value of values) {
    const raw = String(value ?? "").replace(/,/g, "").trim();
    if (!/^-?\d+(\.\d+)?$/.test(raw)) return null;
    const negative = raw.startsWith("-");
    const [whole, fraction = ""] = raw.replace("-", "").split(".");
    const piece = Number(whole) * 100 + Number((fraction + "00").slice(0, 2));
    cents += negative ? -piece : piece;
  }
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  return `${sign}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, "0")}`;
}

function statusTone(status, suspicious) {
  if (suspicious) return "danger";
  const key = String(status || "").toLowerCase();
  if (["validated", "paid", "active", "enabled"].includes(key)) return "success";
  if (["pending", "approved", "processing", "flagged"].includes(key)) return "warning";
  if (["rejected", "failed", "disabled"].includes(key)) return "danger";
  return "neutral";
}

function personLabel(person) {
  if (!person) return "—";
  if (typeof person === "string") return person;
  return person.phone || person.email || person.name || "—";
}

function asList(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.results)) return payload.results;
  return [];
}

export default function AmbassadorAdmin() {
  const { cities: operatingCities } = useOperatingCityOptions({ includeAll: false });
  const cityNames = useMemo(() => {
    const names = MAJOR_OPERATING_CITIES.map((spec) => spec.name);
    const seen = new Set(names.map((name) => operatingCityKey(name) || name.toLowerCase()));
    for (const city of operatingCities) {
      const name = city.name || city.canonical_name;
      if (!name) continue;
      const key = operatingCityKey(name) || String(name).trim().toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      names.push(name);
    }
    return names;
  }, [operatingCities]);
  const [selectedCity, setSelectedCity] = useState("");
  const [summary, setSummary] = useState(null);
  const [referrals, setReferrals] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [cityFinance, setCityFinance] = useState(null);
  const [alertAmount, setAlertAmount] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [summaryResponse, referralResponse, withdrawalResponse, financeResult] = await Promise.all([
        authenticatedApi.get(`${API_URL}/ambassadors/admin/summary/`),
        authenticatedApi.get(`${API_URL}/ambassadors/admin/referrals/`),
        authenticatedApi.get(`${API_URL}/ambassadors/admin/withdrawals/`),
        fetchCityOperations({ report: "performance", period: "all" }).catch(() => null),
      ]);
      setSummary(summaryResponse.data);
      setReferrals(asList(referralResponse.data));
      setWithdrawals(asList(withdrawalResponse.data));
      setCityFinance(financeResult?.data || null);
    } catch (requestError) {
      setError(requestError?.response?.data?.detail || "Ambassador management could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const categories = useMemo(() => {
    const rows = summary?.by_category || [];
    return CATEGORY_ORDER.map((key) => rows.find((row) => row.category === key) || { category: key });
  }, [summary]);

  const financeByCity = useMemo(() => {
    const map = new Map();
    for (const row of cityFinance?.rows || []) {
      map.set(operatingCityKey(row.name), row);
    }
    return map;
  }, [cityFinance]);

  const cityRows = useMemo(() => {
    const reported = summary?.by_city || [];
    const used = new Set();
    const rows = cityNames.map((name) => {
      const match = reported.find((row) => operatingCityKey(row.city) === operatingCityKey(name));
      if (match) used.add(match);
      return {
        key: operatingCityKey(name),
        name: operatingCityLabel(name),
        catalog: true,
        source: match || EMPTY_CITY,
        finance: financeByCity.get(operatingCityKey(name)) || null,
      };
    });
    reported.forEach((row) => {
      if (used.has(row)) return;
      rows.push({
        key: `extra-${row.city}`,
        name: row.city || "—",
        source: row,
        finance: financeByCity.get(operatingCityKey(row.city)) || null,
      });
    });

    const sumField = (field) => rows.reduce((total, row) => total + Number(row.source[field] || 0), 0);
    const pendingRemainder = Math.max(0, Number(summary?.pending || 0) - sumField("pending"));
    const validatedRemainder = Math.max(0, Number(summary?.validated || 0) - sumField("validated"));
    rows.push({
      key: "unassigned",
      name: "Unassigned",
      source: {
        referred_drivers: null,
        referred_riders: null,
        referred_couriers: null,
        pending: pendingRemainder,
        validated: validatedRemainder,
        points_earned: null,
      },
      finance: cityFinance?.unassigned || null,
    });
    rows.push({
      key: "national",
      name: "National total",
      source: {
        referred_drivers: sumField("referred_drivers"),
        referred_riders: sumField("referred_riders"),
        referred_couriers: sumField("referred_couriers"),
        pending: summary?.pending,
        validated: summary?.validated,
        points_earned: sumField("points_earned"),
      },
      finance: null,
      nationalRewards: summary?.rewards_issued_mru,
      nationalEarnings: addMoney(categories.map((row) => row.commission_revenue_mru)),
      total: true,
    });
    return rows;
  }, [categories, cityFinance, cityNames, financeByCity, summary]);

  const citySelectOptions = useMemo(
    () => [
      { value: "", label: "All cities" },
      ...cityNames.map((name) => ({
        value: name,
        label: operatingCityLabel(name),
      })),
    ],
    [cityNames]
  );

  const visibleCityRows = useMemo(() => {
    if (!selectedCity) return cityRows;
    const key = operatingCityKey(selectedCity);
    return cityRows.filter((row) => row.total || row.key === key);
  }, [cityRows, selectedCity]);

  const auditRows = useMemo(() => {
    const referralRows = referrals
      .filter((row) => row.reason || row.suspicious || row.status !== "pending")
      .map((row) => ({
        id: `referral-${row.id}`,
        record: `Referral ${row.id}`,
        status: row.status,
        suspicious: row.suspicious,
        detail: row.reason || row.source || "—",
      }));
    const withdrawalRows = withdrawals
      .filter((row) => row.status !== "pending" || row.provider_reference || row.transaction_reference || row.failure_reason)
      .map((row) => ({
        id: `withdrawal-${row.id}`,
        record: `Withdrawal ${row.id}`,
        status: row.status,
        detail: row.failure_reason || row.transaction_reference || row.provider_reference || "—",
      }));
    return [...referralRows, ...withdrawalRows];
  }, [referrals, withdrawals]);

  const closeDialog = () => {
    setDialog(null);
    setReason("");
  };

  const runAction = async (request) => {
    setBusy(true);
    setError("");
    try {
      await request();
      closeDialog();
      await load();
    } catch (requestError) {
      setError(requestError?.response?.data?.detail || "The ambassador action could not be completed.");
    } finally {
      setBusy(false);
    }
  };

  const confirmDialog = () => {
    if (!dialog) return;
    if (dialog.kind === "program") {
      runAction(() => authenticatedApi.post(`${API_URL}/ambassadors/admin/settings/`, { enabled: !summary.enabled }));
      return;
    }
    if (dialog.kind === "alert") {
      runAction(() =>
        authenticatedApi.post(`${API_URL}/ambassadors/admin/settings/`, {
          monthly_budget_alert_mru: alertAmount || null,
        })
      );
      return;
    }
    if (dialog.kind === "referral") {
      const note = reason.trim();
      if (!note) return;
      runAction(() =>
        authenticatedApi.post(`${API_URL}/ambassadors/admin/referrals/${dialog.id}/review/`, {
          action: dialog.action,
          reason: note,
        })
      );
      return;
    }
    if (dialog.kind === "withdrawal") {
      const body = dialog.action === "reject" ? { reason: reason.trim() || "Rejected by finance" } : {};
      runAction(() => authenticatedApi.post(`${API_URL}/ambassadors/admin/withdrawals/${dialog.id}/${dialog.action}/`, body));
    }
  };

  const exportReport = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await authenticatedApi.get(`${API_URL}/ambassadors/admin/export.csv`, { responseType: "blob" });
      const url = window.URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = "ambassador-financial-report.csv";
      link.click();
      window.URL.revokeObjectURL(url);
    } catch (requestError) {
      setError(requestError?.response?.data?.detail || "The financial report could not be exported.");
    } finally {
      setBusy(false);
    }
  };

  const openReferral = (id, action) => {
    setReason("");
    setDialog({ kind: "referral", id, action });
  };

  if (loading && !summary) {
    return (
      <div className="ambassador-admin">
        <div className="ambassador-admin__kpis">
          {Array.from({ length: 8 }, (_, index) => (
            <KPICard key={index} label="Ambassador" loading />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="ambassador-admin">
      {error ? <AlertBanner tone="danger" title="Ambassador management">{error}</AlertBanner> : null}
      {summary?.budget_alert ? (
        <WarningBanner title="Monthly budget alert">
          Issued rewards this month {money(summary.month_rewards_mru)}
        </WarningBanner>
      ) : null}

      <section className="ambassador-admin__section" aria-label="Ambassador summary">
        <div className="ambassador-admin__kpis">
          <KPICard label="Total Ambassadors" value={count(summary?.ambassadors)} />
          <KPICard label="Active Ambassadors" value={count(summary?.active_ambassadors)} tone="success" />
          <KPICard label="Pending referrals" value={count(summary?.pending)} tone="warning" />
          <KPICard label="Validated referrals" value={count(summary?.validated)} tone="success" />
          <KPICard label="Suspicious referrals" value={count(summary?.suspicious)} tone={Number(summary?.suspicious) ? "danger" : undefined} />
          <KPICard label="Total rewards issued" value={money(summary?.rewards_issued_mru)} />
          <KPICard label="Total rewards withdrawn" value={money(summary?.withdrawn_mru)} />
          <KPICard label="Outstanding rewards" value={money(summary?.outstanding_liability_mru)} tone="warning" />
        </div>
      </section>

      <section className="ambassador-admin__section" aria-labelledby="ambassador-category-heading">
        <h2 className="ambassador-admin__title" id="ambassador-category-heading">Performance by category</h2>
        <div className="admin-table-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Validated referrals</th>
                <th>Points earned</th>
                <th>Acquisition expenses</th>
                <th>Rewards issued</th>
                <th>Generated revenue</th>
                <th>YALA commissions</th>
                <th>Earnings after referral expenses</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((row) => (
                <tr key={row.category}>
                  <td>{CATEGORY_LABELS[row.category] || row.category}</td>
                  <td>{count(row.validated)}</td>
                  <td>{categoryPoints(row, referrals)}</td>
                  <td>{money(row.acquisition_cost_mru)}</td>
                  <td>{money(row.rewards_issued_mru)}</td>
                  <td>{money(row.referred_revenue_mru)}</td>
                  <td>{money(row.commission_revenue_mru)}</td>
                  <td>{money(row.profit_after_rewards_mru)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="ambassador-admin__section" aria-labelledby="ambassador-city-heading">
        <div className="ambassador-admin__section-head">
          <h2 className="ambassador-admin__title" id="ambassador-city-heading">Performance by city</h2>
          <div className="ambassador-admin__city-select">
            <SearchableSelect
              label="City"
              value={selectedCity}
              onChange={setSelectedCity}
              options={citySelectOptions}
              placeholder="All cities"
              searchPlaceholder="Search city…"
              name="ambassador-city"
            />
          </div>
        </div>
        <div className="admin-table-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th>City</th>
                <th>Referred Drivers</th>
                <th>Referred Riders</th>
                <th>Referred Delivery Couriers</th>
                <th>Pending referrals</th>
                <th>Validated referrals</th>
                <th>Points earned</th>
                <th>Rewards issued</th>
                <th>YALA earnings</th>
              </tr>
            </thead>
            <tbody>
              {visibleCityRows.map((row) => (
                <tr key={row.key} className={row.total ? "ambassador-admin__total" : undefined}>
                  <td>{row.name}</td>
                  <td>{row.source.referred_drivers == null ? "—" : count(row.source.referred_drivers)}</td>
                  <td>{row.source.referred_riders == null ? "—" : count(row.source.referred_riders)}</td>
                  <td>{row.source.referred_couriers == null ? "—" : count(row.source.referred_couriers)}</td>
                  <td>{count(row.source.pending)}</td>
                  <td>{count(row.source.validated)}</td>
                  <td>{row.source.points_earned == null ? "—" : count(row.source.points_earned)}</td>
                  <td>{row.total ? money(row.nationalRewards) : cityMoney(row.finance?.ambassador_rewards_mru, row.catalog)}</td>
                  <td>{row.total ? money(row.nationalEarnings) : cityMoney(row.catalog ? "0" : null, row.catalog)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="ambassador-admin__section" aria-labelledby="ambassador-program-heading">
        <h2 className="ambassador-admin__title" id="ambassador-program-heading">Program management</h2>
        <div className="ambassador-admin__toolbar">
          <StatusChip
            label={summary?.enabled ? "New referrals active" : "New referrals inactive"}
            tone={summary?.enabled ? "success" : "danger"}
          />
          <button
            type="button"
            className="admin-lib-btn admin-lib-btn--primary"
            disabled={busy || !summary}
            onClick={() => setDialog({ kind: "program" })}
          >
            {summary?.enabled ? "Deactivate new referrals" : "Activate new referrals"}
          </button>
          <label className="ambassador-admin__field">
            Monthly budget alert
            <input
              value={alertAmount}
              onChange={(event) => setAlertAmount(event.target.value)}
              inputMode="decimal"
              placeholder="MRU"
            />
          </label>
          <button
            type="button"
            className="admin-lib-btn"
            disabled={busy}
            onClick={() => setDialog({ kind: "alert" })}
          >
            Save alert
          </button>
          <button type="button" className="admin-lib-btn" disabled={busy} onClick={exportReport}>
            Export financial report
          </button>
        </div>
      </section>

      <section className="ambassador-admin__section" aria-labelledby="ambassador-referral-heading">
        <h2 className="ambassador-admin__title" id="ambassador-referral-heading">Referral management</h2>
        <div className="admin-table-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Referrer</th>
                <th>Referee</th>
                <th>Category</th>
                <th>City</th>
                <th>Points</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {referrals.length ? referrals.map((row) => (
                <tr key={row.id}>
                  <td>{personLabel(row.referrer)}</td>
                  <td>{personLabel(row.referee)}</td>
                  <td>{CATEGORY_LABELS[row.category] || row.category}</td>
                  <td>{row.city || "—"}</td>
                  <td>{count(row.points)}</td>
                  <td>
                    <StatusChip
                      label={row.suspicious ? "Suspicious" : row.status}
                      tone={statusTone(row.status, row.suspicious)}
                    />
                  </td>
                  <td>
                    {row.status === "pending" || row.status === "flagged" ? (
                      <div className="ambassador-admin__actions">
                        <button type="button" className="admin-lib-btn" disabled={busy} onClick={() => openReferral(row.id, "clear")}>Clear</button>
                        <button type="button" className="admin-lib-btn admin-lib-btn--primary" disabled={busy} onClick={() => openReferral(row.id, "approve")}>Approve</button>
                        <button type="button" className="admin-lib-btn admin-lib-btn--danger" disabled={busy} onClick={() => openReferral(row.id, "reject")}>Reject</button>
                      </div>
                    ) : "—"}
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={7} className="admin-table__empty">No referral records.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="ambassador-admin__section" aria-labelledby="ambassador-withdrawal-heading">
        <h2 className="ambassador-admin__title" id="ambassador-withdrawal-heading">Withdrawal management</h2>
        <div className="admin-table-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Ambassador</th>
                <th>Method</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Reference</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {withdrawals.length ? withdrawals.map((row) => (
                <tr key={row.id}>
                  <td>{personLabel(row.user)}</td>
                  <td>{row.method}</td>
                  <td>{money(row.amount_mru)}</td>
                  <td><StatusChip label={row.status} tone={statusTone(row.status)} /></td>
                  <td>{row.transaction_reference || row.provider_reference || "—"}</td>
                  <td>
                    <div className="ambassador-admin__actions">
                      {row.status === "pending" ? (
                        <>
                          <button type="button" className="admin-lib-btn admin-lib-btn--primary" disabled={busy} onClick={() => setDialog({ kind: "withdrawal", id: row.id, action: "approve" })}>Approve</button>
                          <button type="button" className="admin-lib-btn admin-lib-btn--danger" disabled={busy} onClick={() => { setReason("Rejected by finance"); setDialog({ kind: "withdrawal", id: row.id, action: "reject" }); }}>Reject</button>
                        </>
                      ) : null}
                      {row.status === "approved" ? (
                        <button type="button" className="admin-lib-btn" disabled={busy} onClick={() => setDialog({ kind: "withdrawal", id: row.id, action: "process" })}>Process</button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={6} className="admin-table__empty">No withdrawal records.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="ambassador-admin__section" aria-labelledby="ambassador-audit-heading">
        <h2 className="ambassador-admin__title" id="ambassador-audit-heading">Audit history</h2>
        <div className="admin-table-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Record</th>
                <th>Status</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>
              {auditRows.length ? auditRows.map((row) => (
                <tr key={row.id}>
                  <td>{row.record}</td>
                  <td><StatusChip label={row.suspicious ? "Suspicious" : row.status} tone={statusTone(row.status, row.suspicious)} /></td>
                  <td>{row.detail}</td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={3} className="admin-table__empty">No audit entries in the current records.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmationDialog
        open={dialog?.kind === "program" || dialog?.kind === "alert" || (dialog?.kind === "withdrawal" && dialog.action !== "reject")}
        title={dialog?.kind === "program" ? (summary?.enabled ? "Deactivate new referrals" : "Activate new referrals") : dialog?.kind === "alert" ? "Save the monthly budget alert" : "Confirm withdrawal action"}
        message={dialog?.kind === "program" ? "Confirm this change to new referrals." : dialog?.kind === "alert" ? "Save the monthly budget alert amount." : `Confirm ${dialog?.action || "this action"} for withdrawal ${dialog?.id || ""}.`}
        confirmLabel="Confirm"
        cancelLabel="Cancel"
        tone={dialog?.action === "reject" ? "danger" : "primary"}
        onConfirm={confirmDialog}
        onCancel={closeDialog}
      />

      <Modal
        open={dialog?.kind === "referral" || (dialog?.kind === "withdrawal" && dialog.action === "reject")}
        title={dialog?.kind === "referral" ? `${dialog.action} referral` : "Reject withdrawal"}
        onClose={closeDialog}
      >
        <label className="ambassador-admin__field">
          Reason
          <input value={reason} onChange={(event) => setReason(event.target.value)} />
        </label>
        <div className="ambassador-admin__actions">
          <button type="button" className="admin-lib-btn" onClick={closeDialog}>Cancel</button>
          <button
            type="button"
            className="admin-lib-btn admin-lib-btn--primary"
            disabled={busy || (dialog?.kind === "referral" && !reason.trim())}
            onClick={confirmDialog}
          >
            Confirm
          </button>
        </div>
      </Modal>
    </div>
  );
}

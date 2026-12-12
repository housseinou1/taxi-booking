import React, { useEffect, useState } from "react";

import authenticatedApi from "../../auth/authenticatedApi";
import { API_URL } from "../../apiConfig";
import { operatingCityKey } from "../city/majorOperatingCities";
import { officialCityNamesForAccess } from "../city/officialCityOptions";
import { useOptionalPermissions } from "../permissions/PermissionContext";

export default function AmbassadorAdmin() {
  const cityNames = officialCityNamesForAccess(useOptionalPermissions()?.permissions);
  const [summary, setSummary] = useState(null);
  const [referrals, setReferrals] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [alertAmount, setAlertAmount] = useState("");
  const [error, setError] = useState("");

  function load() {
    Promise.all([
      authenticatedApi.get(`${API_URL}/ambassadors/admin/summary/`),
      authenticatedApi.get(`${API_URL}/ambassadors/admin/referrals/`),
      authenticatedApi.get(`${API_URL}/ambassadors/admin/withdrawals/`),
    ]).then(([summaryResponse, referralResponse, withdrawalResponse]) => {
      setSummary(summaryResponse.data);
      setReferrals(referralResponse.data);
      setWithdrawals(withdrawalResponse.data);
    }).catch(() => setError("Ambassador management could not be loaded."));
  }

  useEffect(() => { load(); }, []);

  async function toggleProgram() {
    await authenticatedApi.post(`${API_URL}/ambassadors/admin/settings/`, { enabled: !summary.enabled });
    load();
  }

  async function saveAlert(event) {
    event.preventDefault();
    await authenticatedApi.post(`${API_URL}/ambassadors/admin/settings/`, {
      monthly_budget_alert_mru: alertAmount || null,
    });
    load();
  }

  async function reviewReferral(id, action) {
    const reason = window.prompt("Reason for this decision");
    if (!reason) return;
    await authenticatedApi.post(`${API_URL}/ambassadors/admin/referrals/${id}/review/`, { action, reason });
    load();
  }

  async function payout(id, action, body) {
    await authenticatedApi.post(`${API_URL}/ambassadors/admin/withdrawals/${id}/${action}/`, body || {});
    load();
  }

  if (!summary) return <p>{error || "Loading Ambassador Program..."}</p>;

  return (
    <section>
      <p>Amounts are MRU. Rewards are company-funded promotional expenses.</p>
      <p>
        Ambassadors {summary.ambassadors} · Active {summary.active_ambassadors} ·
        Pending {summary.pending} · Validated {summary.validated} · Suspicious {summary.suspicious}
      </p>
      <p>
        Issued {summary.rewards_issued_mru} MRU · Withdrawn {summary.withdrawn_mru} MRU ·
        Outstanding {summary.outstanding_liability_mru} MRU
      </p>
      {summary.budget_alert ? <p>Monthly reward budget alert is active.</p> : null}
      <button type="button" onClick={toggleProgram}>
        {summary.enabled ? "Deactivate new referrals" : "Activate new referrals"}
      </button>
      <form onSubmit={saveAlert}>
        <label>
          Monthly budget alert (MRU)
          <input value={alertAmount} onChange={(event) => setAlertAmount(event.target.value)} />
        </label>
        <button type="submit">Save alert</button>
      </form>
      <h3>Performance by category</h3>
      <ul>
        {(summary.by_category || []).map((row) => (
          <li key={row.category}>
            {row.category}: {row.validated} validated, acquisition {row.acquisition_cost_mru} MRU, rewards {row.rewards_issued_mru} MRU, referred revenue {row.referred_revenue_mru} MRU, commission {row.commission_revenue_mru} MRU, profit after rewards {row.profit_after_rewards_mru} MRU
          </li>
        ))}
      </ul>
      <h3>Performance by city</h3>
      <ul>
        {cityNames.map((name) => {
          const row = (summary.by_city || []).find((item) => operatingCityKey(item.city) === operatingCityKey(name)) || {};
          return (
            <li key={name}>
              {name}: {row.referred_drivers || 0} drivers, {row.referred_riders || 0} riders, {row.referred_couriers || 0} couriers, pending {row.pending || 0}, validated {row.validated || 0}, points {row.points_earned || 0}
            </li>
          );
        })}
      </ul>
      <p>
        <a href={`${API_URL}/ambassadors/admin/export.csv`}>Export financial report</a>
      </p>
      <h3>Referral records</h3>
      <ul>
        {referrals.map((row) => (
          <li key={row.id}>
            {row.referrer} → {row.referee} · {row.category} · {row.status} · {row.city} · {row.points} pts
            {row.suspicious ? ` · ${row.reason}` : ""}
            {row.status === "pending" || row.status === "flagged" ? (
              <>
                <button type="button" onClick={() => reviewReferral(row.id, "clear")}>Clear</button>
                <button type="button" onClick={() => reviewReferral(row.id, "approve")}>Approve</button>
                <button type="button" onClick={() => reviewReferral(row.id, "reject")}>Reject</button>
              </>
            ) : null}
          </li>
        ))}
      </ul>
      <h3>Reward withdrawals</h3>
      <p>Pending, approved, and processing amounts stay in the promotional liability. Paid amounts are promotional expenses. Nothing is taken from ride or delivery earnings.</p>
      <ul>
        {withdrawals.map((item) => (
          <li key={item.id}>
            {item.user} · {item.method} · {item.amount_mru} MRU · {item.status}
            {item.provider_reference ? ` · ${item.provider_reference}` : ""}
            {item.transaction_reference ? ` · ${item.transaction_reference}` : ""}
            {item.status === "pending" ? (
              <>
                <button type="button" onClick={() => payout(item.id, "approve")}>Approve</button>
                <button type="button" onClick={() => payout(item.id, "reject", { reason: "Rejected by finance" })}>Reject</button>
              </>
            ) : null}
            {item.status === "approved" ? (
              <button type="button" onClick={() => payout(item.id, "process")}>Process</button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

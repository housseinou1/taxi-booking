import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { API_URL } from "../apiConfig";
import authenticatedApi from "../auth/authenticatedApi";
import { formatMru, sectionCopy } from "./deliverySectionCopy";
import "./delivery-courier-sections.css";

const METHODS = [
  { id: "bankily", type: "bankily", label: "bankily", state: "operational" },
  { id: "seddad", type: "seddad", label: "sedad", state: "manual" },
  { id: "masrvi", type: "masrvi", label: "masrvi", state: "operational" },
  { id: "bank_account", type: "bank_account", label: "bank", state: "operational" },
  { id: "bimbank", type: "", label: "bimbank", state: "pending", disabled: true },
  { id: "bci", type: "", label: "bci", state: "pending", disabled: true },
  { id: "amanty", type: "", label: "amanty", state: "pending", disabled: true },
];

const EMPTY_FORM = {
  payout_type: "bankily",
  account_holder_name: "",
  bank_name: "",
  account_reference: "",
  phone_number: "",
};

function maskAccountReference(value = "") {
  const normalized = String(value).trim();
  if (!normalized) return "";
  if (normalized.length <= 4) return "••••";
  return `•••• ${normalized.slice(-4)}`;
}

function isPayoutFormReady(form) {
  if (form.payout_type === "bank_account") {
    return Boolean(form.account_holder_name?.trim() && form.bank_name?.trim() && form.account_reference?.trim());
  }
  if (["bankily", "seddad", "masrvi"].includes(form.payout_type)) {
    return Boolean(form.account_holder_name?.trim() && form.phone_number?.trim());
  }
  return false;
}

export default function DeliveryPayoutPanel({ onMessage }) {
  const { i18n } = useTranslation();
  const copy = sectionCopy(i18n.language);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [payoutMethods, setPayoutMethods] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [withdrawableBalance, setWithdrawableBalance] = useState(0);
  const [form, setForm] = useState(EMPTY_FORM);
  const [amount, setAmount] = useState("");
  const [password, setPassword] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [panelError, setPanelError] = useState("");

  const selected = METHODS.find((item) => item.type === form.payout_type) || METHODS[0];
  const saved = useMemo(
    () => payoutMethods.find((item) => item.payout_type === form.payout_type) || null,
    [form.payout_type, payoutMethods]
  );
  const pendingOpen = withdrawals.some((item) => item.status === "pending" || item.status === "approved");
  const pendingTotal = withdrawals
    .filter((item) => item.status === "pending" || item.status === "approved")
    .reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const completedTotal = withdrawals
    .filter((item) => item.status === "paid")
    .reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const destination = form.payout_type === "bank_account"
    ? maskAccountReference(form.account_reference)
    : maskAccountReference(form.phone_number);

  const loadPayoutData = useCallback(async () => {
    setLoading(true);
    setPanelError("");
    try {
      const [methodsResponse, withdrawalsResponse] = await Promise.all([
        authenticatedApi.get(`${API_URL}/payments/payout-methods/`),
        authenticatedApi.get(`${API_URL}/payments/withdrawals/`),
      ]);
      const methods = Array.isArray(methodsResponse.data) ? methodsResponse.data : [];
      const withdrawalPayload = withdrawalsResponse.data || {};
      const withdrawalList = Array.isArray(withdrawalPayload)
        ? withdrawalPayload
        : Array.isArray(withdrawalPayload.withdrawals)
          ? withdrawalPayload.withdrawals
          : [];
      setPayoutMethods(methods);
      setWithdrawals(withdrawalList);
      setWithdrawableBalance(Number(withdrawalPayload.available_balance || 0));
      const current = methods.find((item) => item.is_default) || methods[0];
      if (current) {
        setForm({
          payout_type: current.payout_type || "bankily",
          account_holder_name: current.account_holder_name || "",
          bank_name: current.bank_name || "",
          account_reference: current.account_reference || "",
          phone_number: current.phone_number || "",
        });
      }
    } catch (error) {
      setPanelError(error.response?.data?.error || copy.loading);
    } finally {
      setLoading(false);
    }
  }, [copy.loading]);

  useEffect(() => {
    loadPayoutData();
  }, [loadPayoutData]);

  const chooseMethod = (type) => {
    const method = METHODS.find((item) => item.type === type);
    if (!method || method.disabled) return;
    const existing = payoutMethods.find((item) => item.payout_type === type);
    setForm({
      payout_type: type,
      account_holder_name: existing?.account_holder_name || "",
      bank_name: existing?.bank_name || "",
      account_reference: existing?.account_reference || "",
      phone_number: existing?.phone_number || "",
    });
    setConfirming(false);
  };

  const savePayoutMethod = async (event) => {
    event.preventDefault();
    if (!isPayoutFormReady(form)) return;
    setSaving(true);
    setPanelError("");
    try {
      await authenticatedApi.post(`${API_URL}/payments/payout-methods/save/`, {
        ...form,
        is_default: true,
      });
      onMessage?.(copy.updateMethod);
      await loadPayoutData();
    } catch (error) {
      setPanelError(error.response?.data?.error || error.message || copy.loading);
    } finally {
      setSaving(false);
    }
  };

  const requestWithdrawal = async (event) => {
    event.preventDefault();
    const value = Number(amount || 0);
    if (pendingOpen) {
      setPanelError(copy.pendingExists);
      return;
    }
    if (!value || value < 500 || value > Number(withdrawableBalance || 0)) {
      setPanelError(value > Number(withdrawableBalance || 0) ? copy.overBalance : copy.confirmBody);
      return;
    }
    if (!confirming) {
      setIdempotencyKey(window.crypto.randomUUID());
      setConfirming(true);
      return;
    }
    if (!password.trim()) {
      setPanelError(copy.passwordPrompt);
      return;
    }
    setWithdrawing(true);
    setPanelError("");
    try {
      const response = saved
        ? { data: saved }
        : await authenticatedApi.post(`${API_URL}/payments/payout-methods/save/`, { ...form, is_default: true });
      await authenticatedApi.post(
        `${API_URL}/payments/withdrawals/request/`,
        {
          amount: value,
          payout_method: response.data?.id || saved?.id,
          password,
        },
        { headers: { "Idempotency-Key": idempotencyKey } }
      );
      setAmount("");
      setPassword("");
      setConfirming(false);
      onMessage?.(copy.confirmWithdrawal);
      await loadPayoutData();
    } catch (error) {
      setPanelError(error.response?.data?.error || copy.overBalance);
    } finally {
      setWithdrawing(false);
    }
  };

  const money = (value) => (hidden ? "•••• MRU" : formatMru(value));
  const stateLabel = {
    operational: copy.operational,
    manual: copy.manual,
    pending: copy.pendingIntegration,
  };

  if (loading) return <p>{copy.loading}</p>;

  return (
    <section>
      {panelError ? <p className="yds-error">{panelError}</p> : null}
      <div className="yds-row" style={{ marginBottom: 12 }}>
        <button type="button" className="yds-btn yds-btn--ghost" onClick={() => setHidden((value) => !value)}>
          {hidden ? copy.showBalance : copy.hideBalance}
        </button>
        <button type="button" className="yds-btn yds-btn--ghost" onClick={loadPayoutData}>{copy.refresh}</button>
      </div>
      <div className="yds-grid">
        <article className="yds-stat"><span>{copy.availableBalance}</span><strong>{money(withdrawableBalance)}</strong></article>
        <article className="yds-stat"><span>{copy.withdrawable}</span><strong>{money(withdrawableBalance)}</strong></article>
        <article className="yds-stat"><span>{copy.pendingWithdrawals}</span><strong>{money(pendingTotal)}</strong></article>
        <article className="yds-stat"><span>{copy.completedWithdrawals}</span><strong>{money(completedTotal)}</strong></article>
      </div>

      <form className="yds-card" onSubmit={savePayoutMethod}>
        <label className="yds-field">
          {copy.method}
          <select value={form.payout_type} onChange={(event) => chooseMethod(event.target.value)}>
            {METHODS.filter((item) => !item.disabled).map((item) => (
              <option key={item.id} value={item.type}>
                {copy[item.label]} — {stateLabel[item.state]}
              </option>
            ))}
          </select>
        </label>
        <p className="yds-note">
          {METHODS.filter((item) => item.disabled).map((item) => `${copy[item.label]} (${copy.pendingIntegration})`).join(" · ")}
        </p>
        <label className="yds-field">
          {copy.holder}
          <input
            value={form.account_holder_name}
            onChange={(event) => setForm((current) => ({ ...current, account_holder_name: event.target.value }))}
            autoComplete="name"
          />
        </label>
        {form.payout_type === "bank_account" ? (
          <>
            <label className="yds-field">
              {copy.bank}
              <input
                value={form.bank_name}
                onChange={(event) => setForm((current) => ({ ...current, bank_name: event.target.value }))}
              />
            </label>
            <label className="yds-field">
              {copy.accountNumber}
              <input
                value={form.account_reference}
                onChange={(event) => setForm((current) => ({ ...current, account_reference: event.target.value }))}
                autoComplete="off"
              />
            </label>
          </>
        ) : (
          <label className="yds-field">
            {copy.accountNumber}
            <input
              value={form.phone_number}
              onChange={(event) => setForm((current) => ({ ...current, phone_number: event.target.value }))}
              inputMode="tel"
              autoComplete="tel"
            />
          </label>
        )}
        <p>{copy.verification}: {saved?.is_verified ? copy.verified : copy.notVerified}</p>
        <p>{copy.masked}: {destination || copy.notRecorded}</p>
        <button className="yds-btn" type="submit" disabled={saving || !isPayoutFormReady(form)}>
          {copy.updateMethod}
        </button>
      </form>

      <form className="yds-card" onSubmit={requestWithdrawal}>
        <label className="yds-field">
          {copy.amountLabel}
          <input
            type="number"
            min="1"
            step="0.01"
            value={amount}
            min="500"
            onChange={(event) => {
              setAmount(event.target.value);
              setConfirming(false);
              setPassword("");
            }}
          />
        </label>
        {confirming ? (
          <label className="yds-field">
            {copy.passwordPrompt}
            <input
              type="password"
              value={password}
              autoComplete="current-password"
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
        ) : null}
        <p>{copy.availableBalance}: {money(withdrawableBalance)}</p>
        <p>{copy.method}: {copy[selected.label]}</p>
        <p>{copy.masked}: {destination || copy.notRecorded}</p>
        {confirming ? <p>{copy.confirmBody}</p> : null}
        <button className="yds-btn" type="submit" disabled={withdrawing || pendingOpen || !isPayoutFormReady(form)}>
          {confirming ? copy.submit : copy.confirmWithdrawal}
        </button>
        {confirming ? (
          <button className="yds-btn yds-btn--ghost" type="button" onClick={() => setConfirming(false)}>
            {copy.cancel}
          </button>
        ) : null}
      </form>

      <section className="yds-card">
        <h2>{copy.historyTitle}</h2>
        {withdrawals.length === 0 ? <p>{copy.noOrders}</p> : null}
        {withdrawals.map((item) => (
          <article key={item.id} className="yds-row">
            <div>
              <strong>{money(item.amount)}</strong>
              <p>{item.status}</p>
            </div>
            {item.receipt_url ? <a href={item.receipt_url}>{copy.receipt}</a> : null}
          </article>
        ))}
      </section>
    </section>
  );
}

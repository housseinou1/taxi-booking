import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { fetchPaymentOptions, fetchWallet, fetchWalletHistory, topUpWallet } from "./paymentApi";
import "./WalletPage.css";
import { tr } from "../i18nText";

const PROVIDERS = [
  { value: "bankily", name: "Bankily", mark: "BK" },
  { value: "sedad", name: "Sedad", mark: "SD" },
  { value: "masravi", name: "Masrvi", mark: "MV" },
  { value: "bim_bank", name: "BimBank", mark: "BB" },
  { value: "bci_pay", name: "BCI Pay", mark: "BCI" },
  { value: "amanty", name: "Amanty", mark: "AM" },
];

const FILTERS = ["all", "completed", "pending", "failed", "refunded"];

function money(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "0.00 MRU";
  return `${amount.toFixed(2)} MRU`;
}

function statusKind(tx) {
  const status = String(tx.status || "").toLowerCase();
  const type = String(tx.transaction_type || "").toLowerCase();
  if (type === "refund" || status === "reversed" || status === "refunded") return "refunded";
  if (status === "failed" || status === "cancelled" || status === "canceled") return "failed";
  if (status === "pending" || status === "processing") return "pending";
  return "completed";
}

export default function WalletPage({ onBack }) {
  const { t } = useTranslation();
  const [wallet, setWallet] = useState(null);
  const [history, setHistory] = useState([]);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState(PROVIDERS[0].value);
  const [message, setMessage] = useState("");
  const [messageKind, setMessageKind] = useState("");
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [filter, setFilter] = useState("all");
  const [rechargeOperational, setRechargeOperational] = useState(false);
  const loadId = useRef(0);

  const load = useCallback(async () => {
    const id = loadId.current + 1;
    loadId.current = id;
    try {
      const [walletData, historyData, options] = await Promise.all([
        fetchWallet(),
        fetchWalletHistory(),
        fetchPaymentOptions().catch(() => null),
      ]);
      if (loadId.current !== id) return;
      setWallet(walletData);
      setHistory(Array.isArray(historyData) ? historyData : historyData.results || []);
      setRechargeOperational(Boolean(options?.wallet_recharge?.operational));
      setMessage("");
      setMessageKind("");
    } catch (error) {
      if (loadId.current !== id) return;
      const raw = String(error.message || "");
      if (/abort/i.test(raw)) return;
      setMessageKind(tr("ui.failed", "failed"));
      const technical = /failed to fetch|network|token|secret|traceback/i.test(raw);
      setMessage(technical ? t("riderWallet.failedMessage") : raw || t("riderWallet.failedMessage"));
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const summary = useMemo(() => {
    const credits = history
      .filter((tx) => tx.is_credit && statusKind(tx) === "completed" && tx.transaction_type !== "bonus" && tx.transaction_type !== "referral")
      .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
    const promo = history
      .filter((tx) => tx.is_credit && ["bonus", "referral"].includes(tx.transaction_type))
      .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
    const refunds = history
      .filter((tx) => statusKind(tx) === "refunded" || (tx.transaction_type === "refund" && statusKind(tx) === "pending"))
      .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
    return { credits, promo, refunds };
  }, [history]);

  const visibleHistory = history.filter((tx) => filter === "all" || statusKind(tx) === filter);
  const parsedAmount = Number(amount);
  const amountReady = Number.isFinite(parsedAmount) && parsedAmount > 0;
  const selected = PROVIDERS.find((item) => item.value === method) || PROVIDERS[0];

  const refresh = async () => {
    setRefreshing(true);
    try {
      await load();
    } catch (error) {
      setMessageKind(tr("ui.failed", "failed"));
      setMessage(error.message || t("riderWallet.failedMessage"));
    } finally {
      setRefreshing(false);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!amountReady || loading || !rechargeOperational) return;
    setLoading(true);
    setMessage("");
    setMessageKind("");
    const idempotencyKey = window.crypto?.randomUUID?.() || `top-${Date.now()}`;
    try {
      const result = await topUpWallet(parsedAmount, method, idempotencyKey);
      const status = String(result.status || "pending").toLowerCase();
      if ((status === "completed" || status === "paid") && result.credited === true) {
        setMessageKind(tr("ui.success", "success"));
        setMessage(t("riderWallet.successMessage"));
      } else if (status === "cancelled" || status === "canceled") {
        setMessageKind(tr("ui.cancelled", "cancelled"));
        setMessage(t("riderWallet.cancelledMessage"));
      } else if (status === "failed") {
        setMessageKind(tr("ui.failed", "failed"));
        setMessage(t("riderWallet.failedMessage"));
      } else {
        setMessageKind(tr("riderHistory.pending", "pending"));
        setMessage(t("riderWallet.pendingMessage"));
      }
      setAmount("");
      await load();
    } catch (error) {
      setMessageKind(tr("ui.failed", "failed"));
      const raw = String(error.message || "");
      const technical = /failed to fetch|network|token|secret|traceback/i.test(raw);
      setMessage(technical ? t("riderWallet.failedMessage") : raw || t("riderWallet.failedMessage"));
    } finally {
      setLoading(false);
    }
  };

  const balance = wallet?.available_balance ?? wallet?.balance ?? "0.00";

  return (
    <main className="yala-wallet" dir="auto">
      <header className="yala-wallet__bar">
        <button type="button" className="yala-wallet__back" onClick={onBack}>
          {t("riderWallet.back")}
        </button>
        <div>
          <p className="yala-wallet__brand">{t("riderWallet.brand")}</p>
          <h1>{t("riderWallet.title")}</h1>
        </div>
      </header>

      <section className="yala-wallet__balance" aria-label={t("riderWallet.available")}>
        <div className="yala-wallet__balance-top">
          <span>{tr("ui.yala_wallet", "YALA Wallet")}</span>
          <button type="button" onClick={refresh} disabled={refreshing}>
            {refreshing ? "…" : t("riderWallet.refresh")}
          </button>
        </div>
        <p className="yala-wallet__balance-label">{t("riderWallet.available")}</p>
        <p className="yala-wallet__balance-amount">{hidden ? "•••• MRU" : money(balance)}</p>
        <button type="button" className="yala-wallet__reveal" onClick={() => setHidden((value) => !value)}>
          {hidden ? t("riderWallet.show") : t("riderWallet.hide")}
        </button>
      </section>

      <section className="yala-wallet__summary" aria-label={t("riderWallet.summary")}>
        <article>
          <span>{t("riderWallet.credits")}</span>
          <strong>{money(summary.credits)}</strong>
        </article>
        <article className="is-promo">
          <span>{t("riderWallet.promo")}</span>
          <strong>{money(summary.promo)}</strong>
        </article>
        <article className="is-pending">
          <span>{t("riderWallet.refunds")}</span>
          <strong>{money(summary.refunds)}</strong>
        </article>
        <article className="is-pending">
          <span>{t("riderWallet.pending")}</span>
          <strong>{money(wallet?.pending_balance || 0)}</strong>
        </article>
      </section>

      <form className="yala-wallet__add" onSubmit={submit}>
        <h2>{t("riderWallet.addMoney")}</h2>
        <label>
          {t("riderWallet.amount")}
          <input
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value.replace(/[^\d.]/g, ""))}
            placeholder="0.00"
          />
        </label>
        <p className="yala-wallet__provider-label">{t("riderWallet.provider")}</p>
        <div className="yala-wallet__providers" role="radiogroup" aria-label={t("riderWallet.provider")}>
          {PROVIDERS.map((provider) => (
            <button
              key={provider.value}
              type="button"
              role="radio"
              aria-checked={method === provider.value}
              className={method === provider.value ? "is-selected" : ""}
              disabled={!rechargeOperational}
              onClick={() => setMethod(provider.value)}
            >
              <span aria-hidden="true">{provider.mark}</span>
              <span>
                {provider.name}
                <small>{rechargeOperational ? t("riderWallet.operational") : t("riderWallet.pendingIntegration")}</small>
              </span>
            </button>
          ))}
        </div>
        <div className="yala-wallet__checkout">
          <h3>{t("riderWallet.summary")}</h3>
          <p><span>{selected.name}</span><strong>{amountReady ? money(parsedAmount) : "—"}</strong></p>
          <p><span>{t("riderWallet.fee")}</span><strong>{t("riderWallet.feeNote")}</strong></p>
          <p className="is-total"><span>{t("riderWallet.total")}</span><strong>{amountReady ? money(parsedAmount) : "—"}</strong></p>
        </div>
        <p className="yala-wallet__readiness" role="status">
          {rechargeOperational ? t("riderWallet.operational") : t("riderWallet.notOperational")}
        </p>
        <button type="submit" className="yala-wallet__confirm" disabled={!rechargeOperational || !amountReady || loading}>
          {loading ? "…" : t("riderWallet.confirm")}
        </button>
        {message ? <p className={`yala-wallet__notice is-${messageKind}`} role="status">{message}</p> : null}
      </form>

      <section className="yala-wallet__history">
        <h2>{t("riderWallet.history")}</h2>
        <div className="yala-wallet__filters">
          {FILTERS.map((item) => (
            <button
              key={item}
              type="button"
              className={filter === item ? "is-selected" : ""}
              onClick={() => setFilter(item)}
            >
              {t(`riderWallet.filter${item[0].toUpperCase()}${item.slice(1)}`)}
            </button>
          ))}
        </div>
        {visibleHistory.length === 0 ? <p className="yala-wallet__empty">{t("riderWallet.empty")}</p> : null}
        <ul>
          {visibleHistory.map((tx) => {
            const kind = statusKind(tx);
            return (
              <li key={tx.id || tx.reference}>
                <div>
                  <strong>{tx.transaction_type || "transaction"}</strong>
                  <span>{t("riderWallet.reference")}: {tx.reference || "—"}</span>
                  <span>{t("riderWallet.method")}: {tx.note || "—"}</span>
                  <time dateTime={tx.created_at}>{tx.created_at ? new Date(tx.created_at).toLocaleString() : "—"}</time>
                </div>
                <div className="yala-wallet__tx-side">
                  <strong>{tx.is_credit ? "+" : "−"}{money(tx.amount)}</strong>
                  <em className={`is-${kind}`}>{t(`riderWallet.filter${kind[0].toUpperCase()}${kind.slice(1)}`)}</em>
                  {tx.reference ? <span>{t("riderWallet.receipt")} {tx.reference}</span> : null}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </main>
  );
}

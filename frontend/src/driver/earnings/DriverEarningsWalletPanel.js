import React from "react";

import { formatWalletAmount, toNumber } from "../wallet/walletUtils";
import { tr } from "../../i18nText";

export default function DriverEarningsWalletPanel({ wallet, onOpenWallet }) {
  if (!wallet || typeof wallet !== "object") return null;

  const currentBalance = toNumber(wallet.wallet_balance);
  const available = toNumber(wallet.available_balance);
  const pending = toNumber(wallet.pending_balance ?? wallet.pending_withdrawals);
  const withdrawals = Array.isArray(wallet.withdrawals) ? wallet.withdrawals : [];
  const lastPayout =
    withdrawals.find((item) =>
      ["paid", "completed"].includes(String(item.status || "").toLowerCase()),
    ) || null;
  const upcoming =
    withdrawals.find((item) =>
      ["pending", "approved"].includes(String(item.status || "").toLowerCase()),
    ) || null;

  return (
    <section className="earnings-hub__section" aria-label={tr("ui.wallet_summary", "Wallet summary")}>
      <div className="earnings-hub__section-head">
        <h3 className="earnings-hub__section-title">{tr("riderPayments.methods.wallet", "Wallet")}</h3>
        {typeof onOpenWallet === "function" ? (
          <button type="button" className="earnings-hub__link-btn" onClick={onOpenWallet}>{tr("ui.view_wallet", "View wallet")}</button>
        ) : null}
      </div>
      <div className="earnings-hub__grid">
        <div className="earnings-hub__stat">
          <strong>{formatWalletAmount(currentBalance)}</strong>
          <span>{tr("ui.current_balance", "Current balance")}</span>
        </div>
        <div className="earnings-hub__stat">
          <strong>{formatWalletAmount(available)}</strong>
          <span>{tr("ui.available", "Available")}</span>
        </div>
        <div className="earnings-hub__stat">
          <strong>{formatWalletAmount(pending)}</strong>
          <span>{tr("ui.pending", "Pending")}</span>
        </div>
      </div>
      {lastPayout || upcoming ? (
        <div className="earnings-hub__wallet-meta">
          {lastPayout ? (
            <span>
              Last payout: {formatWalletAmount(lastPayout.amount)} · {lastPayout.status}
            </span>
          ) : null}
          {upcoming ? (
            <span>
              Upcoming payout: {formatWalletAmount(upcoming.amount)} · {upcoming.status}
            </span>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

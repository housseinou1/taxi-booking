import React from "react";

/**
 * Read-only entry point for YALA Zawaj membership finance.
 *
 * This screen does not read or write YALA Taxi payments, commissions, or payouts.
 * Membership prices, receipts, and subscriptions live in the YALA Zawaj database
 * and are managed through that service's finance role.
 */
const SECTIONS = [
  ["Subscription Management", "Approved prices: 200 MRU monthly, 500 MRU for 3 months (recommended), 900 MRU for 6 months, and 1,600 MRU annually. An authorized finance administrator can update them in the Zawaj ledger."],
  ["Payment Transactions", "One row per Bankily, Masrvi, or Sedad attempt, with a receipt after confirmation."],
  ["Revenue Analytics", "Succeeded totals are summed per currency inside the Zawaj ledger only."],
  ["Payment Provider Status", "Moosyl stays in sandbox until merchant eligibility is verified and live mode is approved."],
  ["Failed Payments", "Failed and cancelled attempts are listed without activating a subscription."],
  ["Refund Management", "A recorded refund ends the linked communication entitlement."],
  ["Financial Audit Logs", "Payment, subscription, and refund actions are kept on the Zawaj audit trail."],
  ["Reconciliation Reports", "Pending, succeeded, failed, cancelled, and refunded MRU totals are reported together."],
];

export default function ZawajFinanceCenter() {
  return (
    <section style={{ display: "grid", gap: 16, maxWidth: 880 }}>
      <p style={{ margin: 0 }}>
        YALA Zawaj accepts membership payments only through Bankily, Masrvi, and Sedad.
        Cash is not accepted. A subscription starts only after the Zawaj server confirms
        the payment. This page does not enable live charges.
      </p>
      <p style={{ margin: 0 }}>
        Recommendation: <strong>NO-GO</strong> for production payments. Merchant eligibility
        with Moosyl has not been verified, and live mode is off.
      </p>
      <p style={{ margin: 0 }}>
        These records stay in the YALA Zawaj ledger, separate from YALA Taxi and YALA Immo.
        Taxi ride commission is not part of this screen.
      </p>
      <div style={{ display: "grid", gap: 12 }}>
        {SECTIONS.map(([title, body]) => (
          <article key={title} style={{ border: "1px solid rgba(198,161,91,0.45)", borderRadius: 12, padding: 16 }}>
            <h2 style={{ margin: "0 0 8px", fontSize: 18 }}>{title}</h2>
            <p style={{ margin: 0 }}>{body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

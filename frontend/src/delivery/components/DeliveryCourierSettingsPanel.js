import React, { useState } from "react";

import LegalCenter from "../../legal/LegalCenter";
import DeliveryCourierCityTransfer from "./DeliveryCourierCityTransfer";
import DeliveryCourierPhoneVerification from "./DeliveryCourierPhoneVerification";
import { tr } from "../../i18nText";

const SETTINGS = [
  {
    title: "Courier profile",
    description: "Update your delivery name, phone number, city, and photo.",
    path: "/delivery/profile/edit",
  },
  {
    title: "Delivery documents",
    description: "Manage courier documents required for your delivery type.",
    path: "/delivery/documents",
  },
  {
    title: "Wallet & payouts",
    description: "Add payout details and request delivery withdrawals.",
    path: "/delivery/wallet",
  },
  {
    title: "Help & support",
    description: "Contact Yala Delivery support for orders, safety, or lost items.",
    path: "/delivery/support",
  },
  {
    title: "Legal Center",
    description: "Courier agreement, delivery rules, and signed policies.",
    path: "/delivery/courier/sign",
  },
  {
    title: "Privacy Policy",
    description: "How Yala Technologies uses your Delivery account data.",
    href: "https://yalataxi.live/privacy",
  },
  {
    title: "Delete account",
    description: "Request deletion of your Yala Delivery account and personal data.",
    href: "https://yalataxi.live/account-deletion/",
  },
];

const AUTO_ACCEPT_KEY = "yala_delivery_auto_accept";

export default function DeliveryCourierSettingsPanel() {
  const [autoAccept, setAutoAccept] = useState(() => localStorage.getItem(AUTO_ACCEPT_KEY) === "1");

  function toggleAutoAccept() {
    const next = !autoAccept;
    setAutoAccept(next);
    localStorage.setItem(AUTO_ACCEPT_KEY, next ? "1" : "0");
  }

  return (
    <div className="delivery-uber__earnings">
      <div className="delivery-uber-card">
        <h2>{tr("ui.yala_delivery_settings", "Yala Delivery settings")}</h2>
        <p>{tr("ui.manage_only_your_delivery_courier_account_taxi_driver_settin", "Manage only your Delivery courier account. Taxi Driver settings are separate.")}</p>
        <label style={{ display: "flex", justifyContent: "space-between", gap: 12, marginTop: 16 }}>
          <span>
            <strong>{tr("ui.auto_accept", "Auto Accept")}</strong>
            <p>{tr("ui.accept_eligible_delivery_requests_automatically_while_you_ar", "Accept eligible delivery requests automatically while you are online.")}</p>
          </span>
          <input type="checkbox" checked={autoAccept} onChange={toggleAutoAccept} />
        </label>
      </div>

      <DeliveryCourierPhoneVerification />
      <DeliveryCourierCityTransfer />

      <div className="delivery-uber__history-list">
        {SETTINGS.map((item) => (
          <button
            key={item.path || item.href}
            type="button"
            className="delivery-uber__history-item"
            style={{ width: "100%", textAlign: "left", cursor: "pointer" }}
            onClick={() => {
              if (item.href) {
                window.open(item.href, "_blank", "noopener,noreferrer");
                return;
              }
              window.location.href = item.path;
            }}
          >
            <div>
              <strong>{item.title}</strong>
              <p>{item.description}</p>
            </div>
            <div className="delivery-uber__history-meta">
              <span>{tr("ui.open", "Open")}</span>
            </div>
          </button>
        ))}
      </div>

      <LegalCenter app="delivery" />
    </div>
  );
}

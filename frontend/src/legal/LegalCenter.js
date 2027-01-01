import React from "react";

import "./legal-compliance.css";
import { tr } from "../i18nText";

const LEGAL_LINKS = {
  rider: [
    { labelKey: "ui.terms_conditions", labelFallback: "Terms & Conditions", href: "/terms" },
    { labelKey: "ui.privacy_policy", labelFallback: "Privacy Policy", href: "https://yalataxi.live/privacy" },
    { labelKey: "ui.refund_policy", labelFallback: "Refund Policy", href: "/terms#refunds" },
    { labelKey: "ui.delete_account", labelFallback: "Delete account", href: "https://yalataxi.live/account-deletion/" },
  ],
  driver: [
    { labelKey: "ui.driver_agreement", labelFallback: "Driver Agreement", href: "/terms#driver" },
    { labelKey: "ui.earnings_policy", labelFallback: "Earnings Policy", href: "/terms#earnings" },
    { labelKey: "ui.safety_policy", labelFallback: "Safety Policy", href: "/terms#safety" },
    { labelKey: "ui.privacy_policy", labelFallback: "Privacy Policy", href: "https://yalataxi.live/privacy" },
    { labelKey: "ui.delete_account", labelFallback: "Delete account", href: "https://yalataxi.live/account-deletion/" },
  ],
  delivery: [
    { labelKey: "ui.courier_agreement", labelFallback: "Courier Agreement", href: "/delivery/courier/sign" },
    { labelKey: "ui.delivery_rules", labelFallback: "Delivery Rules", href: "/delivery/courier/terms" },
    { labelKey: "ui.prohibited_items_policy", labelFallback: "Prohibited Items Policy", href: "/delivery/courier/terms#prohibited" },
    { labelKey: "ui.customer_terms", labelFallback: "Customer Terms", href: "/delivery/customer/terms" },
    { labelKey: "ui.privacy_policy", labelFallback: "Privacy Policy", href: "https://yalataxi.live/privacy" },
    { labelKey: "ui.delete_account", labelFallback: "Delete account", href: "https://yalataxi.live/account-deletion/" },
  ],
  admin: [
    { labelKey: "ui.legal_center", labelFallback: "Legal center", href: "/delivery-admin?tab=legal" },
    { labelKey: "ui.compliance_logs", labelFallback: "Compliance logs", href: "/delivery-admin?tab=legal" },
    { labelKey: "ui.signed_agreements", labelFallback: "Signed agreements", href: "/delivery-admin?tab=legal" },
  ],
};

export default function LegalCenter({ app = "delivery" }) {
  const links = LEGAL_LINKS[app] || LEGAL_LINKS.delivery;

  return (
    <div className="yala-legal-center">
      <div className="yala-legal-center__card">
        <h3>{tr("ui.legal_center", "Legal Center")}</h3>
        <p style={{ margin: "0 0 12px", color: "#6b7280", fontSize: 14 }}>
          {tr("ui.review_yala_policies_and_signed_agreements", "Review Yala policies and signed agreements.")}
        </p>
        <div className="yala-legal-center__links">
          {links.map((item) => (
            <a
              key={item.href}
              href={item.href}
              {...(item.href.startsWith("http")
                ? { target: "_blank", rel: "noopener noreferrer" }
                : {})}
            >
              {tr(item.labelKey, item.labelFallback)}
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}

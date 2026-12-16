import React from "react";
import { useTranslation } from "react-i18next";

import CourierSubpageShell from "./CourierSubpageShell";
import DeliveryPayoutPanel from "./DeliveryPayoutPanel";
import { sectionCopy } from "./deliverySectionCopy";
import "./delivery-courier-flow.css";
import "./delivery-courier-sections.css";

export default function DeliveryCourierBankPage() {
  const { i18n } = useTranslation();
  const copy = sectionCopy(i18n.language);

  return (
    <CourierSubpageShell title={copy.wallet} activeNav="wallet">
      <DeliveryPayoutPanel />
    </CourierSubpageShell>
  );
}

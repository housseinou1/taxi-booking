import React, { Suspense } from "react";

import { DeliveryUberPage } from "./DeliveryUberLayout";
import "./delivery-uber.css";
import { tr } from "../i18nText";

const LazyCourierSettings = React.lazy(() => import("./components/DeliveryCourierSettingsPanel"));

export default function DeliveryCourierSettings() {
  return (
    <DeliveryUberPage
      title={tr("common.settings", "Settings")}
      onBack={() => {
        window.location.href = "/delivery/account";
      }}
    >
      <Suspense fallback={<p className="delivery-uber__empty">{tr("ui.loading_settings", "Loading settings...")}</p>}>
        <LazyCourierSettings />
      </Suspense>
    </DeliveryUberPage>
  );
}

import React from "react";
import { useTranslation } from "react-i18next";

import { COURIER_NAV_ITEMS } from "../courierNavItems";
import CourierNavIcon from "./CourierNavIcon";

function navigateTo(path) {
  window.history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export default function CourierBottomNav({
  activeNav,
  navClassName = "cce-nav",
  buttonClassName = "cce-nav__btn",
  labelClassName = "",
  ariaLabel = "Delivery navigation",
}) {
  const { t } = useTranslation();
  return (
    <nav className={navClassName} aria-label={t("delivery.nav.label", ariaLabel)}>
      {COURIER_NAV_ITEMS.map((item) => (
        <button
          key={item.key}
          type="button"
          className={[buttonClassName, activeNav === item.key ? "is-active" : ""].filter(Boolean).join(" ")}
          onClick={() => navigateTo(item.href)}
          aria-current={activeNav === item.key ? "page" : undefined}
        >
          <CourierNavIcon name={item.icon} />
          <span className={labelClassName}>{t(`delivery.nav.${item.key}`, item.label)}</span>
        </button>
      ))}
    </nav>
  );
}

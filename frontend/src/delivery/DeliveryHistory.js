import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { API_URL } from "../apiConfig";
import CourierSubpageShell from "./CourierSubpageShell";
import { apiRequest } from "./DeliveryShared";
import { filterOrders, ORDER_SECTIONS, ordersForSection } from "./deliveryOrderGroups";
import { formatMru, sectionCopy, sectionLanguage, statusLabel } from "./deliverySectionCopy";
import "./delivery-courier-flow.css";
import "./delivery-courier-sections.css";

const SECTION_LABEL = {
  new: "newRequests",
  accepted: "accepted",
  progress: "inProgress",
  completed: "completed",
  cancelled: "cancelled",
  history: "history",
};

function whenOf(order) {
  const value = order.delivered_at || order.updated_at || order.created_at;
  if (!value) return "";
  return new Date(value).toLocaleString();
}

function landmark(order) {
  const notes = [order.customer_notes, order.package_description].filter(Boolean).join(" · ");
  return notes;
}

export default function DeliveryHistory() {
  const { i18n } = useTranslation();
  const copy = sectionCopy(i18n.language);
  const [orders, setOrders] = useState([]);
  const [section, setSection] = useState("new");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest(`${API_URL}/deliveries/mine/`);
      const rows = Array.isArray(data) ? data : [];
      rows.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
      setOrders(rows);
    } catch (err) {
      setError(err.message || copy.noOrders);
    } finally {
      setLoading(false);
    }
  }, [copy.noOrders]);

  useEffect(() => {
    load();
  }, [load]);

  const categories = useMemo(() => {
    return Array.from(new Set(orders.map((order) => order.service_category).filter(Boolean)));
  }, [orders]);

  const visible = filterOrders(ordersForSection(orders, section), query, category);
  const active = ["requested", "accepted", "courier_arriving", "picked_up", "in_transit", "delivering"];

  return (
    <CourierSubpageShell title={copy.orders} activeNav="orders">
      <div className="yds-toolbar">
        <label>
          {copy.searchOrders}
          <input
            type="search"
            value={query}
            placeholder={copy.searchPlaceholder}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label>
          {copy.orders}
          <select value={section} onChange={(event) => setSection(event.target.value)}>
            {ORDER_SECTIONS.map((item) => (
              <option key={item.key} value={item.key}>
                {copy[SECTION_LABEL[item.key]]} ({ordersForSection(orders, item.key).length})
              </option>
            ))}
          </select>
        </label>
        <label>
          {copy.category}
          <select value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="all">{copy.allCategories}</option>
            {categories.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
        </label>
      </div>

      {error ? <p className="yds-error">{error}</p> : null}
      {loading ? <p>{copy.loading}</p> : null}
      {!loading && visible.length === 0 ? <p className="yds-note">{copy.noOrders}</p> : null}

      {visible.map((order) => {
        const tone = order.status === "cancelled" || order.status === "delivery_exception" ? "is-danger" : "";
        const phone = order.recipient_phone || order.customer_phone || "";
        return (
          <article className="yds-order" key={order.id} dir={sectionLanguage(i18n.language) === "ar" ? "rtl" : "ltr"}>
            <header>
              <strong>{copy.reference} YD-{order.id}</strong>
              <span className={`yds-badge ${tone}`}>{statusLabel(i18n.language, order.status)}</span>
            </header>
            <p>{copy.category}: {order.service_category || order.package_type || copy.notRecorded}</p>
            <p>{copy.pickup}: {order.pickup || copy.notRecorded}</p>
            <p>{copy.destination}: {order.destination || copy.notRecorded}</p>
            {landmark(order) ? <p>{landmark(order)}</p> : null}
            <p>{copy.distance}: {order.distance_km || "0"} km</p>
            <p>{copy.amount}: {formatMru(order.fare)}</p>
            <p>{copy.courierEarnings}: {formatMru(order.driver_earning)}</p>
            <p>{copy.when}: {whenOf(order) || copy.notRecorded}</p>
            {phone ? (
              <p>{copy.contact}: <a href={`tel:${phone}`}>{phone}</a></p>
            ) : null}
            {active.includes(order.status) ? (
              <button
                type="button"
                className="yds-btn"
                onClick={() => {
                  window.history.pushState(null, "", "/delivery/courier");
                  window.dispatchEvent(new PopStateEvent("popstate"));
                }}
              >
                {copy.openTracking}
              </button>
            ) : null}
          </article>
        );
      })}
    </CourierSubpageShell>
  );
}

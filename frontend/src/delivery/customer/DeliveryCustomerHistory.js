import React, { useCallback, useEffect, useState } from "react";

import { API_URL } from "../../apiConfig";
import YalaEmptyState from "../../components/YalaEmptyState";
import YalaErrorState from "../../components/YalaErrorState";
import YalaLoadingState from "../../components/YalaLoadingState";
import { formatMoney } from "../../marketConfig";
import { apiRequest } from "../DeliveryShared";
import { tr } from "../../i18nText";

const STATUS_LABELS = {
  delivered: "Delivered",
  cancelled: "Cancelled",
  requested: "Requested",
  accepted: "Accepted",
  picked_up: "Picked up",
  in_transit: "In transit",
  delivering: "Delivering",
};

export default function DeliveryCustomerHistory({ onBack, onOpen, onSupport }) {
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadHistory = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      if (!localStorage.getItem("access")) {
        setDeliveries([]);
        setError(tr("ui.sign_in_with_your_yala_rider_account_to_see_your_deliveries", "Sign in with your YALA Rider account to see your deliveries."));
        return;
      }
      const data = await apiRequest(`${API_URL}/deliveries/mine/`);
      setDeliveries(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || tr("ui.could_not_load_order_history", "Could not load order history."));
      setDeliveries([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  return (
    <div className="delivery-home">
      <div className="delivery-home__section-head">
        <h2>{tr("ui.your_orders", "Your orders")}</h2>
        <div>
          {onSupport ? (
            <button type="button" className="delivery-track__secondary-btn" onClick={onSupport}>{tr("ui.customer_support", "Customer support")}</button>
          ) : null}
          <button type="button" className="delivery-track__secondary-btn" onClick={onBack}>{tr("common.back", "Back")}</button>
        </div>
      </div>

      {loading ? <YalaLoadingState label="Loading your orders…" compact /> : null}
      {!loading && error ? (
        <YalaErrorState message={error} onRetry={loadHistory} />
      ) : null}
      {!loading && !error && !deliveries.length ? (
        <YalaEmptyState
          icon="🛍️"
          title={tr("ui.no_orders_yet", "No orders yet")}
          message="Place your first order from the home screen."
          actionLabel="Browse stores"
          onAction={onBack}
        />
      ) : null}

      <div className="delivery-uber__history-list">
        {deliveries.map((item) => (
          <article key={item.id} className="delivery-uber__history-item">
            <div>
              <strong>#{item.id}</strong>
              <p>{item.pickup || "Pickup"} → {item.destination || "Destination"}</p>
              <small>{STATUS_LABELS[item.status] || item.status}</small>
            </div>
            <div className="delivery-uber__history-meta">
              <span>{formatMoney(item.fare || item.total || 0)}</span>
              <small>
                {item.created_at
                  ? new Date(item.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })
                  : ""}
              </small>
              {onOpen && item.status === "delivered" ? (
                <button type="button" className="delivery-track__secondary-btn" onClick={() => onOpen(item)}>{tr("riderHistory.receipt", "Receipt")}</button>
              ) : null}
              {onOpen && !["delivered", "cancelled"].includes(item.status) ? (
                <button type="button" className="delivery-track__secondary-btn" onClick={() => onOpen(item)}>{tr("ui.track", "Track")}</button>
              ) : null}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

import React, { useCallback, useEffect, useMemo, useState } from "react";

import { KPICard, StatusChip } from "../components/library";
import { tr } from "../../i18nText";
import {
  activateWalkingConfig,
  deactivateWalkingConfig,
  fetchWalkingConfig,
  fetchWalkingCouriers,
  updateWalkingConfig,
} from "./deliveryApi";

const STATUS_TONES = {
  proposed: "info",
  approved: "info",
  active: "success",
  archived: "neutral",
  missing: "neutral",
};

const LIMIT_FIELDS = [
  { key: "max_distance_km", label: "Max distance (km)" },
  { key: "max_weight_kg", label: "Max weight (kg)" },
  { key: "min_courier_age", label: "Minimum courier age" },
  { key: "search_radius_km", label: "Pickup search radius (km)" },
];

export default function WalkingCourierPanel() {
  const [config, setConfig] = useState(null);
  const [couriers, setCouriers] = useState({ count: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [editLimits, setEditLimits] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cfg, roster] = await Promise.all([
        fetchWalkingConfig(),
        fetchWalkingCouriers({ page_size: 1 }).catch(() => ({ count: 0 })),
      ]);
      setConfig(cfg);
      setCouriers(roster || { count: 0 });
      setEditLimits({
        max_distance_km: cfg?.max_distance_km ?? "2",
        max_weight_kg: cfg?.max_weight_kg ?? "5",
        min_courier_age: cfg?.min_courier_age ?? "18",
        search_radius_km: cfg?.search_radius_km ?? "1.5",
      });
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const tiers = useMemo(() => {
    const raw = config?.tiers;
    if (Array.isArray(raw) && raw.length) return raw;
    return [
      { max_distance_km: "0.5", customer_price: "40", courier_earning: "32" },
      { max_distance_km: "1", customer_price: "50", courier_earning: "40" },
      { max_distance_km: "1.5", customer_price: "60", courier_earning: "48" },
      { max_distance_km: "2", customer_price: "70", courier_earning: "56" },
    ];
  }, [config]);

  const status = config?.status || "missing";
  const isOperational = Boolean(config?.is_active && status === "active");

  const saveProposal = async () => {
    setSaving(true);
    setNotice("");
    try {
      const updated = await updateWalkingConfig({
        max_distance_km: editLimits.max_distance_km,
        max_weight_kg: editLimits.max_weight_kg,
        min_courier_age: editLimits.min_courier_age,
        search_radius_km: editLimits.search_radius_km,
      });
      setConfig(updated);
      setNotice("Proposed rate card saved — nothing is live until activation.");
    } catch (err) {
      setNotice(err?.response?.data?.error || tr("ui.unable_to_save_the_rate_card", "Unable to save the rate card."));
    } finally {
      setSaving(false);
    }
  };

  const activate = async () => {
    if (!window.confirm("Activate the walking courier rate card? Customers will be able to book walking deliveries.")) {
      return;
    }
    setSaving(true);
    setNotice("");
    try {
      const updated = await activateWalkingConfig();
      setConfig(updated);
      setNotice("Walking courier rate card is now live.");
    } catch (err) {
      setNotice(err?.response?.data?.error || tr("ui.activation_refused", "Activation refused."));
    } finally {
      setSaving(false);
    }
  };

  const deactivate = async () => {
    if (!window.confirm("Deactivate walking courier bookings?")) {
      return;
    }
    setSaving(true);
    setNotice("");
    try {
      const updated = await deactivateWalkingConfig();
      setConfig(updated);
      setNotice("Walking courier bookings are now disabled.");
    } catch (err) {
      setNotice(err?.response?.data?.error || tr("ui.unable_to_deactivate", "Unable to deactivate."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="courier-docs walking-courier-panel" aria-label="Walking courier rate card">
      <div className="courier-docs__section-head">
        <div>
          <h2>Walking Courier rate card</h2>
          <p className="courier-docs__hint">
            Fixed MRU prices for neighbourhood deliveries. Activation requires an
            explicit approval — proposed changes never affect customers.
          </p>
        </div>
        <StatusChip tone={STATUS_TONES[status] || "neutral"} label={status} />
      </div>

      <div className="courier-docs__kpis">
        <KPICard
          label="Operational"
          value={isOperational ? "Live" : "Inactive"}
          loading={loading}
          error={error ? String(error?.message || error) : null}
          onRefresh={load}
        />
        <KPICard
          label="Walking couriers"
          value={couriers?.count ?? 0}
          loading={loading}
          error={error ? String(error?.message || error) : null}
          onRefresh={load}
        />
      </div>

      <table className="courier-docs__table walking-courier-panel__tiers">
        <thead>
          <tr>
            <th>Distance</th>
            <th>Customer price</th>
            <th>Courier earning (80%)</th>
            <th>YALA commission (20%)</th>
          </tr>
        </thead>
        <tbody>
          {tiers.map((tier) => {
            const price = Number(tier.customer_price ?? tier.customerPrice ?? 0);
            const earning = Number(tier.courier_earning ?? tier.courierEarning ?? 0);
            return (
              <tr key={tier.max_distance_km ?? tier.maxDistanceKm}>
                <td>≤ {tier.max_distance_km ?? tier.maxDistanceKm} km</td>
                <td>{price} MRU</td>
                <td>{earning} MRU</td>
                <td>{price - earning} MRU</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="walking-courier-panel__limits">
        {LIMIT_FIELDS.map((field) => (
          <label key={field.key} className="walking-courier-panel__limit">
            <span>{field.label}</span>
            <input
              type="number"
              min="0"
              step="0.1"
              value={editLimits[field.key] ?? ""}
              onChange={(event) =>
                setEditLimits((prev) => ({ ...prev, [field.key]: event.target.value }))
              }
              disabled={loading || saving || status === "active"}
            />
          </label>
        ))}
      </div>

      <div className="walking-courier-panel__actions">
        <button
          type="button"
          className="ys-btn ys-btn-secondary"
          onClick={saveProposal}
          disabled={loading || saving || status === "active"}
        >
          Save proposal
        </button>
        {isOperational ? (
          <button
            type="button"
            className="ys-btn ys-btn-danger"
            onClick={deactivate}
            disabled={loading || saving}
          >
            Deactivate bookings
          </button>
        ) : (
          <button
            type="button"
            className="ys-btn ys-btn-primary"
            onClick={activate}
            disabled={loading || saving || status === "missing"}
          >
            Approve &amp; activate
          </button>
        )}
      </div>

      {notice ? <p className="walking-courier-panel__notice">{notice}</p> : null}
    </section>
  );
}

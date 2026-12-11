import React, { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { applyDeliveryAreaToForm } from "../deliveryLocationUtils";
import { DEFAULT_DELIVERY_CITY, MAURITANIA_WILAYAS } from "../deliveryCities";
import { getCustomerCategory } from "../deliveryCustomerCategories";
import { DELIVERY_VEHICLE_TYPES, getDeliveryVehicleLabel } from "../deliveryVehicleTypes";
import { WALKING_DEFAULT_MAX_DISTANCE_KM, WALKING_DEFAULT_MAX_WEIGHT_KG } from "../deliveryWalking";
import { emptyInstructions, instructionsFromDefaults } from "../deliveryInstructionUtils";
import { getDeliveryInstructionDefaults } from "../../security/securityApi";
import "../delivery-mauritania.css";

const PACKAGE_CHOICES = [
  { key: "documents", label: "Documents", category: "documents" },
  { key: "food", label: "Food", category: "food" },
  { key: "groceries", label: "Groceries", category: "grocery" },
  { key: "parcels", label: "Parcels", category: "package" },
  { key: "other", label: "Other", category: "package" },
];

const SIZE_CHOICES = [
  { key: "small", label: "Small" },
  { key: "medium", label: "Medium" },
  { key: "large", label: "Large" },
];

export default function DeliveryRequestScreen({
  form,
  category,
  selectedMethod = "motorcycle",
  onSelectMethod,
  onChange,
  onCategoryChange,
  onContinue,
  onBack,
}) {
  const { t, i18n } = useTranslation();
  const categoryMeta = getCustomerCategory(category);
  const deliveryMethods = ["walking", "bicycle", "motorcycle", "car"]
    .map((key) => DELIVERY_VEHICLE_TYPES.find((item) => item.key === key))
    .filter(Boolean);
  const walkingBlocked =
    !["document", "small"].includes((form.package_type || "small").toLowerCase())
    || Number(form.weight_kg || 0) > WALKING_DEFAULT_MAX_WEIGHT_KG;
  const formRef = useRef(form);
  formRef.current = form;

  useEffect(() => {
    if (walkingBlocked && selectedMethod === "walking") {
      onSelectMethod?.("motorcycle");
    }
  }, [walkingBlocked, selectedMethod, onSelectMethod]);

  useEffect(() => {
    getDeliveryInstructionDefaults()
      .then((defaults) => {
        onChange({
          ...formRef.current,
          dropoff_instructions: instructionsFromDefaults(defaults),
          recipient_alt_phone: defaults?.recipient_alt_phone || formRef.current.recipient_alt_phone || "",
        });
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (field, value) => {
    if (field === "pickup" || field === "destination") {
      onChange(applyDeliveryAreaToForm(form, field, value));
      return;
    }
    onChange({ ...form, [field]: value });
  };

  return (
    <div className="delivery-dash__form-screen">
      <div className="delivery-dash__screen-head">
        <button type="button" className="delivery-dash__back" onClick={onBack} aria-label="Back">
          ←
        </button>
        <div>
          <h2>{t("delivery.home.reviewDelivery", "Delivery details")}</h2>
          <p>{categoryMeta.description}</p>
        </div>
      </div>

      <label className="delivery-dash__field">
        <span>{t("delivery.walking.pickupAddress", "Pickup location")}</span>
        <input
          value={form.pickup}
          onChange={(e) => update("pickup", e.target.value)}
          placeholder={`Pickup in ${form.service_city || DEFAULT_DELIVERY_CITY}`}
          required
        />
      </label>
      <label className="delivery-dash__field">
        <span>{t("delivery.walking.deliveryAddress", "Drop-off location")}</span>
        <input
          value={form.destination}
          onChange={(e) => update("destination", e.target.value)}
          placeholder="Where should we deliver?"
          required
        />
      </label>
      <label className="delivery-dash__field">
        <span>City</span>
        <select value={form.service_city} onChange={(e) => update("service_city", e.target.value)}>
          {MAURITANIA_WILAYAS.map((entry) => (
            <optgroup key={entry.wilaya} label={entry.wilaya}>
              {entry.cities.map((city) => (
                <option key={city.label} value={city.label}>{city.label}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>

      <p className="delivery-dash__section-label">{t("delivery.home.packageType", "Package type")}</p>
      <div className="delivery-dash__choice-row">
        {PACKAGE_CHOICES.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`delivery-dash__choice${form.package_description === item.key ? " is-selected" : ""}`}
            onClick={() => onCategoryChange?.(item.category, { package_description: item.key })}
          >
            {t(`delivery.home.${item.key}`, item.label)}
          </button>
        ))}
      </div>

      <p className="delivery-dash__section-label">{t("delivery.home.packageSize", "Package size")}</p>
      <div className="delivery-dash__choice-row">
        {SIZE_CHOICES.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`delivery-dash__choice${(form.package_type || "small") === item.key ? " is-selected" : ""}`}
            onClick={() => update("package_type", item.key)}
          >
            {t(`delivery.home.${item.key}`, item.label)}
          </button>
        ))}
      </div>
      {form.package_type === "large" || selectedMethod === "walking" ? (
        <label className="delivery-dash__field">
          <span>Package weight (kg)</span>
          <input
            inputMode="decimal"
            value={form.weight_kg || ""}
            onChange={(e) => update("weight_kg", e.target.value)}
            placeholder="Required for large packages"
          />
        </label>
      ) : null}

      <p className="delivery-dash__section-label">{t("delivery.home.deliveryMethod", "Delivery method")}</p>
      <div className="delivery-dash__choice-row">
        {deliveryMethods.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`delivery-dash__choice${selectedMethod === item.key ? " is-selected" : ""}`}
            disabled={item.key === "walking" && walkingBlocked}
            onClick={() => {
              if (item.key === "walking" && walkingBlocked) return;
              onSelectMethod?.(item.key);
            }}
          >
            {item.icon} {getDeliveryVehicleLabel(item.key, i18n.language)}
          </button>
        ))}
      </div>
      <p className="delivery-dash__hint">
        {t(
          "delivery.home.walkingLimits",
          "Walking Courier stays limited to 2 km and 5 kg. Package size does not raise those limits."
        )}
      </p>

      <label className="delivery-dash__field">
        <span>{t("delivery.home.recipientName", "Recipient name")}</span>
        <input value={form.recipient_name} onChange={(e) => update("recipient_name", e.target.value)} required />
      </label>
      <label className="delivery-dash__field">
        <span>{t("delivery.home.recipientPhone", "Recipient phone number")}</span>
        <input
          value={form.recipient_phone}
          onChange={(e) => update("recipient_phone", e.target.value)}
          placeholder="+222"
          required
        />
      </label>
      <label className="delivery-dash__field">
        <input
          type="checkbox"
          checked={Boolean(form.is_fragile)}
          onChange={(e) => update("is_fragile", e.target.checked)}
        /> Fragile item
      </label>
      <label className="delivery-dash__field">
        <span>{t("delivery.home.additionalInstructions", "Additional instructions")}</span>
        <textarea
          value={form.customer_notes || ""}
          onChange={(e) => {
            const notes = e.target.value;
            onChange({
              ...form,
              customer_notes: notes,
              dropoff_instructions: {
                ...(form.dropoff_instructions || emptyInstructions()),
                extra_instructions: notes,
              },
            });
          }}
          placeholder={t("delivery.home.instructionsPlaceholder", "Landmark, mosque, shop, or building description")}
          rows={3}
        />
      </label>

      <button type="button" className="delivery-dash__confirm-btn" onClick={onContinue}>
        {t("delivery.home.reviewDelivery", "Review delivery")}
      </button>
    </div>
  );
}

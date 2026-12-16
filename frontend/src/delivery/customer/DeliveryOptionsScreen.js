import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import DeliveryCustomerTermsAcceptance from "../components/DeliveryCustomerTermsAcceptance";
import { API_URL } from "../../apiConfig";
import { apiRequest } from "../DeliveryShared";
import { DELIVERY_VEHICLE_TYPES } from "../deliveryVehicleTypes";
import { fetchServerCourierFares } from "../deliveryPricing";
import { getDefaultCourierType } from "../deliveryCourierRouting";
import { isWalkingEligible, WALKING_DEFAULT_MAX_DISTANCE_KM, WALKING_DEFAULT_MAX_WEIGHT_KG } from "../deliveryWalking";
import { mapCategoryToApi } from "../deliveryCustomerCategories";
import PaymentMethodSelector from "../../payments/components/PaymentMethodSelector";
import { DELIVERY_PREPAY_METHODS } from "../../payments/paymentMethods";
import { phoneVerificationMessage } from "../../geo/placeSearch";
import "../../geo/GeoAddressFields.css";

export default function DeliveryOptionsScreen({
  form,
  category,
  distanceKm,
  selectedOption,
  onSelectOption,
  paymentSelection,
  onPaymentSelectionChange,
  onConfirm,
  onBack,
  busy = false,
  error = "",
  phoneGate = false,
  onPhoneVerified,
  showTermsAcceptance = false,
  termsChecked = false,
  privacyChecked = false,
  onTermsCheckedChange,
  onPrivacyCheckedChange,
}) {
  const packageType = form.package_type || "small";
  // The provider's API value. Empty while the selection is incomplete (Mobile
  // Money chosen but no provider yet) — which blocks the confirm button below.
  const paymentMethod = paymentSelection?.method || "";
  const [fareOptions, setFareOptions] = useState([]);
  const [walkingConfig, setWalkingConfig] = useState({ available: false });
  const { t, i18n } = useTranslation();
  const [phoneCode, setPhoneCode] = useState("");
  const [phoneMessage, setPhoneMessage] = useState("");
  const [phoneBusy, setPhoneBusy] = useState("");

  useEffect(() => {
    let cancelled = false;
    apiRequest(`${API_URL}/deliveries/walking/config/`)
      .then((data) => {
        if (!cancelled) setWalkingConfig(data || { available: false });
      })
      .catch(() => {
        if (!cancelled) setWalkingConfig({ available: false });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const walkingAvailable = Boolean(walkingConfig?.available);
  const maxDistanceKm = Number(walkingConfig?.max_distance_km || WALKING_DEFAULT_MAX_DISTANCE_KM);
  const maxWeightKg = Number(walkingConfig?.max_weight_kg || WALKING_DEFAULT_MAX_WEIGHT_KG);
  const includeWalking =
    walkingAvailable &&
    isWalkingEligible({
      serviceCategory: mapCategoryToApi(category),
      packageType,
      distanceKm,
      weightKg: form.weight_kg,
      maxDistanceKm,
      maxWeightKg,
    });

  useEffect(() => {
    let cancelled = false;
    fetchServerCourierFares({
      serviceCategory: mapCategoryToApi(category),
      packageType,
      distanceKm,
      fragile: form.is_fragile,
      urgent: form.is_urgent,
      weightKg: form.weight_kg || null,
      promoCode: form.promo_code || "",
      includeWalking,
    }).then((options) => {
      if (!cancelled) setFareOptions(options);
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [category, packageType, distanceKm, form.is_fragile, form.is_urgent, form.weight_kg, form.promo_code, includeWalking]);

  const localOptions = useMemo(
    () => fareOptions,
    [fareOptions]
  );

  const selectedFare = localOptions.find((item) => item.key === selectedOption) || localOptions[0];

  useEffect(() => {
    const allowed = localOptions.map((item) => item.key);
    if (!allowed.includes(selectedOption)) {
      onSelectOption(getDefaultCourierType(packageType));
    }
  }, [packageType, localOptions, onSelectOption, selectedOption]);

  const sendPhoneCode = async () => {
    setPhoneBusy("send");
    setPhoneMessage("");
    try {
      await apiRequest(`${API_URL}/auth/phone/request-code/`, { method: "POST" });
      setPhoneMessage(t("geo.codeSent", "Verification code sent."));
    } catch (err) {
      setPhoneMessage(err.message);
    } finally {
      setPhoneBusy("");
    }
  };

  const verifyPhoneCode = async () => {
    setPhoneBusy("verify");
    setPhoneMessage("");
    try {
      const data = await apiRequest(`${API_URL}/auth/phone/verify/`, {
        method: "POST",
        body: JSON.stringify({ code: phoneCode }),
      });
      if (!data.phone_verified) return;
      try {
        const user = JSON.parse(localStorage.getItem("user") || "{}");
        localStorage.setItem("user", JSON.stringify({ ...user, phone_verified: true }));
      } catch (_err) {
        // The server status is the one that allows the order.
      }
      setPhoneCode("");
      onPhoneVerified?.();
    } catch (err) {
      setPhoneMessage(err.message);
    } finally {
      setPhoneBusy("");
    }
  };

  const methodOrder = ["walking", "bicycle", "motorcycle", "car"];
  const courierCards = methodOrder
    .map((key) => DELIVERY_VEHICLE_TYPES.find((vehicle) => vehicle.key === key))
    .filter(Boolean)
    .map((vehicle) => {
      const fare = localOptions.find((item) => item.key === vehicle.key);
      return { ...vehicle, fare };
    })
    .filter((item) => item.fare && item.fare.total !== undefined);

  return (
    <div className="delivery-dash__form-screen">
      <div className="delivery-dash__screen-head">
        <button type="button" className="delivery-dash__back" onClick={onBack} aria-label={t("common.back", "Back")}>
          ←
        </button>
        <div>
          <h2>{t("delivery.home.confirmDelivery", "Confirm delivery")}</h2>
          <p>{form.pickup || "Pickup"} → {form.destination || "Drop-off"} · {distanceKm} km</p>
        </div>
      </div>

      <div className="delivery-dash__courier-list" role="list">
        {courierCards.map((option) => {
          const active = selectedOption === option.key;
          const fare = option.fare;
          const isWalking = option.key === "walking";
          return (
            <button
              key={option.key}
              type="button"
              role="listitem"
              className={`delivery-dash__courier-card ${active ? "is-selected" : ""}`}
              onClick={() => onSelectOption(option.key)}
            >
              <span className="delivery-dash__courier-icon" aria-hidden>
                {option.icon}
              </span>
              <span className="delivery-dash__courier-body">
                <strong>
                  {isWalking
                    ? t("delivery.walking.label", "Walking Courier")
                    : option.label}
                </strong>
                <span className="delivery-dash__courier-meta">
                  <span>{fare.etaMinutes} min {t("delivery.walking.etaSuffix", "walking time")}</span>
                  <span>{distanceKm} {t("delivery.walking.km", "km")}</span>
                </span>
                <small style={{ display: "block", marginTop: 4, fontSize: 12, color: "#6b7280" }}>
                  {isWalking
                    ? t("delivery.walking.bestFor", "Neighbourhood deliveries up to {{distance}} km and {{weight}} kg, electronic payment only.", {
                        distance: maxDistanceKm,
                        weight: maxWeightKg,
                      })
                    : `${t("delivery.walking.bestForLabel", "Best for")}: ${option.description}`}
                </small>
              </span>
              <span className="delivery-dash__courier-price">
                {fare.total}
                <small>MRU</small>
              </span>
              <span className="delivery-dash__courier-check" aria-hidden />
            </button>
          );
        })}
      </div>

      <section className="delivery-dash__payment-section">
        <PaymentMethodSelector
          idPrefix="delivery-options-payment"
          value={paymentSelection}
          onChange={onPaymentSelectionChange}
          availableMethods={DELIVERY_PREPAY_METHODS}
          amount={selectedFare?.total ?? 0}
          currency="MRU"
          disabled={busy}
        />
      </section>

      <div className="delivery-dash__sticky-confirm">
        {phoneGate ? (
          <div className="geo-address__note" role="alert">
            <p>{phoneVerificationMessage(i18n.language)}</p>
            <div className="geo-address__actions">
              <button type="button" onClick={sendPhoneCode} disabled={phoneBusy === "send"}>
                {t("geo.sendCode", "Send code")}
              </button>
              <input
                value={phoneCode}
                onChange={(event) => setPhoneCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                aria-label={t("geo.verificationCode", "Verification code")}
              />
              <button type="button" onClick={verifyPhoneCode} disabled={phoneBusy === "verify" || phoneCode.length !== 6}>
                {t("geo.verifyPhone", "Verify phone")}
              </button>
            </div>
            {phoneMessage ? <p>{phoneMessage}</p> : null}
          </div>
        ) : null}
        {error && !phoneGate ? <p className="geo-address__note" role="alert">{error}</p> : null}
        {showTermsAcceptance ? (
          <DeliveryCustomerTermsAcceptance
            termsChecked={termsChecked}
            privacyChecked={privacyChecked}
            onTermsChange={onTermsCheckedChange}
            onPrivacyChange={onPrivacyCheckedChange}
            returnPath="/delivery"
            disabled={busy}
          />
        ) : null}
        <button
          type="button"
          className="delivery-dash__confirm-btn delivery-dash__confirm-btn--pay"
          onClick={onConfirm}
          disabled={busy || !paymentMethod || (showTermsAcceptance && (!termsChecked || !privacyChecked))}
          aria-busy={busy}
        >
          {t("delivery.home.confirmDelivery", "CONFIRM DELIVERY")}
        </button>
      </div>
    </div>
  );
}

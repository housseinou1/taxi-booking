import React, { useState } from "react";

import { API_URL } from "../apiConfig";
import { isDeliveryUberUI } from "../native/platform";
import DeliveryCourierTypeSelect from "./components/DeliveryCourierTypeSelect";
import { isBicycleCourier, isMotorVehicleCourier } from "./deliveryDocumentReview";
import { DeliveryHeader } from "./DeliveryShared";
import { DeliveryUberPage } from "./DeliveryUberLayout";
import "./Delivery.css";
import "./delivery-uber.css";
import "./delivery-customer-dashboard.css";
import "./delivery-courier-onboarding.css";

import { LEGAL_VERSION } from "../legal/legalVersions";

const courierTerms = [
  "I confirm that my identity, contact details, and delivery vehicle information are accurate.",
  "I agree to follow Mauritania traffic laws and deliver packages safely and on time.",
  "I will treat customer orders, addresses, and payments with care and confidentiality.",
  "I understand Yala may verify my documents and approve or suspend my courier account.",
  "I agree to use in-app support and emergency tools responsibly.",
];

function getVehicleLabels(deliveryVehicleType) {
  if (deliveryVehicleType === "motorcycle") {
    return {
      section: "Motorcycle details",
      make: "Motorcycle make",
      model: "Motorcycle model",
      color: "Motorcycle color",
    };
  }
  return {
    section: "Vehicle details",
    make: "Vehicle make",
    model: "Vehicle model",
    color: "Vehicle color",
  };
}

export default function DeliveryCourierVehicleSetup() {
  const [deliveryVehicleType, setDeliveryVehicleType] = useState("");
  const [formData, setFormData] = useState({
    phone_number: "",
    vehicle_make: "",
    vehicle_model: "",
    vehicle_color: "",
    plate_number: "",
    operating_neighborhood: "",
    date_of_birth: "",
    courier_identity_type: "national_id",
    courier_identity_number: "",
  });
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [safetyRulesAccepted, setSafetyRulesAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const uberUI = isDeliveryUberUI();
  const walkingCourier = deliveryVehicleType === "walking";
  const requiresVehicleFields = isMotorVehicleCourier(deliveryVehicleType);
  const vehicleLabels = getVehicleLabels(deliveryVehicleType);

  const handleChange = (event) => {
    setFormData((current) => ({
      ...current,
      [event.target.name]: event.target.value,
    }));
  };

  const submitSetup = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");

    if (!deliveryVehicleType) {
      setError("Select walking, bicycle, motorcycle, or vehicle/car to continue.");
      return;
    }

    if (!termsAccepted) {
      setError("Please accept the courier terms and conditions.");
      return;
    }

    if (!formData.phone_number.trim()) {
      setError("Phone number is required.");
      return;
    }

    if (walkingCourier) {
      if (!formData.operating_neighborhood.trim()) {
        setError("Enter the neighbourhood where you will deliver.");
        return;
      }
      if (!formData.date_of_birth) {
        setError("Enter your date of birth.");
        return;
      }
      if (!formData.courier_identity_number.trim()) {
        setError("Enter your National ID or passport number.");
        return;
      }
      if (!safetyRulesAccepted) {
        setError("Accept the walking delivery safety rules to continue.");
        return;
      }
    }

    if (requiresVehicleFields) {
      if (!formData.vehicle_make.trim() || !formData.vehicle_model.trim()) {
        setError("Please enter the make and model.");
        return;
      }
      if (!formData.vehicle_color.trim()) {
        setError("Color is required.");
        return;
      }
      if (!formData.plate_number.trim()) {
        setError("Please enter your plate number.");
        return;
      }
    }

    try {
      setLoading(true);
      const body = new FormData();
      body.append("terms_accepted", "true");
      body.append("terms_version", LEGAL_VERSION.courier);
      body.append("delivery_vehicle_type", deliveryVehicleType);
      body.append("phone_number", formData.phone_number.trim());

      if (requiresVehicleFields) {
        body.append("vehicle_make", formData.vehicle_make.trim());
        body.append("vehicle_model", formData.vehicle_model.trim());
        body.append("vehicle_color", formData.vehicle_color.trim());
        body.append("plate_number", formData.plate_number.trim());
      }

      if (walkingCourier) {
        body.append("operating_neighborhood", formData.operating_neighborhood.trim());
        body.append("date_of_birth", formData.date_of_birth);
        body.append("courier_identity_type", formData.courier_identity_type);
        body.append("courier_identity_number", formData.courier_identity_number.trim());
        body.append("safety_rules_accepted", "true");
      }

      const response = await fetch(`${API_URL}/deliveries/courier/vehicle-setup/`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${localStorage.getItem("access")}`,
        },
        body,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.detail || data.error || "Could not save vehicle information.");
      }

      setNotice("Saved. Continue with documents.");
      window.setTimeout(() => {
        window.location.href = "/delivery/courier";
      }, 800);
    } catch (err) {
      setError(err.message || "Could not save vehicle information.");
    } finally {
      setLoading(false);
    }
  };

  const form = (
    <form className={uberUI ? undefined : "delivery-vehicle-setup-form"} onSubmit={submitSetup}>
      <DeliveryCourierTypeSelect
        value={deliveryVehicleType}
        onChange={setDeliveryVehicleType}
        disabled={loading}
      />

      <div className={`delivery-courier-fields ${deliveryVehicleType ? "is-visible" : ""}`}>
        <div className="delivery-courier-fields__section">
          <p className="delivery-courier-fields__heading">Contact</p>
          <label className={uberUI ? "delivery-uber-field" : "delivery-field"}>
            Phone number
            <input
              type="tel"
              name="phone_number"
              placeholder="+222XXXXXXXX"
              value={formData.phone_number}
              onChange={handleChange}
              required
            />
          </label>
        </div>

        {requiresVehicleFields ? (
          <div className="delivery-courier-fields__section">
            <p className="delivery-courier-fields__heading">{vehicleLabels.section}</p>
            <label className={uberUI ? "delivery-uber-field" : "delivery-field"}>
              {vehicleLabels.make}
              <input
                type="text"
                name="vehicle_make"
                placeholder={deliveryVehicleType === "motorcycle" ? "Example: Honda" : "Example: Toyota"}
                value={formData.vehicle_make}
                onChange={handleChange}
                required
              />
            </label>
            <label className={uberUI ? "delivery-uber-field" : "delivery-field"}>
              {vehicleLabels.model}
              <input
                type="text"
                name="vehicle_model"
                placeholder={deliveryVehicleType === "motorcycle" ? "Example: Wave" : "Example: Corolla"}
                value={formData.vehicle_model}
                onChange={handleChange}
                required
              />
            </label>
            <label className={uberUI ? "delivery-uber-field" : "delivery-field"}>
              {vehicleLabels.color}
              <input
                type="text"
                name="vehicle_color"
                placeholder="Example: White"
                value={formData.vehicle_color}
                onChange={handleChange}
                required
              />
            </label>
            <label className={uberUI ? "delivery-uber-field" : "delivery-field"}>
              Plate number
              <input
                type="text"
                name="plate_number"
                placeholder="Example: NKC-2026"
                value={formData.plate_number}
                onChange={handleChange}
                required
              />
            </label>
          </div>
        ) : null}

        {walkingCourier ? (
          <div className="delivery-courier-fields__section">
            <p className="delivery-courier-fields__heading">Walking courier</p>
            <p style={{ margin: "0 0 8px", fontSize: 14, color: "#6b7280" }}>
              No vehicle or driving licence is required. Walking deliveries are limited to 2 km and
              5 kg, with electronic payment only.
            </p>
            <label className={uberUI ? "delivery-uber-field" : "delivery-field"}>
              Operating city
              <input type="text" value="Your registered city" readOnly disabled />
            </label>
            <label className={uberUI ? "delivery-uber-field" : "delivery-field"}>
              Neighbourhood
              <input
                type="text"
                name="operating_neighborhood"
                placeholder="Example: Tevragh Zeina"
                value={formData.operating_neighborhood}
                onChange={handleChange}
                required
              />
            </label>
            <label className={uberUI ? "delivery-uber-field" : "delivery-field"}>
              Date of birth
              <input
                type="date"
                name="date_of_birth"
                value={formData.date_of_birth}
                onChange={handleChange}
                max={new Date(Date.now() - 18 * 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)}
                required
              />
              <span className="delivery-courier-fields__hint" style={{ fontSize: 12, color: "#6b7280" }}>
                Minimum age: 18 years.
              </span>
            </label>
            <label className={uberUI ? "delivery-uber-field" : "delivery-field"}>
              Identity document
              <select
                name="courier_identity_type"
                value={formData.courier_identity_type}
                onChange={handleChange}
              >
                <option value="national_id">National ID</option>
                <option value="passport">Passport</option>
              </select>
            </label>
            <label className={uberUI ? "delivery-uber-field" : "delivery-field"}>
              National ID or passport number
              <input
                type="text"
                name="courier_identity_number"
                placeholder="Identity document number"
                value={formData.courier_identity_number}
                onChange={handleChange}
                required
              />
            </label>
            <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 14 }}>
              <input
                type="checkbox"
                checked={safetyRulesAccepted}
                onChange={(event) => setSafetyRulesAccepted(event.target.checked)}
              />
              I accept the walking delivery safety rules (distance, weight, prohibited items,
              pickup confirmation and delivery PIN).
            </label>
          </div>
        ) : null}

        {isBicycleCourier(deliveryVehicleType) ? (
          <div className="delivery-courier-fields__section">
            <p className="delivery-courier-fields__heading">Bicycle courier</p>
            <p style={{ margin: 0, fontSize: 14, color: "#6b7280" }}>
              No vehicle details needed. Complete your profile and upload your National ID in profile setup.
            </p>
          </div>
        ) : null}
      </div>

      <section className={uberUI ? "delivery-uber-card" : "delivery-terms-box"} style={{ marginTop: 16 }}>
        <h2 style={{ margin: "0 0 8px", fontSize: 16 }}>Courier terms</h2>
        <ul style={{ margin: "0 0 12px", paddingLeft: 18, color: "#6b7280", fontSize: 14 }}>
          {courierTerms.map((term) => (
            <li key={term}>{term}</li>
          ))}
        </ul>
        <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 14 }}>
          <input
            type="checkbox"
            checked={termsAccepted}
            onChange={(event) => setTermsAccepted(event.target.checked)}
          />
          I accept the courier terms and conditions
        </label>
      </section>

      {error ? <div className={uberUI ? "delivery-uber__toast is-error" : "delivery-error-banner"}>{error}</div> : null}
      {notice ? <div className={uberUI ? "delivery-uber-card" : "delivery-notice-banner"}>{notice}</div> : null}

      <button
        type="submit"
        className={uberUI ? "delivery-uber__cta" : "delivery-button"}
        disabled={loading || !deliveryVehicleType}
      >
        {loading ? "Saving..." : "Save and continue"}
      </button>
    </form>
  );

  if (uberUI) {
    return (
      <DeliveryUberPage
        title="Vehicle setup"
        onBack={() => {
          window.location.href = "/delivery/courier";
        }}
      >
        <div className="delivery-uber-card">
          <h2>How will you deliver?</h2>
          <p>Select walking, bicycle, motorcycle, or vehicle/car. We only ask for details that match your courier type.</p>
        </div>
        {form}
      </DeliveryUberPage>
    );
  }

  return (
    <div className="delivery-page delivery-vehicle-setup">
      <DeliveryHeader subtitle="Vehicle setup" backPath="/delivery/courier" />
      <section className="delivery-onboarding-hero">
        <span className="delivery-onboarding-eyebrow">Courier vehicle</span>
        <h1>How will you deliver?</h1>
        <p>Select bicycle, motorcycle, or vehicle/car. We only ask for details that match your courier type.</p>
      </section>
      {form}
    </div>
  );
}

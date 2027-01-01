import React, { useEffect, useState } from "react";
import axios from "axios";

import { API_URL } from "../apiConfig";
import { operatingChoicesFromGroupedCities } from "../admin/city/majorOperatingCities";
import { isDeliveryCourierApp } from "../native/platform";
import { DriverLoadingState } from "./ui/DriverAppStates";
import "./DriverProfileEditPage.css";
import { tr } from "../i18nText";

const PERSONAL_FILES = [
  ["profile_picture", "Profile picture", "image/*"],
  ["national_id_document", "National ID", "image/jpeg,image/png,image/webp,application/pdf"],
];

const DRIVER_PERSONAL_FILES = [PERSONAL_FILES[0]];

const VEHICLE_FILES = [
  ["license_file", "Driving license", "image/jpeg,image/png,image/webp,application/pdf"],
  ["insurance_document", "Insurance", "image/jpeg,image/png,image/webp,application/pdf"],
  ["vignette_document", "Vignette", "image/jpeg,image/png,image/webp,application/pdf"],
  ["vehicle_registration", "Carte Grise / Vehicle registration", "image/jpeg,image/png,image/webp,application/pdf"],
];

const emptyForm = {
  first_name: "",
  last_name: "",
  email: "",
  phone_number: "",
  city: "",
  national_id_number: "",
  vehicle_make: "",
  vehicle_model: "",
  vehicle_color: "",
  vehicle_plate: "",
  car_type: "economy",
};

const getValue = (...values) =>
  values.find((value) => value !== undefined && value !== null && value !== "") || "";

export default function DriverProfileEditPage() {
  const isDeliveryCourier = isDeliveryCourierApp();
  const sectionParam = new URLSearchParams(window.location.search).get("section");
  const section = !isDeliveryCourier && ["account", "vehicle"].includes(sectionParam) ? sectionParam : null;
  const token = localStorage.getItem("access");
  const [form, setForm] = useState(emptyForm);
  const [files, setFiles] = useState({});
  const [cities, setCities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    if (!token) {
      const loginNext =
        isDeliveryCourierApp() ? "/delivery/profile/edit" : "/driver/profile/edit";
      window.location.href = `/login?next=${encodeURIComponent(loginNext)}`;
      return;
    }

    Promise.all([
      axios.get(`${API_URL}/drivers/me/`, { headers: { Authorization: `Bearer ${token}` } }),
      axios.get(`${API_URL}/cities/`),
    ])
      .then(([profileResponse, cityResponse]) => {
        const base = profileResponse.data || {};
        const user = base.user || {};
        const groupedCities = cityResponse.data?.results || cityResponse.data || [];
        const currentCityId = getValue(base.city?.id, base.city_id, user.city?.id, user.city_id);
        const availableCities = operatingChoicesFromGroupedCities(groupedCities, currentCityId);
        const currentCityName = getValue(base.city_name, base.city?.name, user.city_name, user.city?.name);
        const currentCity = availableCities.find(
          (city) => String(city.name).toLowerCase() === String(currentCityName).toLowerCase()
        );
        setCities(availableCities);
        setForm({
          first_name: getValue(base.first_name, user.first_name),
          last_name: getValue(base.last_name, user.last_name),
          email: getValue(base.email, user.email),
          phone_number: getValue(base.phone_number, user.phone_number),
          city: String(getValue(currentCityId, currentCity?.id)),
          national_id_number: getValue(base.national_id_number, user.national_id_number),
          vehicle_make: getValue(base.vehicle_make),
          vehicle_model: getValue(base.vehicle_model),
          vehicle_color: getValue(base.vehicle_color),
          vehicle_plate: getValue(base.vehicle_plate, base.plate_number),
          car_type: getValue(base.car_type, "economy"),
        });
      })
      .catch((requestError) => {
        setError(requestError.response?.data?.error || tr("ui.we_could_not_load_your_profile", "We could not load your profile."));
      })
      .finally(() => setLoading(false));
  }, [token]);

  const updateField = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  };

  const updateFile = (event) => {
    const selected = event.target.files?.[0];
    if (selected) setFiles((current) => ({ ...current, [event.target.name]: selected }));
  };

  const saveChanges = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");

    const identity = new FormData();
    ["first_name", "last_name", "email", "phone_number", "city"].forEach((field) => {
      identity.append(field, form[field]);
    });
    if (form.national_id_number.trim()) identity.append("national_id_number", form.national_id_number.trim());
    if (files.profile_picture) identity.append("profile_picture", files.profile_picture);
    if (files.national_id_document) identity.append("national_id_document", files.national_id_document);

    const driver = new FormData();
    const driverFields = isDeliveryCourier
      ? ["vehicle_make", "vehicle_model", "vehicle_color", "vehicle_plate", "phone_number"]
      : ["vehicle_make", "vehicle_model", "vehicle_color", "vehicle_plate", "car_type", "phone_number"];
    driverFields.forEach((field) => {
      driver.append(field, form[field]);
    });
    if (isDeliveryCourier) {
      driver.append("car_type", "regular");
    }
    if (files.profile_picture) driver.append("driver_photo", files.profile_picture);
    VEHICLE_FILES.forEach(([field]) => {
      if (files[field]) driver.append(field, files[field]);
    });

    const config = {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "multipart/form-data",
      },
    };

    try {
      await axios.patch(`${API_URL}/auth/identity/update/`, identity, config);
      await axios.patch(`${API_URL}/drivers/profile/update/`, driver, config);
      setSuccess("Profile changes saved successfully.");
      setFiles({});
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (saveError) {
      const details = saveError.response?.data;
      setError(details?.error || details?.detail || Object.values(details || {})[0] || tr("ui.profile_update_failed", "Profile update failed."));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <main className="driver-edit-state">
        <DriverLoadingState title={tr("ui.loading_profile_editor", "Loading profile editor")} message="Fetching your current details." />
      </main>
    );
  }

  return (
    <main className="driver-edit-shell">
      <header className="driver-edit-header">
        <button
          type="button"
          className="driver-edit-back"
          onClick={() => {
            window.location.href = isDeliveryCourier
              ? "/delivery/account"
              : section === "vehicle"
                ? "/driver/vehicle"
                : section === "account"
                  ? "/driver/account"
                  : "/driver/profile";
          }}
          aria-label={tr("ui.back_to_profile", "Back to profile")}
        >
          ←
        </button>
        <div>
          <span>{isDeliveryCourier ? "Yala Delivery" : "Driver management center"}</span>
          <h1>{section === "vehicle" ? "Edit vehicle information" : section === "account" ? "Edit account details" : "Edit profile"}</h1>
          <p>
            {isDeliveryCourier
              ? "Keep your courier profile, vehicle, and compliance information current."
              : section === "vehicle"
                ? "Update your vehicle details. Documents are managed in My Documents."
                : section === "account"
                  ? "Update your account details. Documents are managed in My Documents."
                  : "Keep your personal and vehicle information current."}
          </p>
        </div>
      </header>

      {success && <div className="driver-edit-message success" role="status" aria-live="polite">{success}</div>}
      {error && <div className="driver-edit-message error" role="alert" aria-live="assertive">{String(error)}</div>}

      <form onSubmit={saveChanges}>
        {section !== "vehicle" && <EditSection
          title={tr("ui.personal_information", "Personal information")}
          description={
            isDeliveryCourier
              ? "Information used for your Yala Delivery courier account."
              : "Information used for your Yala driver account."
          }
        >
          <div className="driver-edit-grid">
            <Field label={tr("auth.firstName", "First name")} name="first_name" value={form.first_name} onChange={updateField} required />
            <Field label={tr("auth.lastName", "Last name")} name="last_name" value={form.last_name} onChange={updateField} required />
            <Field label={tr("auth.email", "Email")} name="email" type="email" value={form.email} onChange={updateField} required />
            <Field label={tr("profile.phoneNumber", "Phone number")} name="phone_number" value={form.phone_number} onChange={updateField} required />
            <label className="driver-edit-field">
              <span>{tr("savedPlaces.city", "City")}</span>
              <select name="city" value={form.city} onChange={updateField} required>
                <option value="">{tr("ui.select_city", "Select city")}</option>
                {cities.map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}
              </select>
            </label>
            <Field label={tr("auth.nationalId", "National ID number")} name="national_id_number" value={form.national_id_number} onChange={updateField} />
          </div>
          <FileFields fields={isDeliveryCourier ? PERSONAL_FILES : DRIVER_PERSONAL_FILES} files={files} onChange={updateFile} />
        </EditSection>}

        {section !== "account" && <EditSection
          title={tr("ui.vehicle_information", "Vehicle information")}
          description={
            isDeliveryCourier
              ? "Details customers and Yala Delivery support use to identify your vehicle."
              : "Details riders and Yala support use to identify your vehicle."
          }
        >
          <div className="driver-edit-grid">
            <Field label={tr("ui.vehicle_make", "Vehicle make")} name="vehicle_make" value={form.vehicle_make} onChange={updateField} />
            <Field label={tr("ui.vehicle_model", "Vehicle model")} name="vehicle_model" value={form.vehicle_model} onChange={updateField} />
            <Field label={tr("ui.vehicle_color", "Vehicle color")} name="vehicle_color" value={form.vehicle_color} onChange={updateField} />
            <Field label={tr("profile.plateNumber", "Plate number")} name="vehicle_plate" value={form.vehicle_plate} onChange={updateField} />
            {!isDeliveryCourier ? (
              <label className="driver-edit-field" htmlFor="car-type-select">
                <span>{tr("rider.fareBreakdown.category", "Vehicle category")}</span>
                <select
                  id="car-type-select"
                  name="car_type"
                  value={form.car_type}
                  onChange={updateField}
                  aria-describedby="car-type-help"
                >
                  <option value="economy">{tr("ui.economy", "Economy")}</option>
                  <option value="xl">XL</option>
                  <option value="comfort">{tr("ui.comfort", "Comfort")}</option>
                  <option value="delivery">{tr("landing.deliveryTitle", "Delivery")}</option>
                </select>
                <small id="car-type-help" className="driver-edit-help">{tr("ui.this_is_the_service_class_riders_see_when_booking", "This is the service class riders see when booking.")}</small>
              </label>
            ) : null}
          </div>
        </EditSection>}

        {(isDeliveryCourier || !section) && (
          <EditSection title={tr("driverHome.documents", "Documents")} description="Upload replacements when documents change or expire.">
            <FileFields fields={VEHICLE_FILES} files={files} onChange={updateFile} />
          </EditSection>
        )}
        {!isDeliveryCourier && (
          <EditSection title={tr("driverHome.documents", "Documents")} description="Verification documents are uploaded and renewed in My Documents.">
            <div className="driver-edit-actions">
              <button
                type="button"
                className="driver-edit-cancel"
                onClick={() => { window.location.href = "/driver/documents"; }}
              >{tr("ui.open_my_documents", "Open My Documents")}</button>
            </div>
          </EditSection>
        )}

        <div className="driver-edit-actions">
          <button
            type="button"
            className="driver-edit-cancel"
            onClick={() => {
              window.location.href =
                isDeliveryCourierApp() ? "/delivery/account" : "/driver/profile";
            }}
          >{tr("driverMenu.cancel", "Cancel")}</button>
          <button type="submit" className="driver-edit-save" disabled={saving}>{saving ? "Saving..." : "Save changes"}</button>
        </div>
      </form>
    </main>
  );
}

function EditSection({ title, description, children }) {
  return <section className="driver-edit-section"><header><h2>{title}</h2><p>{description}</p></header>{children}</section>;
}

function Field({ label, type = "text", required = false, id, ...props }) {
  const inputId = id || props.name;
  return (
    <label className="driver-edit-field" htmlFor={inputId}>
      <span>
        {label}
        {required ? <span className="driver-edit-required" aria-hidden="true"> *</span> : null}
      </span>
      <input id={inputId} type={type} required={required} aria-required={required || undefined} {...props} />
    </label>
  );
}

function FilePreview({ file }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (file && typeof file.type === "string" && file.type.startsWith("image/")) {
      const objectUrl = URL.createObjectURL(file);
      setUrl(objectUrl);
      return () => URL.revokeObjectURL(objectUrl);
    }
    setUrl("");
    return undefined;
  }, [file]);
  if (!url) return null;
  return <img className="driver-edit-file-preview" src={url} alt={tr("ui.selected_file_preview", "Selected file preview")} />;
}

function FileFields({ fields, files, onChange }) {
  return (
    <div className="driver-edit-files">
      {fields.map(([name, label, accept]) => (
        <label key={name}>
          <span>{label}</span>
          <input type="file" name={name} accept={accept} onChange={onChange} />
          <small>{files[name] ? `Selected: ${files[name].name}` : "Choose a new file"}</small>
          <FilePreview file={files[name]} />
        </label>
      ))}
    </div>
  );
}

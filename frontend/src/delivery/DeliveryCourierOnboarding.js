import React from "react";
import { useTranslation } from "react-i18next";

import { getAppType, isDeliveryUberUI } from "../native/platform";
import { getCourierApprovalNotice } from "./deliveryDocumentReview";
import { DeliveryHeader } from "./DeliveryShared";
import { DeliveryUberPage } from "./DeliveryUberLayout";
import "./Delivery.css";
import "./delivery-uber.css";
import { tr } from "../i18nText";

const STEP_ICONS = {
  account: "👤",
  courier_type: "🛵",
  phone: "📱",
  profile: "📝",
  vehicle: "🚲",
  documents: "📄",
  approval: "✅",
  payout: "🏦",
};

const STEP_TEXT = {
  account: ["ui.step_create_courier_account", "ui.step_create_courier_account_desc",
    "Create courier account", "Sign up as a courier with your personal details."],
  courier_type: ["ui.step_choose_courier_type", "ui.step_choose_courier_type_desc",
    "Choose courier type", "Select walking, bicycle, motorcycle, or vehicle/car for deliveries."],
  profile: ["ui.step_personal_information", "ui.step_personal_information_desc",
    "Personal information", "Add your full name, phone number, city, and profile photo."],
  vehicle: ["ui.step_vehicle_information", "ui.step_vehicle_information_desc",
    "Vehicle information", "Add motorcycle or vehicle details when required."],
  documents: ["ui.step_upload_documents", "ui.step_upload_documents_desc",
    "Upload documents", "Submit the documents required for your courier type."],
  approval: ["ui.step_submit_admin_approval", "ui.step_submit_admin_approval_desc",
    "Submit for admin approval", "Send your application for review before you can go online."],
  phone: ["ui.step_verify_phone_number", "ui.step_verify_phone_number_desc",
    "Verify phone number", "Confirm your phone number so customers and support can reach you."],
  payout: ["ui.step_withdrawal_account", "ui.step_withdrawal_account_desc",
    "Withdrawal account", "Add a bank or wallet account to receive delivery earnings."],
};

const BACKEND_MESSAGES = {
  "Document expired. Please update before going online.": ["ui.bmsg_doc_expired", "Document expired. Please update before going online."],
  "Your courier application was rejected. Update your profile and resubmit.": ["ui.bmsg_app_rejected", "Your courier application was rejected. Update your profile and resubmit."],
  "Your Yala Delivery profile is under review.": ["ui.bmsg_under_review", "Your Yala Delivery profile is under review."],
  "Create a courier account to continue.": ["ui.bmsg_create_account", "Create a courier account to continue."],
  "Create a courier account to get started.": ["ui.bmsg_create_account2", "Create a courier account to get started."],
  "Choose how you will deliver: walking, bicycle, motorcycle, or vehicle.": ["ui.bmsg_choose_type", "Choose how you will deliver: walking, bicycle, motorcycle, or vehicle."],
  "Complete your personal information.": ["ui.bmsg_complete_profile", "Complete your personal information."],
  "Complete your personal information, identity, neighbourhood, date of birth, profile photo and safety-rules acceptance.": ["ui.bmsg_complete_profile_full", "Complete your personal information, identity, neighbourhood, date of birth, profile photo and safety-rules acceptance."],
  "Add your motorcycle or vehicle details.": ["ui.bmsg_add_vehicle", "Add your motorcycle or vehicle details."],
  "Updated terms require your electronic signature before you can deliver.": ["ui.bmsg_resign", "Updated terms require your electronic signature before you can deliver."],
  "Sign the courier agreement electronically before submitting your application.": ["ui.bmsg_sign_agreement", "Sign the courier agreement electronically before submitting your application."],
  "Submit your courier application for admin approval.": ["ui.bmsg_submit_approval", "Submit your courier application for admin approval."],
  "Verify your phone number to continue.": ["ui.bmsg_verify_phone", "Verify your phone number to continue."],
  "Add a withdrawal account to receive earnings.": ["ui.bmsg_add_payout", "Add a withdrawal account to receive earnings."],
  "Your courier profile is complete. You can start delivering.": ["ui.bmsg_profile_complete", "Your courier profile is complete. You can start delivering."],
};

function backendMessage(msg) {
  const entry = BACKEND_MESSAGES[msg];
  return entry ? tr(entry[0], entry[1]) : msg;
}

function getStepActionLabel(step) {
  if (step.complete) return tr("ui.done", "Done");
  if (step.status === "under_review") return tr("ui.review", "Review");
  if (step.id === "account") return tr("auth.signUp", "Sign up");
  if (step.id === "phone") return tr("ui.verify", "Verify");
  if (step.id === "approval") return tr("ui.waiting", "Waiting");
  return tr("ui.continue", "Continue");
}

export default function DeliveryCourierOnboarding({ state, onRefresh }) {
  const { t } = useTranslation();
  const steps = state?.steps || [];
  const completedCount = steps.filter((step) => step.complete).length;
  const progress = steps.length ? Math.round((completedCount / steps.length) * 100) : 0;
  const isDeliveryApp = getAppType() === "delivery";
  const uberUI = isDeliveryUberUI();
  const statusBanner = getCourierApprovalNotice(state);

  const handleStepAction = (step) => {
    if (step.complete || !step.action_path) return;
    window.location.href = step.action_path;
  };

  const content = (
    <>
      <div className={uberUI ? "delivery-uber-card" : "delivery-onboarding-hero"}>
        {!uberUI ? <span className="delivery-onboarding-eyebrow">{tr("ui.yala_delivery", "Yala Delivery")}</span> : null}
        <h2 style={uberUI ? { margin: "0 0 8px", fontSize: 22 } : undefined}>{tr("ui.complete_your_profile", "Complete your profile")}</h2>
        <p>{backendMessage(statusBanner) || backendMessage(state?.message) || tr("ui.create_an_account_and_complete_every_step_before_you_can_acc", "Create an account and complete every step before you can accept deliveries.")}</p>

        {state?.profile_under_review ? (
          <div className={uberUI ? "delivery-uber-card delivery-uber-card--notice" : "delivery-onboarding-notice"}>{tr("ui.your_yala_delivery_profile_is_under_review", "Your Yala Delivery profile is under review.")}</div>
        ) : null}

        {state?.has_expired_documents ? (
          <div className={uberUI ? "delivery-uber-card delivery-uber-card--alert" : "delivery-onboarding-notice delivery-onboarding-notice--alert"}>{tr("ui.document_expired_please_update_before_going_online", "Document expired. Please update before going online.")}</div>
        ) : null}

        <div
          className={uberUI ? "delivery-onboarding-progress" : "delivery-onboarding-progress"}
          aria-label={`${progress}% complete`}
          style={uberUI ? { marginTop: 14 } : undefined}
        >
          <div className="delivery-onboarding-progress-bar" style={{ width: `${progress}%` }} />
        </div>
        <small>
          {tr("ui.steps_complete_count", "{done} of {total} steps complete")
            .replace("{done}", String(completedCount))
            .replace("{total}", String(steps.length))}
        </small>
      </div>

      <div className={uberUI ? "delivery-uber-card" : "delivery-onboarding-steps"}>
        {steps.map((step) => (
          <article
            key={step.id}
            className={
              uberUI
                ? `delivery-uber-step ${step.complete ? "is-complete" : ""}`
                : `delivery-onboarding-step ${step.complete ? "is-complete" : ""} ${
                    step.status === "under_review" ? "is-review" : ""
                  }`
            }
          >
            <div className={uberUI ? "delivery-uber-step__icon" : "delivery-onboarding-step-icon"}>
              {STEP_ICONS[step.id] || "•"}
            </div>
            <div className={uberUI ? undefined : "delivery-onboarding-step-body"}>
              <strong>
                {STEP_TEXT[step.id] ? tr(STEP_TEXT[step.id][0], STEP_TEXT[step.id][2]) : step.title}
                {step.blocking === false && !step.complete ? ` — ${t("delivery.review.optional")}` : ""}
              </strong>
              <p>{STEP_TEXT[step.id] ? tr(STEP_TEXT[step.id][1], STEP_TEXT[step.id][3]) : step.description}</p>
            </div>
            <button
              type="button"
              className={
                uberUI
                  ? `delivery-uber__btn delivery-uber__btn--sm ${
                      step.complete ? "delivery-uber__btn--secondary" : ""
                    }`
                  : `delivery-button ${step.complete ? "delivery-button-secondary" : ""}`
              }
              disabled={step.complete || !step.action_path}
              onClick={() => handleStepAction(step)}
            >
              {getStepActionLabel(step)}
            </button>
          </article>
        ))}
      </div>

      {state?.documents_under_review && !state?.ready ? (
        <div className={uberUI ? "delivery-uber-card" : "delivery-onboarding-notice"}>
          Your documents are under review. You will be notified when your courier account is approved.
        </div>
      ) : null}

      <div className={uberUI ? "delivery-uber__job-actions" : "delivery-onboarding-actions"}>
        <button
          type="button"
          className={uberUI ? "delivery-uber__btn delivery-uber__btn--secondary" : "delivery-button delivery-button-secondary"}
          onClick={onRefresh}
        >{tr("common.refresh", "Refresh")}</button>
        {isDeliveryApp ? (
          <button
            type="button"
            className={uberUI ? "delivery-uber__btn" : "delivery-button"}
            onClick={() => {
              window.location.href = "/register?next=/delivery/profile-setup";
            }}
          >{tr("auth.courierRegisterTitle", "Create courier account")}</button>
        ) : (
          <button
            type="button"
            className={uberUI ? "delivery-uber__btn" : "delivery-button delivery-button-secondary"}
            onClick={() => {
              window.location.href = "/login?next=/delivery/courier";
            }}
          >{tr("ui.sign_in", "Sign in")}</button>
        )}
      </div>
    </>
  );

  if (uberUI) {
    return (
      <DeliveryUberPage title={tr("ui.courier_setup", "Courier setup")} onBack={null}>
        {content}
      </DeliveryUberPage>
    );
  }

  return (
    <div className="delivery-page delivery-onboarding">
      <DeliveryHeader
        subtitle="Courier onboarding"
        backPath={isDeliveryApp ? "/delivery/courier" : "/"}
        showBack={!isDeliveryApp}
      />
      {content}
    </div>
  );
}

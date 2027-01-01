import { tr } from "../../i18nText";
export function formatAvailabilityApiError(error) {
  const status = error?.response?.status;
  const data = error?.response?.data;

  if (status === 503) {
    return tr("ui.driver_service_is_temporarily_unavailable_you_remain_in_your", "Driver service is temporarily unavailable. You remain in your current status. Please try again.");
  }

  if (!data) {
    if (error?.code === "ECONNABORTED") {
      return tr("ui.request_timed_out_check_your_connection_and_try_again", "Request timed out. Check your connection and try again.");
    }
    if (status) {
      return tr("ui.could_not_update_availability_please_try_again", "Could not update availability. Please try again.");
    }
    return error?.message || tr("ui.network_error_check_your_connection_and_try_again", "Network error. Check your connection and try again.");
  }

  const messages = [];
  if (data.detail) messages.push(String(data.detail));
  if (data.error && data.error !== data.detail) messages.push(String(data.error));
  if (data.code) messages.push(`[${data.code}]`);
  if (Array.isArray(data.expired_documents) && data.expired_documents.length) {
    messages.push(`Expired documents: ${data.expired_documents.join(", ")}`);
  }
  if (data.status && data.status !== "approved") {
    messages.push(`Driver status: ${data.status}`);
  }

  if (messages.length) {
    return messages.join(" ");
  }

  if (status === 503) {
    return tr("ui.server_is_busy_retrying_automatically_you_can_stay_online", "Server is busy. Retrying automatically — you can stay online.");
  }

  if (status === 429) {
    return tr("ui.too_many_requests_please_wait_a_moment_and_try_again", "Too many requests. Please wait a moment and try again.");
  }

  return status ? `Request failed (HTTP ${status}).` : "Could not toggle availability.";
}

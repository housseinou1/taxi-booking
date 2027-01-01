import { API_URL } from "../../apiConfig";
import { apiRequest } from "../../delivery/DeliveryShared";

export function getAccountDetail(userId) {
  return apiRequest(`${API_URL}/admin/accounts/${userId}/`);
}

export function getAccountHistory(userId) {
  return apiRequest(`${API_URL}/admin/accounts/${userId}/history/`);
}

export function getAccountDependencies(userId) {
  return apiRequest(`${API_URL}/admin/accounts/${userId}/dependencies/`);
}

export function getAccountArchives(domain, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value) query.set(key, value);
  });
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiRequest(`${API_URL}/admin/accounts/archives/${domain}/${suffix}`);
}

function postAccount(userId, action, body) {
  return apiRequest(`${API_URL}/admin/accounts/${userId}/${action}/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
}

export function suspendAccount(userId, body) {
  return postAccount(userId, "suspend", body);
}

export function reactivateAccount(userId, body) {
  return postAccount(userId, "reactivate", body);
}

export function deactivateAccount(userId, body) {
  return postAccount(userId, "deactivate", body);
}

export function removeAccount(userId, body) {
  return postAccount(userId, "remove", body);
}

export function permanentlyDeleteAccount(userId, body) {
  return postAccount(userId, "permanent-delete", body);
}

export function anonymizeAccount(userId, body) {
  return postAccount(userId, "anonymize", body);
}

export function editAccount(userId, body) {
  return apiRequest(`${API_URL}/admin/accounts/${userId}/edit/`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
}

export function getRegistrationArchives(domain, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value) query.set(key, value);
  });
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return apiRequest(`${API_URL}/admin/accounts/registration-archives/${domain}/${suffix}`);
}

export function archiveRegistration(userId, body) {
  return apiRequest(`${API_URL}/admin/accounts/${userId}/archive-registration/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
}

export function restoreRegistration(archiveId, body) {
  return apiRequest(`${API_URL}/admin/accounts/registration-archives/${archiveId}/restore/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
}

export function permanentlyDeleteRegistration(archiveId, body) {
  return apiRequest(`${API_URL}/admin/accounts/registration-archives/${archiveId}/permanent-delete/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
}

export function bulkArchivePending(domain, body) {
  return apiRequest(`${API_URL}/admin/accounts/registration-archives/${domain}/bulk-archive/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
}

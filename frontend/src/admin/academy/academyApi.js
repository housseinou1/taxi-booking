import axios from "axios";

import { API_URL } from "../../apiConfig";
import authenticatedApi from "../../auth/authenticatedApi";
import { tr } from "../../i18nText";

const BASE = `${API_URL}/academy`;


// A proxy fallback (e.g. an API prefix missing from the edge router) can return
// the SPA's index.html with HTTP 200. Axios then resolves with a string body
// that previously flowed into component state and crashed .forEach/.map calls
// ("h.forEach is not a function"). Fail loudly with a readable error instead.
function requireJsonPayload(response) {
  const data = response ? response.data : undefined;
  const contentType = String(
    (response && response.headers && (response.headers["content-type"] || response.headers["Content-Type"])) || ""
  );
  if (contentType.includes("text/html") || (typeof data === "string" && /<(!doctype|html)/i.test(data.trim()))) {
    throw new Error(
      "Academy API returned an unexpected non-JSON response. The API route may be unavailable or misconfigured."
    );
  }
  return data;
}

// API responses must never crash the UI when the backend returns a wrapped
// or unexpected shape (e.g. {results:[...]} or {detail:"..."} instead of a
// bare array). Normalise at the boundary.
function toArray(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.results)) return data.results;
  if (data && Array.isArray(data.items)) return data.items;
  // If data has a 'detail' or 'error' key, it's an error response from the API
  if (data && (data.detail || data.error)) return [];
  return [];
}

function toObject(data) {
  if (data && typeof data === "object" && !Array.isArray(data)) {
    // If data has a 'detail' or 'error' key, treat it as an error response
    if (data.detail || data.error) return null;
    return data;
  }
  return null;
}


export async function fetchLearningDashboard() {
  const response = await authenticatedApi.get(`${BASE}/learning-dashboard/`);
  return toObject(requireJsonPayload(response));
}

export async function fetchAcademyDashboard() {
  const response = await authenticatedApi.get(`${BASE}/dashboard/`);
  return toObject(requireJsonPayload(response));
}

export async function fetchMyEnrollments() {
  const response = await authenticatedApi.get(`${BASE}/my-enrollments/`);
  return toArray(requireJsonPayload(response));
}

export async function fetchAvailableCourses(lang) {
  const response = await authenticatedApi.get(
    `${BASE}/courses/available/${lang ? `?lang=${encodeURIComponent(lang)}` : ""}`
  );
  return toArray(requireJsonPayload(response));
}

export async function fetchCatalog(lang) {
  const response = await authenticatedApi.get(
    `${BASE}/catalog/${lang ? `?lang=${encodeURIComponent(lang)}` : ""}`
  );
  return toObject(requireJsonPayload(response));
}

export async function fetchCourseDetail(pk, lang) {
  const response = await authenticatedApi.get(
    `${BASE}/courses/${pk}/${lang ? `?lang=${encodeURIComponent(lang)}` : ""}`
  );
  return toObject(requireJsonPayload(response));
}

export async function completeModule(moduleId) {
  const response = await authenticatedApi.post(`${BASE}/modules/${moduleId}/complete/`);
  return toObject(requireJsonPayload(response));
}

export async function startAssessment(courseId, lang) {
  const response = await authenticatedApi.post(
    `${BASE}/courses/${courseId}/start-assessment/${lang ? `?lang=${encodeURIComponent(lang)}` : ""}`
  );
  return toObject(requireJsonPayload(response));
}

export async function submitAssessment(attemptId, answers, lang) {
  const response = await authenticatedApi.post(
    `${BASE}/assessments/${attemptId}/submit/${lang ? `?lang=${encodeURIComponent(lang)}` : ""}`,
    { answers }
  );
  return toObject(requireJsonPayload(response));
}

export async function fetchMyCertificates() {
  const response = await authenticatedApi.get(`${BASE}/my-certificates/`);
  return toArray(requireJsonPayload(response));
}

export async function fetchAdminCourses() {
  const response = await authenticatedApi.get(`${BASE}/admin/courses/`);
  return toArray(requireJsonPayload(response));
}

export async function createCourse(payload) {
  const response = await authenticatedApi.post(`${BASE}/admin/courses/`, payload);
  return requireJsonPayload(response);
}

/**
 * PATCH /academy/admin/courses/<id>/ - CourseDetailView is a
 * RetrieveUpdateDestroyAPIView, so update and delete are existing backend
 * capabilities that simply had no client wrapper. Used by the Admin Portal to
 * publish/unpublish and remove courses.
 */
export async function updateCourse(pk, payload) {
  const response = await authenticatedApi.patch(`${BASE}/admin/courses/${pk}/`, payload);
  return requireJsonPayload(response);
}

export async function deleteCourse(pk) {
  const response = await authenticatedApi.delete(`${BASE}/admin/courses/${pk}/`);
  return requireJsonPayload(response);
}

export async function createModule(payload) {
  const response = await authenticatedApi.post(`${BASE}/admin/modules/`, payload);
  return requireJsonPayload(response);
}

export async function createQuestion(payload) {
  const response = await authenticatedApi.post(`${BASE}/admin/questions/`, payload);
  return requireJsonPayload(response);
}

export async function fetchAdminEnrollments() {
  const response = await authenticatedApi.get(`${BASE}/admin/enrollments/`);
  return toArray(requireJsonPayload(response));
}

export async function assignCourse(payload) {
  const response = await authenticatedApi.post(`${BASE}/admin/assign-course/`, payload);
  return requireJsonPayload(response);
}

export async function bulkAssignCourse(payload) {
  const response = await authenticatedApi.post(`${BASE}/admin/bulk-assign/`, payload);
  return requireJsonPayload(response);
}

export async function issueCertificate(enrollmentId) {
  const response = await authenticatedApi.post(`${BASE}/admin/issue-certificate/${enrollmentId}/`);
  return requireJsonPayload(response);
}

export async function suspendCertificate(certId) {
  const response = await authenticatedApi.post(`${BASE}/admin/suspend-certificate/${certId}/`);
  return requireJsonPayload(response);
}

export async function revokeCertificate(certId, reason) {
  const response = await authenticatedApi.post(`${BASE}/admin/certificates/${certId}/revoke/`, {
    reason: reason || "",
  });
  return requireJsonPayload(response);
}

export async function reinstateCertificate(certId) {
  const response = await authenticatedApi.post(
    `${BASE}/admin/certificates/${certId}/reinstate/`
  );
  return requireJsonPayload(response);
}

/* -- Phase 3: public verification, print orders, sandbox payment callback --- */

/**
 * PUBLIC certificate verification — intentionally NOT authenticatedApi:
 * anyone scanning a QR code must be able to verify without a session.
 */
export async function verifyCertificate({ token, number } = {}) {
  const url = token
    ? `${BASE}/verify/${encodeURIComponent(token)}/`
    : `${BASE}/verify/?number=${encodeURIComponent(number || "")}`;
  const response = await axios.get(url);
  return toObject(requireJsonPayload(response));
}

export async function orderPrintCertificate(certId, paymentMethod) {
  const response = await authenticatedApi.post(
    `${BASE}/certificates/${certId}/print-order/`,
    { payment_method: paymentMethod }
  );
  return toObject(requireJsonPayload(response));
}

export async function fetchMyPrintOrders() {
  const response = await authenticatedApi.get(`${BASE}/my-print-orders/`);
  return toArray(requireJsonPayload(response));
}

export async function fetchAdminPrintOrders(statusFilter) {
  const response = await authenticatedApi.get(
    `${BASE}/admin/print-orders/${statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : ""}`
  );
  return toArray(requireJsonPayload(response));
}

export async function approvePrintOrder(orderId) {
  const response = await authenticatedApi.post(`${BASE}/admin/print-orders/${orderId}/approve/`);
  return requireJsonPayload(response);
}

export async function rejectPrintOrder(orderId, reason) {
  const response = await authenticatedApi.post(`${BASE}/admin/print-orders/${orderId}/reject/`, {
    reason: reason || "",
  });
  return requireJsonPayload(response);
}

export async function markPrintOrderPrinted(orderId) {
  const response = await authenticatedApi.post(`${BASE}/admin/print-orders/${orderId}/printed/`);
  return requireJsonPayload(response);
}

export async function markPrintOrderDelivered(orderId) {
  const response = await authenticatedApi.post(
    `${BASE}/admin/print-orders/${orderId}/delivered/`
  );
  return requireJsonPayload(response);
}

export async function fetchAdminCertificates() {
  const response = await authenticatedApi.get(`${BASE}/admin/certificates/`);
  return toArray(requireJsonPayload(response));
}

export async function fetchAcademyResults() {
  const response = await authenticatedApi.get(`${BASE}/admin/results/`);
  return toArray(requireJsonPayload(response));
}

export async function fetchTrainingReport() {
  const response = await authenticatedApi.get(`${BASE}/reports/training/`);
  return toObject(requireJsonPayload(response));
}

export async function exportTrainingReportCsv() {
  const response = await authenticatedApi.get(`${BASE}/reports/training/?export_format=csv`, {
    responseType: "blob",
  });
  return requireJsonPayload(response);
}

export async function fetchCertificationReport() {
  const response = await authenticatedApi.get(`${BASE}/reports/certifications/`);
  return toObject(requireJsonPayload(response));
}

export async function fetchExpiredCertificationsReport() {
  const response = await authenticatedApi.get(`${BASE}/reports/expired-certifications/`);
  return toObject(requireJsonPayload(response));
}

export async function fetchDepartmentProgressReport() {
  const response = await authenticatedApi.get(`${BASE}/reports/department-progress/`);
  return toObject(requireJsonPayload(response));
}

export async function safeFetch(fn, fallback = null) {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

/**
 * Capability probe for the Academy admin/report surfaces.
 *
 * The Academy API enforces RBAC server-side (`IsAcademyAdmin` /
 * `IsAcademyReportStaff` in `taxi/academy/permissions.py`) but the admin
 * permissions payload exposes no academy-specific action key, so there is nothing
 * to read client-side. Instead of guessing from the user's role, ask the API the
 * real question and interpret its answer:
 *
 *   200        -> granted
 *   401 / 403  -> denied   (the authoritative RBAC decision)
 *   anything else (offline, 5xx, throttle) -> unknown, so the UI keeps the surface
 *              visible and shows a retryable error rather than silently hiding it
 *
 * This can only ever REMOVE UI a user cannot use - it never grants access, and the
 * server remains the sole authority.
 */
export async function probeAcademyAccess(fn) {
  try {
    const data = await fn();
    return { access: "granted", data, status: 200 };
  } catch (error) {
    const status = error?.response?.status ?? null;
    if (status === 401 || status === 403) {
      return { access: "denied", data: null, status };
    }
    return {
      access: "unknown",
      data: null,
      status,
      message: error?.response?.data?.detail || error?.message || tr("ui.request_failed", "Request failed"),
    };
  }
}


/* -- Phase 3.5: student registration, certificate purchases, PDF, students -- */

export async function fetchMyRegistration() {
  const response = await authenticatedApi.get(`${BASE}/register/`);
  return toObject(requireJsonPayload(response));
}

export async function submitRegistration(payload) {
  const response = await authenticatedApi.post(`${BASE}/register/`, payload);
  return toObject(requireJsonPayload(response));
}

export async function purchaseCertificate(certId, orderType, paymentMethod) {
  const response = await authenticatedApi.post(
    `${BASE}/certificates/${certId}/purchase/`,
    { order_type: orderType, payment_method: paymentMethod }
  );
  return toObject(requireJsonPayload(response));
}

export async function downloadCertificatePdf(certId) {
  const response = await authenticatedApi.get(`${BASE}/certificates/${certId}/pdf/`, {
    responseType: "blob",
  });
  return requireJsonPayload(response);
}

export async function fetchAdminStudents() {
  const response = await authenticatedApi.get(`${BASE}/admin/students/`);
  return toArray(requireJsonPayload(response));
}

/** Identity-custodian only: reveals the full decrypted ID for a student. */
export async function fetchStudentIdentity(studentId) {
  const response = await authenticatedApi.get(`${BASE}/admin/students/${studentId}/identity/`);
  return toObject(requireJsonPayload(response));
}

/** Persist the student's preferred learning language (ar/fr/en). */
export async function updatePreferredLanguage(preferredLanguage) {
  const response = await authenticatedApi.patch(`${BASE}/register/`, {
    preferred_language: preferredLanguage,
  });
  return toObject(requireJsonPayload(response));
}

/* -- CV & Resume Builder (150 MRU per CV) ----------------------------------- */

export async function uploadCVFile(file) {
  const form = new FormData();
  form.append("file", file);
  const response = await authenticatedApi.post(`${BASE}/cv/upload/`, form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return toObject(requireJsonPayload(response));
}

export async function fetchMyCVs() {
  const response = await authenticatedApi.get(`${BASE}/cv/mine/`);
  return toObject(requireJsonPayload(response));
}

export async function updateCV(cvId, patch) {
  const response = await authenticatedApi.patch(`${BASE}/cv/${cvId}/`, patch);
  return toObject(requireJsonPayload(response));
}

export async function deleteCV(cvId) {
  await authenticatedApi.delete(`${BASE}/cv/${cvId}/`);
}

/** Free watermarked preview — returns a Blob. */
export async function fetchCVPreview(cvId) {
  const response = await authenticatedApi.get(`${BASE}/cv/${cvId}/preview/`, {
    responseType: "blob",
  });
  return requireJsonPayload(response);
}

/** Create/re-use the pending payment — returns payment_reference + amount. */
export async function payCV(cvId, provider) {
  const response = await authenticatedApi.post(`${BASE}/cv/${cvId}/pay/`, { provider });
  return toObject(requireJsonPayload(response));
}

/** Paid-only professional PDF — backend returns 402 until payment verifies. */
export async function downloadCVPdf(cvId) {
  const response = await authenticatedApi.get(`${BASE}/cv/${cvId}/download/`, {
    responseType: "blob",
  });
  return requireJsonPayload(response);
}

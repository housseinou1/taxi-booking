import authenticatedApi from "../../auth/authenticatedApi";
import { API_URL } from "../../apiConfig";

// The HR document register reuses the existing correspondence module — no
// second document system. These endpoints only classify, link and read the
// same CorrespondenceDocument records.
const base = `${API_URL}/correspondence`;

export const fetchRegisterCategories = (language = "en") =>
  authenticatedApi.get(`${base}/register/categories/`, { params: { language } });

export const fetchEmployeeDocuments = (employeeNumber, params = {}) =>
  authenticatedApi.get(`${base}/employees/${employeeNumber}/documents/`, { params });

export const updateRegisterMeta = (documentId, payload) =>
  authenticatedApi.patch(`${base}/documents/${documentId}/register/`, payload);

export const linkEmployeeToDocument = (documentId, employeeNumber) =>
  authenticatedApi.post(`${base}/documents/${documentId}/employees/`, {
    employee_number: employeeNumber,
  });

export const unlinkEmployeeFromDocument = (documentId, employeeNumber) =>
  authenticatedApi.delete(`${base}/documents/${documentId}/employees/`, {
    params: { employee_number: employeeNumber },
  });

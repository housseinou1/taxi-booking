/**
 * Public certificate verification API.
 *
 * These two endpoints are intentionally unauthenticated: scanning a certificate
 * QR code must work without a session. They live in the public Academy module
 * (not the Admin API modules) so the public verification pages do not depend on
 * admin-only code and the Admin dashboard stays untouched.
 */
import axios from "axios";

import { API_URL } from "../apiConfig";

const ACADEMY_BASE = `${API_URL}/academy`;
const EMPLOYEES_BASE = `${API_URL}/employees`;

/** Verify an Academy course certificate by QR token or certificate number. */
export async function verifyCertificate({ token, number } = {}) {
  const url = token
    ? `${ACADEMY_BASE}/verify/${encodeURIComponent(token)}/`
    : `${ACADEMY_BASE}/verify/?number=${encodeURIComponent(number || "")}`;
  const response = await axios.get(url);
  return response.data;
}

/** Verify an employee acknowledgement certificate by QR token or number. */
export async function verifyEmployeeCertificate({ token, number } = {}) {
  const params = {};
  if (number) params.number = number;
  const url = token
    ? `${EMPLOYEES_BASE}/ack-certificates/verify/${encodeURIComponent(token)}/`
    : `${EMPLOYEES_BASE}/ack-certificates/verify/`;
  const response = await axios.get(url, { params });
  return response.data;
}

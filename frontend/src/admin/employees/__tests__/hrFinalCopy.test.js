import fs from "fs";
import path from "path";

import { HR_COPY, hrText } from "../hrCopy";
import { FINAL_COPY } from "../hrCopyFinal";
import { PAGES_COPY } from "../hrCopyPages";

const DIR = path.join(__dirname, "..");
const LANGS = ["en", "fr", "ar"];

// Keys built at run time, e.g. t(`candStage_${stage}`): every value they can take.
const DYNAMIC = {
  candStage_: ["applied", "verified", "interview", "pending_ceo", "ceo_approved", "registered", "rejected", "withdrawn"],
  mode_: ["in_person", "phone", "video"],
  interview_: ["scheduled", "completed", "cancelled", "no_show"],
  rec_: ["hire", "hold", "reject"],
  method_: ["bank_transfer", "cash", "mobile_money", "other"],
  payroll_: ["open", "pending_ceo", "ceo_approved", "paid"],
  cardStatus_: ["valid", "expired", "suspended", "damaged", "lost", "revoked", "replaced", "deactivated", "expiring"],
  empStatus_: ["active", "inactive", "suspended", "terminated"],
  cp_confirm_: ["issue", "renew", "replace", "lost", "damaged", "activate", "deactivate", "suspend", "reinstate", "revoke"],
  stage_: ["pending_hr", "pending_ceo", "ceo_approved", "rejected", "active"],
  contract_: ["draft", "active", "expiring", "expired"],
  leave_: ["pending", "approved", "rejected"],
  bn_s_: ["0800", "0815", "0955", "1000", "1025", "1030", "1255", "1300", "1355", "1400", "1655", "1700", "1705"],
  rc_cat_: ["excellence", "leadership", "outstanding_service", "dedication", "innovation", "employee_of_the_year"],
  rc_status_: ["issued", "revoked"],
};

// Every screen of the six sections, including the legacy panels that were translated in this release.
const SOURCES = [
  "HrRecruitment.js",
  "HrRecords.js",
  "HrPayroll.js",
  "HrPages.js",
  "HrSections.js",
  "EmployeeManagementCenter.js",
  "EmployeeCardPanel.js",
  "EmployeeProfile.js",
  "EmployeeIdCardDashboard.js",
  "EmployeePhotoPanel.js",
  "EmployeeSignaturePanel.js",
  "CeoIdCardSignaturePanel.js",
  "EmployeeRecognitionCenter.js",
  "BreakNotificationCenter.js",
];

function usedKeys() {
  const keys = new Set();
  SOURCES.forEach((file) => {
    const source = fs.readFileSync(path.join(DIR, file), "utf8");
    [...source.matchAll(/\bt{1,2}\("([A-Za-z0-9_-]+)"\)/g)].forEach((match) => keys.add(match[1]));
    [...source.matchAll(/labelKey: "([A-Za-z0-9_]+)"/g)].forEach((match) => keys.add(match[1]));
  });
  Object.entries(DYNAMIC).forEach(([prefix, values]) => values.forEach((value) => keys.add(`${prefix}${value}`)));
  return [...keys].sort();
}

describe("final HR copy", () => {
  test("English, French and Arabic define exactly the same keys", () => {
    const keys = Object.keys(FINAL_COPY.en).sort();
    expect(Object.keys(FINAL_COPY.fr).sort()).toEqual(keys);
    expect(Object.keys(FINAL_COPY.ar).sort()).toEqual(keys);
  });

  test.each(LANGS)("%s translates every label the HR screens use", (lang) => {
    const missing = usedKeys().filter((key) => hrText(lang, key) === key);
    expect(missing).toEqual([]);
  });

  test.each(["fr", "ar"])("%s has its own text for every label, never an English fallback", (lang) => {
    const own = (key) => FINAL_COPY[lang][key] || HR_COPY[lang][key] || PAGES_COPY[lang][key];
    expect(usedKeys().filter((key) => !own(key))).toEqual([]);
  });

  test("Arabic text is actually Arabic and French is not a copy of English", () => {
    const keys = Object.keys(FINAL_COPY.en);
    const notArabic = keys.filter((key) => !/[\u0600-\u06FF]/.test(FINAL_COPY.ar[key]) && !/^[\d\s{}/.:-]*$/.test(FINAL_COPY.ar[key]));
    expect(notArabic).toEqual([]);
    const sameAsEnglish = keys.filter((key) => FINAL_COPY.fr[key] === FINAL_COPY.en[key] && FINAL_COPY.en[key].length > 14);
    expect(sameAsEnglish).toEqual([]);
  });

  test("placeholders such as {max} are kept in every language", () => {
    Object.entries(FINAL_COPY.en).forEach(([key, value]) => {
      const placeholders = value.match(/\{[a-z]+\}/g) || [];
      placeholders.forEach((placeholder) => {
        expect(FINAL_COPY.fr[key]).toContain(placeholder);
        expect(FINAL_COPY.ar[key]).toContain(placeholder);
      });
    });
  });
});

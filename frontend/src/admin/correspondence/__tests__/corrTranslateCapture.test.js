// Serialized-markup capture for the translation feature review screenshots:
// renders CorrespondenceCenter with mocked APIs, opens the translate dialog
// and a translated Arabic draft, then writes the real DOM to release/corr-preview
// for the shoot harness (which applies the real production CSS).
import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import fs from "fs";
import path from "path";
import { TextEncoder, TextDecoder } from "util";

global.TextEncoder = global.TextEncoder || TextEncoder;
global.TextDecoder = global.TextDecoder || TextDecoder;

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key, options) => (options && options.defaultValue) || _key,
    i18n: { language: "fr", changeLanguage: jest.fn() },
  }),
}));

jest.mock("../correspondenceApi", () => ({
  fetchCorrespondenceCatalog: jest.fn(),
  fetchCorrespondenceLookups: jest.fn(),
  fetchCorrespondenceIdentity: jest.fn(),
  fetchCorrespondenceDashboard: jest.fn(),
  fetchCorrespondenceDocuments: jest.fn(),
  fetchCorrespondenceDocument: jest.fn(),
  fetchSharedCorrespondence: jest.fn(),
  fetchStampPreview: jest.fn(),
  fetchSignaturePreview: jest.fn(),
  fetchStampUsage: jest.fn(),
  createCorrespondenceDocument: jest.fn(),
  updateCorrespondenceDocument: jest.fn(),
  createCustomTemplate: jest.fn(),
  deleteCorrespondenceDocument: jest.fn(),
  voidCorrespondenceDocument: jest.fn(),
  downloadCorrespondencePdf: jest.fn(),
  downloadCorrespondenceWord: jest.fn(),
  downloadLetterheadPdf: jest.fn(),
  downloadLetterheadWord: jest.fn(),
  exportCorrespondenceDocuments: jest.fn(),
  shareCorrespondenceDocument: jest.fn(),
  revokeCorrespondenceShare: jest.fn(),
  sendCorrespondenceEmail: jest.fn(),
  transitionCorrespondenceDocument: jest.fn(),
  translateCorrespondenceDocument: jest.fn(),
  translateCorrespondenceFields: jest.fn(),
  updateCorrespondenceIdentity: jest.fn(),
  downloadBlob: jest.fn(),
}));

import CorrespondenceCenter from "../CorrespondenceCenter";
import {
  fetchCorrespondenceCatalog,
  fetchCorrespondenceLookups,
  fetchCorrespondenceIdentity,
  fetchCorrespondenceDashboard,
  fetchCorrespondenceDocument,
  fetchStampPreview,
  fetchSignaturePreview,
  translateCorrespondenceFields,
} from "../correspondenceApi";

const OUT = path.resolve(__dirname, "..", "..", "..", "..", "..", "release", "corr-preview");

const CATALOG = {
  categories: [
    { key: "administration", label: "Administration", prefix: "ADM", subcategories: [] },
    { key: "hr", label: "Ressources humaines", prefix: "RH", subcategories: [] },
    { key: "custom", label: "Personnalisé", prefix: "CUS", subcategories: [] },
  ],
  templates: [
    {
      key: "official_administrative_letter",
      category: "administration",
      name: "Lettre administrative officielle",
      subject: "Correspondance administrative officielle",
      body: "Madame, Monsieur,",
    },
  ],
  custom_templates: [],
  capabilities: { can_edit: true, can_sign_ceo: true },
};

const LOOKUPS = {
  departments: ["Administration", "Ressources humaines", "Direction Générale"],
  cities: ["Nouakchott", "Nouadhibou"],
  employees: [],
  drivers: [],
  couriers: [],
  ambassadors: [],
};

const IDENTITY = {
  legal_name: "YALA TECHNOLOGIES – MAURITANIA SUARL",
  arabic_name: "يالا تكنولوجيز – موريتانيا",
  address: { fr: "Lots 301 — EXT P5 — Sebkha — Nouakchott" },
  phone: "+222 22 11 43 73",
  email: "support@yalataxi.live",
  website: "www.yalataxi.live",
  place_of_issuance_display: "Nouakchott",
  signatory_name: "Housseinou Sakho",
  signatory_role: "Fondateur et Directeur Général",
  signatory_profession: "Ingénieur en Informatique et Développeur Full Stack",
  signatory_contact: [],
};

const ISSUED_AR_DOC = {
  id: 41,
  reference: "YALA-RH-2026-000041",
  direction: "outgoing",
  category: "hr",
  template_key: "official_administrative_letter",
  department: "الموارد البشرية",
  language: "ar",
  status: "issued",
  locked: true,
  subject: "قرار تعيين — الموارد البشرية",
  recipient_name: "Mama Soumare",
  recipient_address: "إدارة الموارد البشرية — نواكشوط",
  recipient_kind: "employee",
  recipient_record_id: "1",
  city_name: "Nouakchott",
  place_of_issuance: "Nouakchott",
  issued_on: "2026-12-20",
  greeting: "السيدة المحترمة،",
  body: '<p dir="rtl">يسرّنا أن نحيطكم علمًا بأنه قد تمّت الموافقة على تعيينكم في منصبكم الجديد، وذلك ابتداءً من تاريخ سريان هذا القرار.</p><p dir="rtl">وتفضّلوا بقبول فائق الاحترام والتقدير.</p>',
  closing: "وفّقكم الله،",
  attachments_note: "",
  signatory_name: "Housseinou Sakho",
  signatory_title: "المؤسس والمدير العام",
  signature_applied: true,
  stamp_applied: true,
  verification_token: "11111111-2222-3333-4444-555555555555",
  versions: [{ version_number: 3, created_at: "2026-12-20T10:00:00Z", snapshot: { status: "issued" } }],
};

const TRANSLATED_FR_DRAFT = {
  ...ISSUED_AR_DOC,
  id: 42,
  reference: "YALA-RH-2026-000042",
  status: "draft",
  locked: false,
  language: "fr",
  department: "Ressources humaines",
  subject: "Décision de nomination — Ressources humaines",
  recipient_address: "Direction des ressources humaines — Nouakchott",
  greeting: "Madame,",
  body: "<p>Nous avons le plaisir de vous informer que votre nomination à votre nouveau poste a été approuvée, avec effet à la date d'entrée en vigueur de la présente décision.</p><p>Nous vous prions d'agréer l'expression de notre haute considération.</p>",
  closing: "Bien cordialement,",
  signatory_title: "Fondateur et Directeur Général",
  signature_applied: false,
  stamp_applied: false,
  translation_of: { id: 41, reference: "YALA-RH-2026-000041", language: "ar", status: "issued" },
  versions: [{ version_number: 1, created_at: "2026-12-24T15:00:00Z", snapshot: { status: "draft" } }],
};

beforeEach(() => {
  fetchCorrespondenceCatalog.mockResolvedValue({ data: CATALOG });
  fetchCorrespondenceLookups.mockResolvedValue({ data: LOOKUPS });
  fetchCorrespondenceIdentity.mockResolvedValue({ data: IDENTITY });
  fetchCorrespondenceDashboard.mockResolvedValue({ data: { counts: {} } });
  fetchStampPreview.mockRejectedValue(new Error("no stamp"));
  fetchSignaturePreview.mockRejectedValue(new Error("no signature"));
  translateCorrespondenceFields.mockResolvedValue({ data: { fields: {} } });
});

function dump(name, container) {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name), container.innerHTML, "utf8");
}

describe("correspondence translation captures", () => {
  it("captures the translate dialog on an issued Arabic document", async () => {
    fetchCorrespondenceDocument.mockResolvedValue({ data: ISSUED_AR_DOC });
    const { container } = render(<CorrespondenceCenter pathname="/admin/correspondence/41" />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Document Actions/i })).toBeInTheDocument()
    );
    await waitFor(() => expect(container.innerHTML).toContain("قرار تعيين"));
    fireEvent.click(screen.getByRole("button", { name: /Document Actions/i }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Translate/i }));
    await waitFor(() => expect(container.innerHTML).toContain("corr-modal"));
    dump("translate-dialog.html", container);
    expect(fs.existsSync(path.join(OUT, "translate-dialog.html"))).toBe(true);
  });

  it("captures the translated French draft under review", async () => {
    fetchCorrespondenceDocument.mockResolvedValue({ data: TRANSLATED_FR_DRAFT });
    const { container } = render(<CorrespondenceCenter pathname="/admin/correspondence/42" />);
    await waitFor(() => expect(container.innerHTML).toContain("Décision de nomination"));
    dump("translated-draft.html", container);
    expect(fs.existsSync(path.join(OUT, "translated-draft.html"))).toBe(true);
  });
});

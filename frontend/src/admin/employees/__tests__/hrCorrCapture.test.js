import React from "react";
import { render, waitFor, fireEvent } from "@testing-library/react";
import fs from "fs";
import path from "path";

import HrChrome from "../HrChrome";
import HrCorrespondence from "../HrCorrespondence";
import EmployeeDocumentsPanel from "../EmployeeDocumentsPanel";
import { writeHrLang } from "../hrCopy";

jest.mock("../../correspondence/correspondenceApi", () => ({
  deleteCorrespondenceDocument: jest.fn(),
  downloadBlob: jest.fn(),
  downloadCorrespondencePdf: jest.fn(),
  downloadCorrespondenceWord: jest.fn(),
  fetchCorrespondenceDocuments: jest.fn(),
  fetchCorrespondenceLookups: jest.fn(),
  shareCorrespondenceDocument: jest.fn(),
  voidCorrespondenceDocument: jest.fn(),
}));
jest.mock("../hrCorrespondenceApi", () => ({
  fetchRegisterCategories: jest.fn(),
  fetchEmployeeDocuments: jest.fn(),
  updateRegisterMeta: jest.fn(),
  linkEmployeeToDocument: jest.fn(),
  unlinkEmployeeFromDocument: jest.fn(),
}));

const corrApi = require("../../correspondence/correspondenceApi");
const regApi = require("../hrCorrespondenceApi");

const OUT = path.resolve(__dirname, "..", "..", "..", "..", "release", "hr-preview");

const CATEGORIES = [
  ["nominations", "Appointments and Assignments", "Nominations et affectations", "التعيينات والتكليفات", 2],
  ["recruitment", "Recruitment and Hiring", "Recrutement et embauche", "التوظيف والاستقطاب", 1],
  ["contracts", "Employment Contracts", "Contrats de travail", "عقود العمل", 3],
  ["attestations", "Attestations and Certificates", "Attestations et certificats", "الإفادات والشهادات", 4],
  ["promotions_mutations", "Promotions and Transfers", "Promotions et mutations", "الترقيات والتحويلات", 0],
  ["authorizations", "Authorizations and Powers of Attorney", "Autorisations et procurations", "التفويضات والتوكيلات", 1],
  ["leave", "Leave and Absences", "Congés et absences", "الإجازات والغيابات", 2],
  ["mission_orders", "Mission Orders", "Ordres de mission", "أوامر المهمة", 1],
  ["training", "Professional Training", "Formation professionnelle", "التكوين المهني", 1],
  ["payroll", "Remuneration and Salary Attestations", "Rémunération et attestations de salaire", "الأجور وإفادات الراتب", 2],
  ["discipline", "Warnings and Discipline", "Avertissements et discipline", "الإنذارات والانضباط", 1],
  ["admin_notifications", "Administrative Notifications", "Notifications administratives", "الإشعارات الإدارية", 3],
  ["end_of_contract", "End of Contract and Resignation", "Fin de contrat et démission", "نهاية العقد والاستقالة", 0],
  ["general_admin", "General Administration", "Administration générale", "الإدارة العامة", 5],
  ["direction_generale", "Executive Management", "Direction Générale", "المديرية العامة", 2],
  ["banking_finance", "Banking and Financial Correspondence", "Correspondance bancaire et financière", "المراسلات المصرفية والمالية", 4],
  ["institutional", "Institutional Correspondence", "Correspondance institutionnelle", "المراسلات المؤسسية", 3],
  ["partnerships", "Partnerships and Business Relations", "Partenariats et relations commerciales", "الشراكات والعلاقات التجارية", 2],
  ["archives", "Documentary Archives", "Archives documentaires", "الأرشيف الوثائقي", 6],
];

const IDX = { en: 1, fr: 2, ar: 3 };

const DOCUMENTS = [
  {
    id: 11,
    reference: "YALA-DIR-2027-0001",
    subject: "Nomination au poste de Conseillère spéciale",
    category: "governance",
    register_category: "nominations",
    recipient_name: "Mama Soumare",
    linked_employees: [
      { id: 1, employee_number: "YAM110001SOU", full_name: "Mama Soumare", department: "Direction Générale", linked_at: "2027-01-15T10:00:00Z" },
    ],
    department: "Direction Générale",
    language: "fr",
    status: "issued",
    locked: true,
    issued_on: "2027-01-15",
    effective_on: "2027-01-15",
    confidential: false,
  },
  {
    id: 12,
    reference: "YALA-DIR-2027-0002",
    subject: "Nomination au poste de Conseiller et Coordinateur Général",
    category: "governance",
    register_category: "nominations",
    recipient_name: "Aboubacri Mamadou Sy",
    linked_employees: [
      { id: 2, employee_number: "YAM110002SYS", full_name: "Aboubacri Mamadou Sy", department: "Direction Générale", linked_at: "2027-01-15T10:05:00Z" },
    ],
    department: "Direction Générale",
    language: "fr",
    status: "issued",
    locked: true,
    issued_on: "2027-01-15",
    effective_on: "2027-01-15",
    confidential: false,
  },
  {
    id: 13,
    reference: "YALA-HR-2027-0014",
    subject: "Attestation de travail",
    category: "hr",
    register_category: "attestations",
    recipient_name: "Fatou Dia",
    linked_employees: [
      { id: 3, employee_number: "YAM110003DIA", full_name: "Fatou Dia", department: "Operations", linked_at: "2027-01-16T09:00:00Z" },
    ],
    department: "Operations",
    language: "ar",
    status: "signed",
    locked: false,
    issued_on: "2027-01-16",
    effective_on: null,
    confidential: false,
  },
  {
    id: 14,
    reference: "YALA-FIN-2027-0003",
    subject: "Attestation bancaire — compte société",
    category: "finance",
    register_category: "banking_finance",
    recipient_name: "Banque Populaire de Mauritanie",
    linked_employees: [],
    department: "Finance",
    language: "fr",
    status: "issued",
    locked: true,
    issued_on: "2027-01-12",
    effective_on: null,
    confidential: true,
  },
  {
    id: 15,
    reference: "YALA-HR-2027-0021",
    subject: "Attestation de stage",
    category: "hr",
    register_category: "attestations",
    recipient_name: "Mariam Ba",
    linked_employees: [],
    department: "Human Resources",
    language: "fr",
    status: "draft",
    locked: false,
    issued_on: null,
    effective_on: null,
    confidential: false,
  },
];

function categoriesFor(lang) {
  return {
    data: {
      categories: CATEGORIES.map(([key, en, fr, ar, count]) => ({
        key,
        label: { en, fr, ar }[lang],
        restricted: key === "banking_finance" || key === "direction_generale",
        count,
      })),
      can_edit: true,
      can_view_confidential: true,
      can_void: true,
    },
  };
}

function setupMocks(lang) {
  corrApi.fetchCorrespondenceDocuments.mockResolvedValue({ data: DOCUMENTS });
  corrApi.fetchCorrespondenceLookups.mockResolvedValue({
    data: {
      employees: [
        { id: 1, kind: "employee", name: "Mama Soumare", detail: "Conseillère spéciale — Direction Générale" },
        { id: 2, kind: "employee", name: "Aboubacri Mamadou Sy", detail: "Conseiller — Direction Générale" },
        { id: 3, kind: "employee", name: "Fatou Dia", detail: "Analyste — Operations" },
      ],
    },
  });
  regApi.fetchRegisterCategories.mockResolvedValue(categoriesFor(lang));
  regApi.fetchEmployeeDocuments.mockResolvedValue({
    data: {
      employee: {
        id: 1,
        employee_number: "YAM110001SOU",
        full_name: "Mama Soumare",
        department: "Direction Générale",
        job_title: "Conseillère spéciale",
      },
      documents: DOCUMENTS.slice(0, 2),
    },
  });
}

async function capture(name, ui, { lang = "en", waitText } = {}) {
  writeHrLang(lang);
  setupMocks(lang);
  const { container } = render(ui);
  let html = "";
  await waitFor(() => {
    const node = container.querySelector(".yala-hr") || container.firstElementChild;
    html = node ? node.outerHTML : "";
    if (!html.includes(waitText || "yala-hr")) {
      throw new Error(`still waiting for ${waitText}`);
    }
  });
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, `${name}.html`), html);
}

describe("HR correspondence capture", () => {
  test("register page states", async () => {
    await capture("reg-fr", <HrChrome><HrCorrespondence /></HrChrome>, {
      lang: "fr",
      waitText: "YALA-DIR-2027-0001",
    });
    await capture("reg-en", <HrChrome><HrCorrespondence /></HrChrome>, {
      lang: "en",
      waitText: "YALA-DIR-2027-0001",
    });
    await capture("reg-ar", <HrChrome><HrCorrespondence /></HrChrome>, {
      lang: "ar",
      waitText: "YALA-DIR-2027-0001",
    });
  });

  test("employee documents panel", async () => {
    await capture("emp-docs-fr", <HrChrome><EmployeeDocumentsPanel employeeNumber="YAM110001SOU" /></HrChrome>, {
      lang: "fr",
      waitText: "Nomination au poste",
    });
  });

  test("actions menu and delete dialog", async () => {
    writeHrLang("fr");
    setupMocks("fr");
    const { container } = render(<HrChrome><HrCorrespondence /></HrChrome>);
    await waitFor(() => {
      if (!container.querySelector(".hr-act__trigger")) throw new Error("waiting");
    });

    // Open a mid-table row's menu and re-anchor the fixed menu under its
    // trigger so the static capture shows all items.
    const triggers = container.querySelectorAll(".hr-act__trigger");
    fireEvent.click(triggers[1]);
    await waitFor(() => {
      if (!container.querySelector(".hr-act__menu")) throw new Error("waiting");
    });
    const menu = container.querySelector(".hr-act__menu");
    menu.style.top = "100%";
    menu.style.bottom = "";
    menu.style.insetInlineEnd = "";
    menu.style.right = "0";
    menu.style.position = "absolute";
    fs.writeFileSync(
      path.join(OUT, "reg-menu.html"),
      container.querySelector(".yala-hr").outerHTML
    );

    // Open the draft row's menu and trigger the deletion confirmation.
    fireEvent.click(triggers[triggers.length - 1]);
    await waitFor(() => {
      if (!container.querySelector(".hr-act__item--danger")) throw new Error("waiting");
    });
    fireEvent.click(container.querySelector(".hr-act__item--danger"));
    await waitFor(() => {
      if (!container.querySelector(".hr-act__dialog")) throw new Error("waiting");
    });
    fs.writeFileSync(
      path.join(OUT, "reg-delete.html"),
      container.querySelector(".yala-hr").outerHTML
    );

    // Issued-document menu now also offers Supprimer — its dialog requires a
    // reason and explicit confirmation (CEO-authorized void, never hard delete).
    fireEvent.click(container.querySelector(".hr-act__dialog-actions .yala-hr__btn--ghost"));
    await waitFor(() => {
      if (container.querySelector(".hr-act__dialog")) throw new Error("waiting");
    });
    fireEvent.click(triggers[0]);
    await waitFor(() => {
      if (!container.querySelector(".hr-act__item--danger")) throw new Error("waiting");
    });
    fireEvent.click(container.querySelector(".hr-act__item--danger"));
    await waitFor(() => {
      if (!container.querySelector(".hr-act__reason")) throw new Error("waiting");
    });
    fs.writeFileSync(
      path.join(OUT, "reg-void.html"),
      container.querySelector(".yala-hr").outerHTML
    );
  });
});

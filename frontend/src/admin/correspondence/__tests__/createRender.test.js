import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key, options) => (options && options.defaultValue) || _key,
    i18n: { language: "en", changeLanguage: jest.fn() },
  }),
}));

jest.mock("../correspondenceApi", () => ({
  fetchCorrespondenceCatalog: jest.fn(),
  fetchCorrespondenceLookups: jest.fn(),
  fetchCorrespondenceIdentity: jest.fn(),
  fetchCorrespondenceDashboard: jest.fn(),
  fetchCorrespondenceDocuments: jest.fn(),
  createCorrespondenceDocument: jest.fn(),
  updateCorrespondenceDocument: jest.fn(),
  createCustomTemplate: jest.fn(),
  downloadCorrespondencePdf: jest.fn(),
  downloadCorrespondenceWord: jest.fn(),
  fetchCorrespondenceDocument: jest.fn(),
  fetchSharedCorrespondence: jest.fn(),
  shareCorrespondenceDocument: jest.fn(),
  transitionCorrespondenceDocument: jest.fn(),
  translateCorrespondenceDocument: jest.fn(),
  translateCorrespondenceFields: jest.fn(),
  updateCorrespondenceIdentity: jest.fn(),
  fetchStampUsage: jest.fn(),
  fetchStampPreview: jest.fn(),
  fetchSignaturePreview: jest.fn(),
  sendCorrespondenceEmail: jest.fn(),
  searchCorrespondenceRecipients: jest.fn(),
  downloadBlob: jest.fn(),
}));

import CorrespondenceCenter from "../CorrespondenceCenter";
import {
  fetchCorrespondenceCatalog,
  fetchCorrespondenceLookups,
  fetchCorrespondenceIdentity,
  fetchCorrespondenceDashboard,
  fetchCorrespondenceDocuments,
  createCorrespondenceDocument,
  fetchCorrespondenceDocument,
  fetchStampPreview,
  fetchSignaturePreview,
  translateCorrespondenceDocument,
  translateCorrespondenceFields,
} from "../correspondenceApi";

const CATALOG = {
  categories: [
    { key: "administration", label: "Administration", prefix: "ADM" },
    { key: "custom", label: "Custom", prefix: "CUS" },
  ],
  templates: [
    {
      key: "official_administrative_letter",
      category: "administration",
      name: "Official Letter",
      subject: "Official subject",
      body: "Dear Sir or Madam,",
    },
    {
      key: "second_template",
      category: "administration",
      name: "Second Template",
      subject: "Second subject",
      body: "Second body",
    },
  ],
  custom_templates: [],
};

const LOOKUPS = {
  departments: ["Administration", "Operations"],
  cities: ["Nouakchott", "Nouadhibou"],
  employees: [{ kind: "employee", id: 1, name: "A Staff" }],
  drivers: [{ kind: "driver", id: 7, name: "B Driver" }],
  couriers: [],
  ambassadors: [],
};

const IDENTITY = {
  legal_name: "YALA TECHNOLOGIES – MAURITANIA SUARL",
  address_display: "Nouakchott",
  email: "support@yalataxi.live",
  website: "yalataxi.live",
  signatory: { name: "Housseinou Sakho" },
  signatory_role: "Fondateur et Directeur Général",
  signatory_profession: "Ingénieur en Informatique et Développeur Full Stack",
  signatory_contact: [
    "Email : sakho@yalataxi.live",
    "Téléphone : +222 22 11 43 73",
    "Site web : www.yalataxi.live",
  ],
};

beforeEach(() => {
  fetchCorrespondenceCatalog.mockResolvedValue({ data: CATALOG });
  fetchCorrespondenceLookups.mockResolvedValue({ data: LOOKUPS });
  fetchCorrespondenceIdentity.mockResolvedValue({ data: IDENTITY });
  fetchCorrespondenceDashboard.mockResolvedValue({ data: { counts: {} } });
  fetchCorrespondenceDocuments.mockResolvedValue({ data: [] });
  createCorrespondenceDocument.mockResolvedValue({ data: { id: 5 } });
  fetchStampPreview.mockRejectedValue(new Error("no stamp"));
  fetchSignaturePreview.mockRejectedValue(new Error("no signature"));
});

const optionFor = (value) => document.querySelector(`option[value="${value}"]`);

describe("CorrespondenceCenter create view", () => {
  it("renders the create letter page without crashing", async () => {
    const { container } = render(<CorrespondenceCenter pathname="/admin/correspondence/create" />);
    await waitFor(() => expect(optionFor("second_template")).toBeInTheDocument());
    expect(screen.getAllByText(/Document category/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Letter type/i)).toBeInTheDocument();
    expect(container.querySelector(".corr-root.notranslate")).toBeInTheDocument();
    expect(container.querySelector(".corr-preview")).toBeInTheDocument();
    const signatory = container.querySelector(".corr-preview__sign");
    expect(signatory.querySelector("strong").textContent).toBe("Housseinou Sakho");
    // Contact details live in the footer, not under the signature block.
    expect(signatory.textContent).not.toContain("sakho@yalataxi.live");
    const footer = container.querySelector(".corr-preview__foot");
    expect(footer.textContent).toContain("support@yalataxi.live");
    expect(footer.textContent).toContain("+222 22 11 43 73");
  });

  it("switches templates and applies subject/body to the draft", async () => {
    render(<CorrespondenceCenter pathname="/admin/correspondence/create" />);
    await waitFor(() => expect(optionFor("second_template")).toBeInTheDocument());
    fireEvent.change(optionFor("second_template").closest("select"), {
      target: { value: "second_template" },
    });
    await waitFor(() => {
      const inputs = Array.from(document.querySelectorAll(".corr-form input"));
      expect(inputs.some((el) => el.value === "Second subject")).toBe(true);
    });
    expect(document.querySelector(".corr-preview").textContent).toContain("Second subject");
  });

  it("supports Arabic RTL mode", async () => {
    const { container } = render(<CorrespondenceCenter pathname="/admin/correspondence/create" />);
    await waitFor(() => expect(screen.getByText(/Letter type/i)).toBeInTheDocument());
    const langSelect = container.querySelector(".corr-header select");
    fireEvent.change(langSelect, { target: { value: "ar" } });
    await waitFor(() => expect(container.querySelector(".corr-root")).toHaveAttribute("dir", "rtl"));
    fireEvent.change(langSelect, { target: { value: "en" } });
    await waitFor(() => expect(container.querySelector(".corr-root")).toHaveAttribute("dir", "ltr"));
  });

  it("saves a draft through the create endpoint", async () => {
    render(<CorrespondenceCenter pathname="/admin/correspondence/create" />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Document Actions/i })).toBeInTheDocument()
    );
    fireEvent.click(screen.getByRole("button", { name: /Document Actions/i }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Save draft/i }));
    await waitFor(() =>
      expect(createCorrespondenceDocument).toHaveBeenCalledWith(
        expect.objectContaining({ direction: "outgoing", template_key: "official_administrative_letter" })
      )
    );
  });

  it("renders the three organized dropdown menus", async () => {
    render(<CorrespondenceCenter pathname="/admin/correspondence/create" />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Administrative Correspondence/i })).toBeInTheDocument()
    );
    expect(screen.getByRole("button", { name: /Document Actions/i })).toBeInTheDocument();
    // Sections menu exposes all nine module pages with the current one marked.
    fireEvent.click(screen.getByRole("button", { name: /Administrative Correspondence/i }));
    const links = await screen.findAllByRole("menuitem");
    expect(links.length).toBe(9);
    expect(links[0].getAttribute("href")).toBe("/admin/correspondence");
    expect(links.some((el) => el.getAttribute("aria-current") === "page")).toBe(true);
    // The old horizontal pill row is gone.
    expect(document.querySelectorAll(".corr-subnav > a").length).toBe(0);
  });

  it("keeps the recipient as free text and does not bind a typed name to a platform record", async () => {
    render(<CorrespondenceCenter pathname="/admin/correspondence/create" />);
    await waitFor(() => expect(screen.getByText(/Recipient information/i)).toBeInTheDocument());
    const recipient = screen.getByLabelText(/^Recipient$/i);
    expect(recipient.tagName).toBe("INPUT");
    expect(recipient).not.toHaveAttribute("list");
    expect(document.getElementById("corr-recipients")).toBeNull();
    fireEvent.change(recipient, { target: { value: "Ministry of Finance" } });
    expect(recipient).toHaveValue("Ministry of Finance");
    fireEvent.click(screen.getByRole("button", { name: /Document Actions/i }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Save draft/i }));
    await waitFor(() =>
      expect(createCorrespondenceDocument).toHaveBeenCalledWith(
        expect.objectContaining({
          recipient_name: "Ministry of Finance",
          recipient_kind: "",
          recipient_record_id: "",
        })
      )
    );
  });

  it("shows only status-appropriate actions inside the document dropdown", async () => {
    render(<CorrespondenceCenter pathname="/admin/correspondence/create" />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Document Actions/i })).toBeInTheDocument()
    );
    fireEvent.click(screen.getByRole("button", { name: /Document Actions/i }));
    // Unsaved new draft: only Save draft is offered — no approve/sign/issue.
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((el) => el.textContent).join(" ")).toMatch(/Save draft/);
    expect(items.length).toBe(1);
  });

  it("translates the letter content when the document language changes", async () => {
    translateCorrespondenceFields.mockResolvedValue({
      data: { fields: { subject: "موضوع مترجم", department: "الإدارة" } },
    });
    render(<CorrespondenceCenter pathname="/admin/correspondence/create" />);
    await waitFor(() => expect(screen.getByText(/Letter type/i)).toBeInTheDocument());
    const subject = screen.getByLabelText(/^Subject$/i);
    fireEvent.change(subject, { target: { value: "Sujet personnalisé" } });
    const docLangOption = document.querySelector('.corr-form option[value="ar"]');
    fireEvent.change(docLangOption.closest("select"), { target: { value: "ar" } });
    await waitFor(() => expect(translateCorrespondenceFields).toHaveBeenCalled());
    const call = translateCorrespondenceFields.mock.calls[0][0];
    expect(call.source_language).toBe("fr");
    expect(call.target_language).toBe("ar");
    expect(call.fields.subject).toBe("Sujet personnalisé");
    await waitFor(() => expect(subject).toHaveValue("موضوع مترجم"));
  });

  it("creates a translated draft copy for a saved document", async () => {
    fetchCorrespondenceDocument.mockResolvedValue({
      data: {
        id: 5,
        reference: "YALA-ADM-2026-000001",
        status: "issued",
        locked: true,
        language: "fr",
        subject: "Lettre officielle",
        versions: [],
      },
    });
    translateCorrespondenceDocument.mockResolvedValue({ data: { id: 9 } });
    render(<CorrespondenceCenter pathname="/admin/correspondence/5" />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Document Actions/i })).toBeInTheDocument()
    );
    fireEvent.click(screen.getByRole("button", { name: /Document Actions/i }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Translate/i }));
    fireEvent.click(await screen.findByRole("button", { name: /^Translate$/i }));
    await waitFor(() =>
      expect(translateCorrespondenceDocument).toHaveBeenCalledWith(5, "ar")
    );
  });
});

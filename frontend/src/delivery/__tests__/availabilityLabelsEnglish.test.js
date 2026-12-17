/**
 * The four availability labels - GO ONLINE, GO OFFLINE, ONLINE, OFFLINE - are shown in
 * English in every language (English, French, Arabic), on the Driver and Delivery apps.
 */
import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import i18n from "../../i18n";

jest.mock("../DeliveryMapBackdrop", () => () => <div data-testid="delivery-map-backdrop" />);
jest.mock("../../components/NotificationCenter", () => () => null);
jest.mock("../useCourierMenuData", () => ({
  useCourierMenuData: () => ({ profile: { fullName: "Test Courier", online: false }, documentAlertCount: 0, loading: false }),
}));
jest.mock("../../navigation/inAppNavigation", () => ({ navigateInApp: jest.fn() }));

import { DeliveryCourierShell } from "../DeliveryUberLayout";
import DriverDashboardContent from "../../driver/dashboard/DriverDashboardContent";
import HamburgerMenu from "../../driver/components/HamburgerMenu";

const LANGUAGES = ["en", "fr", "ar"];
const FRENCH_OR_ARABIC = /EN LIGNE|HORS LIGNE|PASSER EN LIGNE|متصل|غير متصل|انتقل/;

const driverProps = {
  driverProfile: { user: { first_name: "A", last_name: "B" }, driver_level: "silver", is_approved: true },
  toggleLoading: false,
  toggleError: "",
  documentsBlockOnline: false,
  todayEarnings: 1840,
  onToggleAvailability: jest.fn(),
  onOpenMenu: jest.fn(),
  onRecenter: jest.fn(),
};

afterEach(async () => {
  await act(async () => {
    await i18n.changeLanguage("en");
  });
});

describe.each(LANGUAGES)("availability labels stay English in %s", (lang) => {
  beforeEach(async () => {
    await act(async () => {
      await i18n.changeLanguage(lang);
    });
  });

  it("Driver OFFLINE: OFFLINE indicator and GO ONLINE button", () => {
    const { container } = render(<DriverDashboardContent {...driverProps} isOnline={false} />);
    expect(screen.getByRole("status")).toHaveTextContent(/^OFFLINE$/);
    expect(screen.getByRole("button", { name: /GO ONLINE/ })).toHaveTextContent("GO ONLINE");
    expect(container.textContent).not.toMatch(FRENCH_OR_ARABIC);
  });

  it("Driver ONLINE: ONLINE indicator, no GO ONLINE / GO OFFLINE on the home screen", () => {
    const { container } = render(<DriverDashboardContent {...driverProps} isOnline />);
    expect(screen.getByRole("status")).toHaveTextContent(/^ONLINE$/);
    expect(screen.queryByText("GO ONLINE")).not.toBeInTheDocument();
    expect(screen.queryByText("GO OFFLINE")).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(FRENCH_OR_ARABIC);
  });

  it("Driver main menu: ONLINE status and GO OFFLINE", () => {
    const { container } = render(
      <HamburgerMenu isOpen onClose={jest.fn()} onNavigate={jest.fn()} onLogout={jest.fn()} onGoOffline={jest.fn()} driverProfile={{ first_name: "A", last_name: "B", is_online: true }} />
    );
    expect(screen.getByText("GO OFFLINE")).toBeInTheDocument();
    expect(container.querySelector(".hm-status")).toHaveTextContent(/^ONLINE$/);
  });

  it("Driver main menu offline: OFFLINE status", () => {
    const { container } = render(
      <HamburgerMenu isOpen onClose={jest.fn()} onNavigate={jest.fn()} onLogout={jest.fn()} onGoOffline={jest.fn()} driverProfile={{ first_name: "A", last_name: "B", is_online: false }} />
    );
    expect(container.querySelector(".hm-status")).toHaveTextContent(/^OFFLINE$/);
    expect(screen.queryByText("GO OFFLINE")).not.toBeInTheDocument();
  });

  it("Delivery OFFLINE: OFFLINE indicator and GO ONLINE button", () => {
    const { container } = render(<DeliveryCourierShell statusOnline={false} onToggleOnline={jest.fn()} todayEarnings={{ amount: "1840" }} />);
    expect(screen.getByRole("status")).toHaveTextContent(/^OFFLINE$/);
    expect(screen.getByRole("button", { name: /GO ONLINE/ })).toHaveTextContent("GO ONLINE");
    expect(container.querySelector(".dch-dock").textContent).not.toMatch(FRENCH_OR_ARABIC);
    expect(screen.getByRole("status").textContent).not.toMatch(FRENCH_OR_ARABIC);
  });

  it("Delivery ONLINE: ONLINE indicator and GO OFFLINE only in the main menu", () => {
    render(<DeliveryCourierShell statusOnline onToggleOnline={jest.fn()} todayEarnings={{ amount: "1840" }} />);
    expect(screen.getByRole("status")).toHaveTextContent(/^ONLINE$/);
    expect(screen.queryByText("GO OFFLINE")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("driverHome.openMenu") }));
    expect(screen.getByText("GO OFFLINE")).toBeInTheDocument();
  });
});

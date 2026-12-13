import React from "react";
import { render, screen } from "@testing-library/react";
import RiderHamburgerMenu from "./RiderHamburgerMenu";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key) =>
      ({
        "common.rider": "YALA Rider",
        "riderMenu.close": "Close menu",
        "riderMenu.label": "Rider menu",
        "riderMenu.myRides": "My Rides",
        "riderMenu.book": "Book a Ride",
        "riderMenu.history": "Trip History",
        "riderMenu.saved": "Saved Places",
        "riderMenu.myDeliveries": "My deliveries",
        "riderMenu.orderDelivery": "Request a delivery",
        "riderMenu.trackDelivery": "Track my delivery",
        "riderMenu.deliveryHistory": "Delivery history",
        "riderMenu.myAccount": "My Account",
        "riderMenu.personal": "Personal Information",
        "riderMenu.payments": "Payments & Wallet",
        "riderMenu.settings": "Settings",
        "riderMenu.inviteSection": "Invite & Earn",
        "riderMenu.invite": "YALA Ambassador Program",
        "riderMenu.servicesSection": "YALA Services",
        "riderMenu.services": "Services",
        "riderMenu.helpSection": "Help & Support",
        "riderMenu.support": "Customer support",
        "riderMenu.safety": "Safety information",
        "riderMenu.privacy": "Privacy",
        "riderMenu.logout": "Log out",
        "riderMenu.status.verified": "Verified",
      }[key] || key),
    i18n: { language: "en" },
  }),
}));

test("rider menu shows the account sections and verification status", () => {
  render(
    <RiderHamburgerMenu
      isOpen
      riderProfile={{ first_name: "Aicha", last_name: "Mint", rider_status: "approved" }}
    />
  );

  expect(screen.getByRole("heading", { name: "Aicha Mint" })).toBeTruthy();
  expect(screen.getByText("Verified")).toBeTruthy();
  expect(screen.queryByText(/Tap a destination/i)).toBeNull();
  expect(screen.getByRole("button", { name: "Book a Ride" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Trip History" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Saved Places" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Request a delivery" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Track my delivery" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Delivery history" })).toBeTruthy();
  const labels = screen.getAllByRole("button").map((button) => button.textContent);
  const ridesIndex = labels.findIndex((label) => label.includes("Trip History"));
  const deliveryIndex = labels.findIndex((label) => label.includes("Request a delivery"));
  const accountIndex = labels.findIndex((label) => label.includes("Personal Information"));
  expect(ridesIndex).toBeLessThan(deliveryIndex);
  expect(deliveryIndex).toBeLessThan(accountIndex);
  expect(screen.getByRole("button", { name: "Personal Information" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Payments & Wallet" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "YALA Ambassador Program" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Services" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Customer support" })).toBeTruthy();
  expect(screen.queryByText("Delivery")).toBeNull();
});

import React from "react";
import { render, screen, fireEvent, act, renderHook } from "@testing-library/react";

jest.mock("./useCourierMenuData", () => ({
  useCourierMenuData: () => ({
    profile: {
      fullName: "Mariam Fall",
      photoUrl: "",
      online: false,
      courierTypeLabel: "Motorcycle courier",
      completedDeliveries: 12,
      courierId: "DLV-42",
    },
    documentAlertCount: 2,
    loading: false,
  }),
}));

jest.mock("../components/NotificationCenter", () => (props) => {
  const React2 = require("react");
  React2.useEffect(() => {
    props.onUnreadCountChange?.(4);
  }, []);
  return <div data-testid="notification-center" data-open={String(props.open)} />;
});

jest.mock("./DeliveryMapBackdrop", () => () => null);
jest.mock("./components/CourierBottomNav", () => () => null);
jest.mock("./components/CourierBottomSheet", () => ({ children }) => <div>{children}</div>);
jest.mock("./components/CourierTopSummary", () => () => null);
jest.mock("../native/platform", () => ({ isDeliveryUberUI: () => true }));

jest.mock("./DeliveryShared", () => ({
  apiRequest: jest.fn(() => Promise.resolve({ ok: true })),
}));

import DeliveryCourierMenu from "./DeliveryCourierMenu";
import { DeliveryCourierShell } from "./DeliveryUberLayout";
import useCourierLocationReporter from "./useCourierLocationReporter";
import { apiRequest } from "./DeliveryShared";

describe("courier navigation drawer", () => {
  const menuProps = {
    open: true,
    onClose: jest.fn(),
    onOpenNotifications: jest.fn(),
    notificationCount: 3,
  };

  const requiredItems = [
    "Courier Profile",
    "Personal Information",
    "Courier Documents",
    "Delivery Vehicle Information",
    "Working City",
    "Earnings & Wallet",
    "Delivery History",
    "Notifications",
    "Help & Support",
    "Account Settings",
    "Logout",
  ];

  it("exposes every approved destination", () => {
    render(<DeliveryCourierMenu {...menuProps} />);
    for (const label of requiredItems) {
      expect(
        screen.getByRole("button", { name: new RegExp(label, "i") })
      ).toBeInTheDocument();
    }
  });

  it("organizes items into named sections", () => {
    render(<DeliveryCourierMenu {...menuProps} />);
    const sections = document.querySelectorAll(".delivery-uber__menu-subtitle");
    expect(sections.length).toBeGreaterThanOrEqual(3);
  });

  it("routes to existing courier pages", () => {
    const dispatchSpy = jest.spyOn(window, "dispatchEvent");
    render(<DeliveryCourierMenu {...menuProps} />);
    const expected = {
      "Courier Profile": "/delivery/account",
      "Personal Information": "/delivery/profile/edit",
      "Courier Documents": "/delivery/documents",
      "Delivery Vehicle Information": "/delivery/vehicle-setup",
      "Earnings & Wallet": "/delivery/earnings",
      "Delivery History": "/delivery/history",
      "Help & Support": "/delivery/support",
      "Account Settings": "/delivery/settings",
    };
    for (const label of Object.keys(expected)) {
      fireEvent.click(screen.getByRole("button", { name: new RegExp(label, "i") }));
      expect(window.location.pathname).toBe(expected[label].split("#")[0]);
    }
    dispatchSpy.mockRestore();
  });
});

describe("courier top bar", () => {
  it("shows a bell button with unread badge that opens notifications", async () => {
    render(
      <DeliveryCourierShell statusOnline={true} onToggleOnline={jest.fn()} onRefresh={jest.fn()}>
        <div />
      </DeliveryCourierShell>
    );
    const bell = await screen.findByRole("button", { name: /open notifications/i });
    const badge = document.querySelector(".cce-menu-btn__badge");
    expect(badge).not.toBeNull();
    expect(badge).toHaveTextContent("4");
    fireEvent.click(bell);
    expect(screen.getByTestId("notification-center")).toHaveAttribute("data-open", "true");
  });

  it("keeps menu and online-toggle controls in the top bar", () => {
    render(
      <DeliveryCourierShell statusOnline={false} onToggleOnline={jest.fn()} onRefresh={jest.fn()}>
        <div />
      </DeliveryCourierShell>
    );
    expect(screen.getByRole("button", { name: /^menu$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /go online/i })).toBeInTheDocument();
  });
});

describe("courier GPS reporting", () => {
  let captured;

  beforeEach(() => {
    captured = null;
    apiRequest.mockClear();
    navigator.geolocation = {
      watchPosition: jest.fn((cb) => {
        captured = cb;
        return 7;
      }),
      clearWatch: jest.fn(),
    };
  });

  const emit = (lat, lng) => {
    act(() => {
      captured({ coords: { latitude: lat, longitude: lng } });
    });
  };

  it("reports coordinates inside the service area", () => {
    renderHook(() => useCourierLocationReporter({ enabled: true }));
    emit(18.0735, -15.9582);
    expect(apiRequest).toHaveBeenCalledTimes(1);
    const body = JSON.parse(apiRequest.mock.calls[0][1].body);
    expect(body.lat).toBeCloseTo(18.0735);
    expect(body.lng).toBeCloseTo(-15.9582);
  });

  it("never reports Null-Island or out-of-area coordinates", () => {
    renderHook(() => useCourierLocationReporter({ enabled: true }));
    emit(0, 0);           // Null Island
    emit(48.8566, 2.3522); // Paris — outside Mauritania service area
    emit("not-a-number", "x");
    expect(apiRequest).not.toHaveBeenCalled();
  });
});

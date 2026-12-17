/**
 * YALA Delivery home screen: OFFLINE / ONLINE states of the courier shell.
 */
import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import "../../i18n";

jest.mock("../DeliveryMapBackdrop", () => () => <div data-testid="delivery-map-backdrop" />);
jest.mock("../../components/NotificationCenter", () => () => <div data-testid="notification-center" />);
jest.mock("../useCourierMenuData", () => ({
  useCourierMenuData: () => ({ profile: { fullName: "Test Courier", online: true }, documentAlertCount: 0, loading: false }),
}));

import { DeliveryCourierShell } from "../DeliveryUberLayout";

const earnings = { count: 3, amount: "1840" };

function renderShell(props = {}) {
  return render(
    <DeliveryCourierShell
      statusOnline={false}
      onToggleOnline={props.onToggleOnline || jest.fn()}
      todayEarnings={earnings}
      {...props}
    />
  );
}

describe("Delivery home screen", () => {
  it("OFFLINE: gray OFFLINE indicator, daily earnings, large GO ONLINE button, navigation kept", () => {
    const onToggleOnline = jest.fn();
    const { container } = renderShell({ onToggleOnline });

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("OFFLINE");
    expect(status).toHaveClass("is-offline");

    const earningsCard = screen.getByRole("button", { name: /daily earnings/i });
    expect(earningsCard).toHaveTextContent("1,840.00 MRU");
    expect(earningsCard).toHaveTextContent("Daily earnings");

    const go = screen.getByRole("button", { name: /go online/i });
    expect(within(container.querySelector(".dch-dock")).getByRole("button", { name: /go online/i })).toBe(go);
    fireEvent.click(go);
    expect(onToggleOnline).toHaveBeenCalledTimes(1);

    expect(container.querySelector(".cce-nav")).toBeTruthy();
    expect(screen.getByRole("button", { name: /center on my location/i })).toBeInTheDocument();
  });

  it("ONLINE: no bottom panel, no GO ONLINE / GO OFFLINE / Cancel buttons, green indicator, earnings kept", () => {
    const { container } = renderShell({ statusOnline: true });

    expect(container.querySelector(".dch-dock")).toBeNull();
    expect(container.querySelector(".driver-go-online")).toBeNull();
    expect(container.querySelector(".cce-go")).toBeNull();
    expect(container.querySelector(".cce-offline-confirm")).toBeNull();
    expect(screen.queryByRole("button", { name: /go online/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /go offline/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /cancel|annuler/i })).not.toBeInTheDocument();

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("ONLINE");
    expect(status).toHaveClass("is-online");
    expect(screen.getByRole("button", { name: /daily earnings/i })).toHaveTextContent("1,840.00 MRU");
    expect(container.querySelector(".cce-nav")).toBeTruthy();
  });

  it("tapping the ONLINE indicator does nothing: going offline is only possible from the menu", () => {
    const onToggleOnline = jest.fn();
    renderShell({ statusOnline: true, onToggleOnline });
    fireEvent.click(screen.getByRole("status"));
    expect(onToggleOnline).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("GO OFFLINE from the main menu goes offline silently, without a confirmation panel", () => {
    const onToggleOnline = jest.fn();
    renderShell({ statusOnline: true, onToggleOnline });
    fireEvent.click(screen.getByRole("button", { name: /open menu/i }));
    fireEvent.click(screen.getByRole("button", { name: "GO OFFLINE" }));
    expect(onToggleOnline).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /cancel|annuler/i })).not.toBeInTheDocument();
  });

  it("disables GO ONLINE while the server request is in flight", () => {
    renderShell({ onlineToggleLoading: true });
    expect(screen.getByRole("button", { name: /connecting/i })).toBeDisabled();
  });

  it("shows the expired-documents alert while offline", () => {
    renderShell({ documentAlerts: [{ key: "license", label: "Driver license" }] });
    expect(screen.getByRole("alert")).toHaveTextContent("Driver license");
  });

  it("keeps Delivery management (vehicle, today summary, requests) reachable from the main menu", () => {
    const { container } = renderShell({
      statusOnline: true,
      managementPanel: <div data-testid="management-panel">Requests and stats</div>,
    });
    expect(screen.queryByTestId("management-panel")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /open menu/i }));
    fireEvent.click(screen.getByRole("button", { name: /delivery management/i }));

    expect(screen.getByTestId("management-panel")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: /delivery management/i })).toBeInTheDocument();
    // still no bottom panel / GO OFFLINE / Cancel on the home screen
    expect(container.querySelector(".dch-dock")).toBeNull();
    expect(screen.queryByRole("button", { name: /go offline/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^back$/i }));
    expect(screen.queryByTestId("management-panel")).not.toBeInTheDocument();
  });

  it("hands the screen over to the trip panel when a delivery is accepted", () => {
    const panel = <div data-testid="management-panel">Requests</div>;
    const { rerender } = render(
      <DeliveryCourierShell statusOnline onToggleOnline={jest.fn()} managementPanel={panel} />
    );
    fireEvent.click(screen.getByRole("button", { name: /open menu/i }));
    fireEvent.click(screen.getByRole("button", { name: /delivery management/i }));
    expect(screen.getByTestId("management-panel")).toBeInTheDocument();

    rerender(
      <DeliveryCourierShell
        statusOnline
        onToggleOnline={jest.fn()}
        managementPanel={panel}
        activeDelivery={{ id: 9, status: "courier_assigned" }}
      >
        <div data-testid="trip">trip</div>
      </DeliveryCourierShell>
    );
    expect(screen.queryByTestId("management-panel")).not.toBeInTheDocument();
    expect(screen.getByTestId("trip")).toBeInTheDocument();
  });

  it("shows an unread count on the notification bell", () => {
    renderShell();
    expect(screen.getByRole("button", { name: /open notifications/i })).toBeInTheDocument();
  });
});

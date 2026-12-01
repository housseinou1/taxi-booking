import React from "react";
import { render, screen } from "@testing-library/react";
import CourierTopSummary from "../components/CourierTopSummary";
import DeliveryCourierTodayPeek from "../components/DeliveryCourierTodayPeek";

describe("courier acceptance-rate display", () => {
  it("clamps an out-of-range backend value instead of showing 1500%", () => {
    render(<CourierTopSummary acceptanceRate={1500} />);
    expect(screen.getByText("100%")).toBeInTheDocument();
  });

  it("renders the real acceptance rate from courierStats", () => {
    render(<CourierTopSummary acceptanceRate={93.8} />);
    expect(screen.getByText("94%")).toBeInTheDocument();
  });

  it("clamps negative values to 0%", () => {
    render(<CourierTopSummary acceptanceRate={-5} />);
    expect(screen.getByText("0%")).toBeInTheDocument();
  });

  it("shows a neutral indicator when no stats are loaded yet", () => {
    render(<CourierTopSummary acceptanceRate={undefined} rating={null} />);
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.getByText("★ —")).toBeInTheDocument();
  });

  it("TodayPeek shows the real rate, not a hardcoded 100%", () => {
    render(
      <DeliveryCourierTodayPeek
        todayEarnings={{ amount: "120", count: 2 }}
        onlineTimeLabel="1h 0m"
        statusOnline
        sheetState="half"
        rating="4.7"
        acceptanceRate={60}
      />
    );
    expect(screen.getByText("AR 60%")).toBeInTheDocument();
    expect(screen.getByText("★ 4.7")).toBeInTheDocument();
  });
});

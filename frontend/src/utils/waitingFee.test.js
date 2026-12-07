import { computeWaitingStatus, getWaitingFeeMessage } from "./waitingFee";

const arrivedMinutesAgo = (mins) =>
  new Date(Date.now() - mins * 60 * 1000).toISOString();

describe("computeWaitingStatus — flat waiting fee", () => {
  test("no fee inside the free window", () => {
    const s = computeWaitingStatus(arrivedMinutesAgo(2));
    expect(s.billingStarted).toBe(false);
    expect(s.estimatedFee).toBe(0);
  });

  test("single fixed 50 MRU charge once the free window ends", () => {
    const s = computeWaitingStatus(arrivedMinutesAgo(4));
    expect(s.billingStarted).toBe(true);
    expect(s.estimatedFee).toBe(50);
  });

  test("fee never accumulates or exceeds the flat charge", () => {
    expect(computeWaitingStatus(arrivedMinutesAgo(6)).estimatedFee).toBe(50);
    expect(computeWaitingStatus(arrivedMinutesAgo(10)).estimatedFee).toBe(50);
    expect(computeWaitingStatus(arrivedMinutesAgo(60)).estimatedFee).toBe(50);
  });
});

describe("getWaitingFeeMessage — no per-minute wording", () => {
  test("driver message states a one-time charge", () => {
    const s = computeWaitingStatus(arrivedMinutesAgo(4));
    const msg = getWaitingFeeMessage(s, { audience: "driver" });
    expect(msg).toContain("one-time");
    expect(msg).not.toMatch(/min ×|\/min/);
  });

  test("rider message states a one-time charge after the free window", () => {
    const s = computeWaitingStatus(arrivedMinutesAgo(4));
    const msg = getWaitingFeeMessage(s, { audience: "rider" });
    expect(msg).toContain("one-time");
    expect(msg).toContain("50");
  });
});

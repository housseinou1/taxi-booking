import { formatDailyEarnings } from "./earningsDisplay";

describe("formatDailyEarnings", () => {
  it("always shows two decimals and the MRU currency", () => {
    expect(formatDailyEarnings(0)).toBe("0.00 MRU");
    expect(formatDailyEarnings("1840")).toBe("1,840.00 MRU");
    expect(formatDailyEarnings("1250.5")).toBe("1,250.50 MRU");
    expect(formatDailyEarnings(1250.5)).toBe("1,250.50 MRU");
  });

  it("falls back to zero for missing or invalid amounts", () => {
    expect(formatDailyEarnings(null)).toBe("0.00 MRU");
    expect(formatDailyEarnings(undefined)).toBe("0.00 MRU");
    expect(formatDailyEarnings("")).toBe("0.00 MRU");
    expect(formatDailyEarnings("abc")).toBe("0.00 MRU");
  });

  it("does not round through floating point", () => {
    expect(formatDailyEarnings("0.29")).toBe("0.29 MRU");
    expect(formatDailyEarnings("12345678.9")).toBe("12,345,678.90 MRU");
  });
});

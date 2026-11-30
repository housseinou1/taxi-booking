jest.mock("./platform", () => ({
  isNative: () => true,
}));

describe("native token storage", () => {
  beforeEach(() => {
    jest.resetModules();
    localStorage.clear();
  });

  it("falls back to localStorage when secure storage has no value", async () => {
    localStorage.setItem("access", "cached-access-token");
    jest.doMock("capacitor-secure-storage-plugin", () => ({
      SecureStoragePlugin: {
        get: jest.fn(async () => {
          throw new Error("not found");
        }),
      },
    }));

    const { getToken } = require("./storage");
    await expect(getToken("access")).resolves.toBe("cached-access-token");
  });

  it("prefers the secure value when it is available", async () => {
    localStorage.setItem("access", "cached-access-token");
    jest.doMock("capacitor-secure-storage-plugin", () => ({
      SecureStoragePlugin: {
        get: jest.fn(async () => ({ value: "secure-access-token" })),
      },
    }));

    const { getToken } = require("./storage");
    await expect(getToken("access")).resolves.toBe("secure-access-token");
  });
});

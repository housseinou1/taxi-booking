jest.mock("@capacitor/push-notifications", () => {
  const listeners = {};
  const calls = [];
  const mock = {
    addListener: jest.fn(async (event, callback) => {
      listeners[event] = callback;
      calls.push(`listener:${event}`);
      return { remove: jest.fn() };
    }),
    requestPermissions: jest.fn(async () => ({ receive: "granted" })),
    register: jest.fn(async () => {
      calls.push("register");
      if (listeners.registration) {
        listeners.registration({ value: "fcm-token-123" });
      }
    }),
    createChannel: jest.fn(async () => {}),
    deleteChannel: jest.fn(async () => {}),
  };
  global.__pushMock = { mock, listeners, calls };
  return { PushNotifications: mock };
}, { virtual: true });

jest.mock("./platform", () => ({
  isNative: () => true,
  getPlatform: () => "android",
  getAppType: () => "driver",
}));

jest.mock("./storage", () => ({
  getToken: jest.fn(async () => null),
}));

jest.mock("./deliveryAlerts", () => ({
  initDeliveryAlertNotifications: jest.fn(async () => {}),
}));

jest.mock("./sound", () => ({
  playDeliveryOfferAlert: jest.fn(async () => {}),
  startDeliveryOfferAlertLoop: jest.fn(async () => {}),
  stopDeliveryOfferAlert: jest.fn(),
}));

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("native push registration", () => {
  let push;
  let fetchMock;

  beforeEach(() => {
    jest.resetModules();
    localStorage.clear();
    localStorage.setItem("access", "valid-access-token");
    fetchMock = jest.fn(async () => ({ ok: true, status: 200 }));
    global.fetch = fetchMock;
    push = require("./push");
    // require() creates the mock instance and stores it on the global.
    global.__pushMock.mock.requestPermissions.mockResolvedValue({ receive: "granted" });
  });

  it("attaches the registration listener before calling register()", async () => {
    await push.initPushNotifications(jest.fn(), "https://api.yalataxi.live");
    await flush();

    const { calls } = global.__pushMock;
    expect(calls).toContain("listener:registration");
    expect(calls).toContain("register");
    expect(calls.indexOf("listener:registration")).toBeLessThan(calls.indexOf("register"));
  });

  it("posts the FCM token using the localStorage access fallback", async () => {
    await push.initPushNotifications(jest.fn(), "https://api.yalataxi.live");
    await flush();

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.yalataxi.live/notifications/fcm/register/",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ Authorization: "Bearer valid-access-token" }),
        body: JSON.stringify({
          token: "fcm-token-123",
          device_type: "android",
          app_type: "driver",
        }),
      })
    );
  });

  it("continues token registration when Android channel setup fails", async () => {
    global.__pushMock.mock.createChannel.mockRejectedValueOnce(new Error("channel"));
    await push.initPushNotifications(jest.fn(), "https://api.yalataxi.live");
    await flush();

    expect(global.__pushMock.mock.register).toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalled();
  });

  it("does not call register() when notification permission is denied", async () => {
    global.__pushMock.mock.requestPermissions.mockResolvedValueOnce({ receive: "denied" });
    await push.initPushNotifications(jest.fn(), "https://api.yalataxi.live");

    expect(global.__pushMock.mock.register).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("allows an explicit retry after permission is granted", async () => {
    global.__pushMock.mock.requestPermissions.mockResolvedValueOnce({ receive: "denied" });
    await push.initPushNotifications(jest.fn(), "https://api.yalataxi.live");
    global.__pushMock.mock.requestPermissions.mockResolvedValueOnce({ receive: "granted" });
    await push.retryPushRegistration();
    await flush();

    expect(global.__pushMock.mock.register).toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalled();
  });
});

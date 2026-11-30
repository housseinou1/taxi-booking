jest.mock("./apiConfig", () => ({
  WS_URL: "wss://test.yalataxi.live/ws/rides/",
  getWsCandidates: () => ["wss://test.yalataxi.live/ws/rides/"],
}));

jest.mock("./auth/session", () => ({
  isJwtUsable: (token) => token === "fresh-access-token",
  refreshAccessToken: jest.fn(async () => "fresh-access-token"),
}));

class MockWebSocket {
  static instances = [];

  constructor(url) {
    this.url = url;
    this.readyState = MockWebSocket.CONNECTING;
    MockWebSocket.instances.push(this);
  }

  send() {}

  close() {
    this.readyState = MockWebSocket.CLOSED;
  }
}
MockWebSocket.CONNECTING = 0;
MockWebSocket.OPEN = 1;
MockWebSocket.CLOSED = 3;

describe("shared ride WebSocket", () => {
  beforeEach(() => {
    jest.resetModules();
    MockWebSocket.instances = [];
    global.WebSocket = MockWebSocket;
    localStorage.clear();
    localStorage.setItem("access", "fresh-access-token");
  });

  it("opens the rides socket with the current access token", () => {
    const { subscribeRideUpdates } = require("./socket");
    const unsubscribe = subscribeRideUpdates(jest.fn());

    expect(MockWebSocket.instances).toHaveLength(1);
    expect(MockWebSocket.instances[0].url).toContain("token=fresh-access-token");

    unsubscribe();
  });

  it("refreshes an expired token before opening", async () => {
    localStorage.setItem("access", "expired-access-token");
    const session = require("./auth/session");
    session.refreshAccessToken.mockImplementation(async () => {
      localStorage.setItem("access", "fresh-access-token");
      return "fresh-access-token";
    });
    const { subscribeRideUpdates } = require("./socket");

    const unsubscribe = subscribeRideUpdates(jest.fn());
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(session.refreshAccessToken).toHaveBeenCalledWith({ clearOnFailure: false });
    expect(MockWebSocket.instances).toHaveLength(1);
    expect(MockWebSocket.instances[0].url).toContain("token=fresh-access-token");

    unsubscribe();
  });

  it("refreshes the token after an unauthorized close", async () => {
    const session = require("./auth/session");
    session.refreshAccessToken.mockImplementation(async () => {
      localStorage.setItem("access", "fresh-access-token");
      return "fresh-access-token";
    });
    const { subscribeRideUpdates } = require("./socket");
    const unsubscribe = subscribeRideUpdates(jest.fn());
    const socket = MockWebSocket.instances[0];

    socket.onopen();
    localStorage.setItem("access", "expired-access-token");
    socket.onclose({ code: 4001 });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(session.refreshAccessToken).toHaveBeenCalledWith({ clearOnFailure: false });

    unsubscribe();
  });
});

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as net from "node:net";

import { ConnectionTimeoutException, DenonClient, ResponseTimeoutException } from "../../dist/denonClient.js";
import { formatTimestamp } from "../../dist/customLogging.js";

// Minimal client for a line based test server: "PING" is answered with "PONG".
class TestClient extends DenonClient {
  constructor(port, responseTimeout = 300, debugLog = undefined) {
    super("SERIAL", "Test", {
      host: "127.0.0.1",
      port,
      connect_timeout: 1000,
      response_timeout: responseTimeout,
      command_prefix: undefined,
      command_separator: "\n",
      response_separator: "\n",
      all_responses_to_generic: false,
    }, [], debugLog);
  }
  async subscribeToChangeEvents() {}
  responseRouter(response) {
    const pending = this.responseCallback;
    if (pending && pending.expectedResponse.test(response)) {
      this.responseCallback = undefined;
      pending.callback(response);
    }
  }
  ping() {
    return this.send("PING", "PING", /^PONG$/);
  }
}

describe("connections that died without being closed", () => {
  let server;
  let port;
  let silent = false;
  const connections = [];

  before(async () => {
    server = net.createServer((socket) => {
      connections.push(socket);
      socket.on("data", (data) => {
        if (!silent && data.toString().includes("PING")) {
          socket.write("PONG\n");
        }
      });
      socket.on("error", () => {});
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = server.address().port;
  });

  after(async () => {
    connections.forEach((socket) => socket.destroy());
    await new Promise((resolve) => server.close(resolve));
  });

  it("opens a new connection after a command got no data back at all", async () => {
    const client = new TestClient(port);
    silent = false;
    assert.equal(await client.ping(), "PONG");
    assert.equal(connections.length, 1);

    silent = true; // the device is gone, the connection is still "open"
    await assert.rejects(client.ping(), ResponseTimeoutException);
    assert.equal(client.isConnected(), false);

    silent = false;
    assert.equal(await client.ping(), "PONG");
    assert.equal(connections.length, 2, "a second connection was opened");
    client.dropConnection(client.socket);
  });

  it("keeps the connection when the device sent something while the command was waiting", async () => {
    const client = new TestClient(port);
    silent = false;
    await client.ping();
    const count = connections.length;
    silent = true;
    const pending = client.ping();
    while (!client.responseCallback) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    connections.at(-1).write("SOMETHING ELSE\n");
    await assert.rejects(pending, ResponseTimeoutException);
    assert.equal(client.isConnected(), true);
    assert.equal(connections.length, count);
    client.dropConnection(client.socket);
  });

  it("a socket error fails the waiting command at once instead of after the timeout", async () => {
    const client = new TestClient(port, 5000);
    silent = false;
    await client.ping();
    silent = true;
    const started = Date.now();
    const pending = client.ping();
    while (!client.responseCallback) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    client.socket.emit("error", new Error("ECONNRESET"));
    await assert.rejects(pending, /ECONNRESET/);
    assert.ok(Date.now() - started < 1000, "failed right away");
    assert.equal(client.isConnected(), false);
  });

  it("switches on TCP keepalive", async () => {
    const client = new TestClient(port);
    silent = false;
    let keepAlive;
    const original = net.Socket.prototype.setKeepAlive;
    net.Socket.prototype.setKeepAlive = function (enable, delay) {
      keepAlive = [enable, delay];
      return original.call(this, enable, delay);
    };
    try {
      await client.ping();
    } finally {
      net.Socket.prototype.setKeepAlive = original;
    }
    assert.deepEqual(keepAlive, [true, DenonClient.KEEPALIVE_DELAY]);
    client.dropConnection(client.socket);
  });
});

describe("device not reachable", () => {
  it("queued commands fail at once after a failed attempt; a new attempt follows after a short pause", async () => {
    // a port nothing listens on
    const probe = net.createServer();
    await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
    const freePort = probe.address().port;
    await new Promise((resolve) => probe.close(resolve));

    const previous = DenonClient.RECONNECT_PAUSE;
    DenonClient.RECONNECT_PAUSE = 200;
    const attempts = [];
    const client = new TestClient(freePort, 300, (message) => {
      if (message.startsWith("Establishing")) attempts.push(message);
    });
    try {
      const results = await Promise.allSettled([client.ping(), client.ping(), client.ping()]);
      assert.ok(results.every((result) => result.status === "rejected" && result.reason instanceof ConnectionTimeoutException));
      assert.equal(attempts.length, 1, "only one connection attempt for three queued commands");

      await new Promise((resolve) => setTimeout(resolve, 250));
      await assert.rejects(client.ping(), ConnectionTimeoutException);
      assert.equal(attempts.length, 2, "tried again after the pause");
    } finally {
      DenonClient.RECONNECT_PAUSE = previous;
    }
  });
});

describe("log timestamp", () => {
  it("looks like the Homebridge log", () => {
    assert.equal(formatTimestamp(new Date(2026, 11, 22, 6, 5, 3)), "12/22/2026, 6:05:03 AM");
    assert.equal(formatTimestamp(new Date(2026, 0, 1, 0, 0, 0)), "1/1/2026, 12:00:00 AM");
    assert.equal(formatTimestamp(new Date(2026, 0, 1, 12, 30, 9)), "1/1/2026, 12:30:09 PM");
    assert.equal(formatTimestamp(new Date(2026, 6, 4, 23, 59, 59)), "7/4/2026, 11:59:59 PM");
  });
});

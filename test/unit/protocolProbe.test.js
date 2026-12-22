import { test } from "node:test";
import assert from "node:assert/strict";
import * as net from "node:net";
import { CLIENT_MAP, ControlMode, checkProtocolSupport, checkProtocolSupportAtPort, describeProbeResult } from "../../dist/denonProtocol.js";
import { DenonClientAvrControl } from "../../dist/denonClientAvrControl.js";
import { DenonClientHeosCli } from "../../dist/denonClientHeosCli.js";
import { DenonClientHybrid } from "../../dist/denonClientHybrid.js";

test("probe messages name the protocol and port", () => {
  assert.equal(describeProbeResult("192.0.2.10", 1255, true), "192.0.2.10: HEOS CLI (port 1255) available");
  assert.equal(
    describeProbeResult("192.0.2.10", 23, false, "connection refused"),
    "192.0.2.10: AVR Control (port 23) not available (connection refused)",
  );
});

async function freePort() {
  const probe = net.createServer();
  await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

test("a port that accepts the connection is available", async () => {
  const server = net.createServer((socket) => socket.destroy());
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const lines = [];
  try {
    assert.equal(await checkProtocolSupportAtPort("127.0.0.1", server.address().port, (line) => lines.push(line)), true);
    assert.match(lines[0], /available$/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("a refused connection is not available, with the reason in the debug log", async () => {
  const port = await freePort();
  const lines = [];
  assert.equal(await checkProtocolSupportAtPort("127.0.0.1", port, (line) => lines.push(line)), false);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /not available \(connection refused\)$/);
});

test("no answer at all: not available after the timeout at the latest", async () => {
  // 192.0.2.0/24 is a documentation network: the attempt either fails at once or gets no answer
  const lines = [];
  const started = Date.now();
  assert.equal(await checkProtocolSupportAtPort("192.0.2.1", 1255, (line) => lines.push(line), 100), false);
  assert.ok(Date.now() - started < 2000);
  assert.equal(lines.length, 1, "logged once, even if an error follows the timeout");
});

test("checks both protocols; nothing listening means no protocol", async () => {
  // nothing listens on 127.0.0.1 ports 23 and 1255 in the test environment
  assert.deepEqual(await checkProtocolSupport("127.0.0.1"), []);
});

test("each protocol has its client", () => {
  assert.equal(CLIENT_MAP[ControlMode.AVRCONTROL], DenonClientAvrControl);
  assert.equal(CLIENT_MAP[ControlMode.HEOSCLI], DenonClientHeosCli);
  assert.equal(CLIENT_MAP[ControlMode.HYBRID], DenonClientHybrid);
});

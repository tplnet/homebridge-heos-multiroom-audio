import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as net from "node:net";

import { DenonAudioPlatform } from "../../dist/platform.js";
import { DenonClient } from "../../dist/denonClient.js";

const OLD = "192.0.2.10";
const NEW = "192.0.2.20";
const SERIAL = "BLT012345678";

function createPlatform({ serialAtOld, config = {} } = {}) {
  const info = [];
  const log = { debug() {}, info: (m) => info.push(m), success() {}, warn() {}, error() {}, log() {}, prefix: "test" };
  const api = {
    on() {},
    hap: { Service: {}, Characteristic: {}, uuid: { generate: (s) => `uuid-${s}` } },
    platformAccessory: class {
      context = {};
      constructor(displayName) {
        this.displayName = displayName;
      }
    },
    publishExternalAccessories() {},
  };
  const devices = [{ name: "Office", serialNumber: SERIAL, ip: OLD, controlProtocol: "HEOSCLI" }];
  const platform = new DenonAudioPlatform(log, { name: "HEOS", deviceDiscovery: true, devices, ...config }, api);
  const used = [];
  platform.serialNumberAt = async () => serialAtOld;
  platform.withCheckedProtocol = async (deviceConfig) => deviceConfig;
  platform.createAccessoryHandler = (_accessory, deviceConfig) => {
    used.push(deviceConfig.ip);
    return { setupInputs: async () => {}, setAddress: (ip) => used.push(ip) };
  };
  platform.runDeviceDiscovery = async () => {};
  platform.ssdpSeenSerialNumbers.add(SERIAL); // the protocol check of a new device is not tested here
  return { platform, info, used, addressLog: () => info.filter((line) => String(line).includes("IP address of")) };
}

const at = (ip) => ({ serialNumber: SERIAL, ip, location: `http://${ip}:60006/x.xml`, friendlyName: "Office" });
const settled = () => new Promise((resolve) => setImmediate(resolve));

describe("changed IP address of a device", () => {
  it("uses the new address if the device doesn't answer at the old one", async () => {
    const { platform, used, addressLog } = createPlatform();
    platform.discoverDevices();
    await settled();
    await platform.checkDiscoveredDevice(at(NEW));
    assert.deepEqual(used, [OLD, NEW]);
    assert.equal(platform.deviceOverview.get(SERIAL).ip, NEW);
    assert.equal(addressLog().length, 1);
    assert.match(addressLog()[0], /'Office' has changed from 192\.0\.2\.10 to 192\.0\.2\.20/);
    // and back again
    await platform.checkDiscoveredDevice(at(OLD));
    assert.deepEqual(used, [OLD, NEW, OLD]);
  });

  it("uses the new address if another device has taken over the old one", async () => {
    const { platform, used } = createPlatform({ serialAtOld: "BLT000000002" });
    platform.discoverDevices();
    await settled();
    await platform.checkDiscoveredDevice(at(NEW));
    assert.deepEqual(used, [OLD, NEW]);
  });

  it("keeps the address while the device still answers there (two addresses, e.g. cable and Wi-Fi)", async () => {
    const { platform, used, addressLog } = createPlatform({ serialAtOld: SERIAL.toLowerCase() });
    platform.discoverDevices();
    await settled();
    await platform.checkDiscoveredDevice(at(NEW));
    assert.deepEqual(used, [OLD]);
    assert.equal(addressLog().length, 0);
  });

  it("does nothing if the address is the same or the device isn't set up", async () => {
    const { platform, used } = createPlatform();
    platform.discoverDevices();
    await settled();
    await platform.checkDiscoveredDevice(at(OLD));
    platform.ssdpSeenSerialNumbers.add("BLT000000009");
    await platform.checkDiscoveredDevice({ ...at(NEW), serialNumber: "BLT000000009" });
    assert.deepEqual(used, [OLD]);
  });

  it("a change found while the device is still being set up is used from the start", async () => {
    const { platform, used } = createPlatform();
    let checked;
    platform.withCheckedProtocol = (deviceConfig) => new Promise((resolve) => (checked = () => resolve(deviceConfig)));
    platform.discoverDevices();
    await platform.checkDiscoveredDevice(at(NEW));
    checked();
    await settled();
    assert.deepEqual(used, [NEW]);
  });
});

describe("client with a new address", () => {
  // both names lead to the same test server, so the test also runs where only 127.0.0.1 exists
  const OLD_HOST = "127.0.0.1";
  const NEW_HOST = "localhost";
  let server;
  let connections = 0;

  class TestClient extends DenonClient {
    async subscribeToChangeEvents() {}
    responseRouter(response) {
      this.responseCallback?.callback(response);
    }
    ping() {
      return this.send("PING", "PING", /.*/);
    }
  }
  const createClient = () =>
    new TestClient("S", "Test", {
      host: OLD_HOST,
      port: server.address().port,
      connect_timeout: 1000,
      response_timeout: 1000,
      command_separator: "\n",
      response_separator: "\n",
      all_responses_to_generic: false,
    });
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  before(async () => {
    server = net.createServer((socket) => {
      connections++;
      socket.on("data", () => socket.write("PONG\n"));
      socket.on("error", () => {});
    });
    await new Promise((resolve) => server.listen(0, resolve));
  });
  after(() => server.close());

  it("closes the old connection and connects to the new address by itself", async () => {
    const client = createClient();
    await client.ping();
    const oldSocket = client.socket;
    client.setHost(NEW_HOST);
    assert.equal(oldSocket.destroyed, true);
    await wait(100);
    assert.equal(client.isConnected(), true);
    assert.equal(client.params.host, NEW_HOST);
    assert.equal(await client.ping(), "PONG");
    assert.equal(connections, 2);
    client.setHost(NEW_HOST); // unchanged: the connection stays
    assert.equal(client.isConnected(), true);
    client.dropConnection(client.socket);
  });

  it("a command waiting for the old address continues with the new one", async () => {
    const client = createClient();
    const connect = client.connectUnchecked.bind(client);
    const hosts = [];
    client.connectUnchecked = async () => {
      hosts.push(client.params.host);
      if (hosts.length === 1) {
        await wait(50);
        throw new Error("old address not reachable");
      }
      return connect();
    };
    const answer = client.ping();
    await wait(10); // the attempt with the old address is running
    client.setHost(NEW_HOST);
    assert.equal(await answer, "PONG");
    assert.deepEqual(hosts, [OLD_HOST, NEW_HOST]);
    client.dropConnection(client.socket);
  });
});

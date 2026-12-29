import { describe, it } from "node:test";
import assert from "node:assert/strict";
const hap = await import("@homebridge/hap-nodejs").catch(() => import("hap-nodejs"));

import { quickSelectSwitchesOf } from "../../dist/config.js";
import { DenonClientHeosCli } from "../../dist/denonClientHeosCli.js";
import { DenonClientHybrid } from "../../dist/denonClientHybrid.js";
import { Playing } from "../../dist/denonClient.js";
import { DenonAudioAccessory } from "../../dist/platformAccessory.js";

const C = hap.Characteristic;
const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));
DenonAudioAccessory.QUICK_SELECT_SETTLE_TIME = 1;

/** Accessory with two switches and a fake device. */
function createAccessory(config = {}, client = {}) {
  const logs = { warn: [], info: [], error: [] };
  const log = { debug() {}, success() {}, log() {}, info: (m) => logs.info.push(m), warn: (m) => logs.warn.push(m), error: (m) => logs.error.push(m) };
  const accessory = new hap.Accessory("Kitchen", hap.uuid.generate(`switches-${Math.random()}`));
  const handler = new DenonAudioAccessory(
    { api: { hap }, Service: hap.Service, Characteristic: C },
    accessory,
    {
      name: "Kitchen",
      serialNumber: "BLT012345678",
      ip: "127.0.0.1",
      controlProtocol: "HEOSCLI",
      quickSelectSwitches: [
        { slot: 1, name: "HEOS Kitchen Radio" },
        { slot: 3, name: "" },
      ],
      ...config,
    },
    log,
  );
  const calls = [];
  const device = { power: false, source: "station:Radio One", start: async () => true };
  handler.denonClient = {
    startQuickSelect: async (slot) => (calls.push(["start", slot]), device.start(slot)),
    getSourceKey: async () => device.source,
    getPower: async () => device.power,
    setPower: async (power) => (calls.push(["power", power]), power),
    getQuickSelects: async () => ["Radio One", "Radio Two"],
    ...client,
  };
  const switches = accessory.services.filter((service) => service.UUID === hap.Service.Switch.UUID);
  const on = (index) => switches[index].getCharacteristic(C.On).value;
  const active = () => handler.tvService.getCharacteristic(C.Active).value;
  const set = async (index, value) => {
    await switches[index].getCharacteristic(C.On).handleSetRequest(value);
    await tick();
  };
  return { handler, accessory, switches, calls, device, logs, on, active, set };
}

describe("Quick Select switches: configuration", () => {
  it("belong to the serial number, incomplete and doubled entries are left out", () => {
    const entries = [
      { serialNumber: " blt012345678 ", slot: 3, name: " Radio " },
      { serialNumber: "BLT012345678", slot: 1, name: "News" },
      { serialNumber: "BLT012345678", slot: 1, name: "Twice" },
      { serialNumber: "BLT012345678", slot: 7, name: "No such slot" },
      { serialNumber: "BLT012345678", slot: "2", name: "Text" },
      { serialNumber: "BLT000000000", slot: 2, name: "Other device" },
      { slot: 2, name: "No serial number" },
      null,
    ];
    assert.deepEqual(quickSelectSwitchesOf(entries, "BLT012345678"), [
      { slot: 1, name: "News" },
      { slot: 3, name: "Radio" },
    ]);
    assert.deepEqual(quickSelectSwitchesOf(undefined, "BLT012345678"), []);
  });
});

describe("Quick Select switches: Apple Home", () => {
  it("are services of the device with their own name", () => {
    const { switches } = createAccessory();
    assert.deepEqual(switches.map((service) => service.getCharacteristic(C.ConfiguredName).value), ["HEOS Kitchen Radio", "Kitchen 3"]);
    assert.deepEqual(switches.map((service) => service.subtype), ["quickselect-1", "quickselect-3"]);
  });

  it("there are none without configuration, and none for AVR Control", () => {
    assert.equal(createAccessory({ quickSelectSwitches: undefined }).switches.length, 0);
    const { switches, logs } = createAccessory({ controlProtocol: "AVRCONTROL" });
    assert.equal(switches.length, 0);
    assert.match(logs.warn.join(), /need the protocol HEOS CLI or Hybrid/);
  });

  it("on plays the slot, the device is shown as on, the other switch stays off", async () => {
    const { calls, on, active, set } = createAccessory();
    await set(0, true);
    assert.deepEqual(calls, [["start", 1]]);
    assert.deepEqual([on(0), on(1), active()], [true, false, 1]);
  });

  it("is already on while the device is loading; another slot takes over", async () => {
    const { calls, device, on, set } = createAccessory();
    let finish;
    device.start = (slot) => (slot === 1 ? new Promise((resolve) => (finish = resolve)) : Promise.resolve(true));
    await set(0, true);
    assert.equal(on(0), true);
    await set(1, true);
    finish(false); // cancelled by the second one
    await tick();
    assert.deepEqual(calls, [["start", 1], ["start", 3]]);
    assert.deepEqual([on(0), on(1)], [false, true]);
  });

  it("off switches the device off", async () => {
    const { calls, on, active, set } = createAccessory();
    await set(0, true);
    await set(0, false);
    assert.deepEqual(calls, [["start", 1], ["power", false]]);
    assert.deepEqual([on(0), active()], [false, 0]);
  });

  it("switching a switch off that is already off doesn't stop the music (e.g. in a scene)", async () => {
    const { calls, on, set } = createAccessory();
    await set(0, true);
    await set(1, false);
    await set(0, true);
    assert.deepEqual(calls, [["start", 1]]);
    assert.equal(on(0), true);
  });

  it("goes off when something else is played, and on again when the slot's source is back", async () => {
    const { handler, device, on, set } = createAccessory();
    await set(0, true);
    await tick();
    device.source = "station:Radio Two";
    handler.callbackInput("tunein");
    await tick();
    assert.equal(on(0), false);
    device.source = "station:Radio One";
    handler.callbackInput("tunein");
    await tick();
    assert.equal(on(0), true);
  });

  it("follows stop, play and switching off", async () => {
    const { handler, on, set } = createAccessory();
    await set(0, true);
    handler.callbackActive(false);
    assert.equal(on(0), false);
    handler.callbackActive(true);
    assert.equal(on(0), true);
    await handler.setActive(C.Active.INACTIVE);
    assert.equal(on(0), false);
  });

  it("goes off again if the slot doesn't start, and the device shows its real state", async () => {
    const { handler, device, on, active, set } = createAccessory();
    device.start = async () => false;
    await set(0, true);
    assert.deepEqual([on(0), active()], [false, 0]);
    assert.equal(await handler.getActive(), false);
  });

  it("goes off if the command fails", async () => {
    const { device, logs, on, set } = createAccessory();
    device.start = async () => {
      throw new Error("boom");
    };
    await set(0, true);
    assert.equal(on(0), false);
    assert.equal(logs.error.length, 1);
  });

  it('shows "No Response" while the device is not reachable', async () => {
    const { handler, switches } = createAccessory();
    handler.unreachable = true;
    await assert.rejects(switches[0].getCharacteristic(C.On).handleGetRequest(), (status) => status === hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
  });

  it("warns about a slot the device doesn't have", async () => {
    const { handler, logs } = createAccessory();
    await handler.checkPowerOnSource();
    assert.match(logs.warn.join(), /Quick Select 3 has a switch in Apple Home, but the device only has 2 slot/);
  });
});

describe("Quick Select switches: HEOS", () => {
  const RADIO = { type: "station", station: "Radio One", song: "Song", mid: "https://stream.example/live", sid: 3 };

  it("tells radio stations apart, music services only by the service", () => {
    const key = DenonClientHeosCli.sourceKey;
    assert.equal(key(RADIO), key({ ...RADIO, song: "Next song", mid: "https://stream.example/other-server" }));
    assert.notEqual(key(RADIO), key({ ...RADIO, station: "Radio Two" }));
    const tuneIn = { ...RADIO, album_id: "s12345" };
    assert.equal(key(tuneIn), key({ ...tuneIn, station: "" }), "the name is empty for a moment");
    assert.notEqual(key(tuneIn), key({ ...tuneIn, album_id: "s999" }));
    assert.equal(key({ ...RADIO, album_id: "1" }), key({ ...RADIO, album_id: "" }), "own address: no TuneIn id");
    assert.equal(key({ type: "station", station: "Song A", mid: "spotify:track:1", sid: 4 }), key({ type: "station", station: "Song B", mid: "spotify:track:2", sid: 4 }));
    assert.equal(key({ mid: "inputs/aux_in_1", sid: 1027 }), "inputs/aux_in_1");
    assert.equal(key({ song: "", station: "", sid: 4, mid: "1" }), undefined);
  });

  /** HEOS CLI client whose commands are answered by `answer`. */
  function heosClient(states) {
    const powers = [];
    const client = new DenonClientHeosCli("BLT012345678", "Kitchen", "127.0.0.1", 200, 200, () => {}, (power) => powers.push(power));
    client.playVerifyIntervalMs = 1;
    const sent = [];
    client.sendCommand = async (command, _mode, { value } = {}) => {
      const P = DenonClientHeosCli.PROTOCOL;
      if (command === P.PLAY_QUICKSELECT) sent.push(`slot ${value}`);
      if (command === P.PLAY_STATE && value) sent.push(value);
      if (command === P.PLAY_STATE) return value ?? (states.length > 1 ? states.shift() : states[0]);
      return "";
    };
    return { client, sent, powers };
  }

  it("stops the current music first, then plays the slot", async () => {
    const { client, sent, powers } = heosClient(["play", "unknown", "play"]);
    assert.equal(await client.startQuickSelect(2), true);
    assert.deepEqual(sent, ["stop", "slot 2"]);
    assert.deepEqual(powers, [true]);
  });

  it("tries a second time and reports a slot that doesn't start", async () => {
    const { client, sent, powers } = heosClient(["stop"]);
    assert.equal(await client.startQuickSelect(1), false);
    assert.deepEqual(sent, ["slot 1", "slot 1"]);
    assert.deepEqual(powers, [false]);
  });

  it("switching off while loading cancels it", async () => {
    const { client, sent } = heosClient(["unknown"]);
    client.playVerifyIntervalMs = 5;
    const starting = client.startQuickSelect(1);
    await tick(12);
    await client.setPlaying(Playing.STOP);
    assert.equal(await starting, false);
    assert.deepEqual(sent, ["slot 1", "stop"]);
  });
});

describe("Quick Select switches: Hybrid", () => {
  function createHybrid({ power = false, input = "NET", start } = {}) {
    const hybrid = new DenonClientHybrid("BLT012345678", "Receiver", "127.0.0.1", 200, 200, () => {}, () => {});
    hybrid.resumeDelayMs = 1;
    const calls = [];
    hybrid.clientAvrControl = { getPower: async () => power, setPower: async (on) => (calls.push(["power", on]), on), getInput: async () => input };
    hybrid.clientHeosCli = {
      cancelResume() {},
      startQuickSelect: async (slot) => (calls.push(["slot", slot]), start ? start(hybrid) : true),
      getSourceKey: async () => "station:Radio One",
      getInput: async () => "tunein",
      setPlaying: async (playing) => playing,
    };
    return { hybrid, calls };
  }

  it("switches a device in standby on first", async () => {
    const { hybrid, calls } = createHybrid();
    assert.equal(await hybrid.startQuickSelect(1), true);
    assert.deepEqual(calls, [["power", true], ["slot", 1]]);
    const awake = createHybrid({ power: true });
    await awake.hybrid.startQuickSelect(2);
    assert.deepEqual(awake.calls, [["slot", 2]]);
  });

  it("a slot that holds an input of the receiver counts as started", async () => {
    const { hybrid } = createHybrid({
      power: true,
      start: (client) => {
        client.onAvrInputChanged("AUX1");
        return false; // HEOS doesn't play anything
      },
    });
    assert.equal(await hybrid.startQuickSelect(4), true);
  });

  it("switching off in between wins", async () => {
    const { hybrid } = createHybrid({ power: true, start: async (client) => (await client.setPower(false), true) });
    assert.equal(await hybrid.startQuickSelect(1), false);
    assert.ok(hybrid.wakeUpGuard, "protected against waking up by the music that was still loading");
  });

  it("the source is the input of the receiver, or what HEOS plays", async () => {
    assert.equal(await createHybrid({ input: "AUX1" }).hybrid.getSourceKey(), "input:AUX1");
    assert.equal(await createHybrid({ input: "NET" }).hybrid.getSourceKey(), "station:Radio One");
  });
});

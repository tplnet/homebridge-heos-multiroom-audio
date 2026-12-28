import { describe, it } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";

import { readQuickSelectSlots } from "../../dist/quickSelects.js";
import { sanitizeAccessoryName } from "../../dist/discovery.js";
import { buildRows } from "../../homebridge-ui/public/overview.js";
import { invalidSwitches, quickSelectDevices, slotsToShow, suggestedName, switchError, switchOf, switchesOf, withSwitch } from "../../homebridge-ui/public/quickselects.js";

const SERIAL = "BLT012345678";

describe("Quick Selects tab: switches", () => {
  it("adds, renames and removes the switch of a slot, other entries stay", () => {
    const other = { serialNumber: "BLT000000000", slot: 1, name: "Other" };
    let config = { platform: "HeosMultiroomAudio", quickSelectSwitches: [other] };
    config = withSwitch(config, SERIAL, 2, "Radio");
    assert.deepEqual(switchOf(config, " blt012345678 ", 2), { serialNumber: SERIAL, slot: 2, name: "Radio" });
    config = withSwitch(config, SERIAL, 2, "News");
    assert.deepEqual(switchesOf(config, SERIAL), [{ serialNumber: SERIAL, slot: 2, name: "News" }]);
    config = withSwitch(config, SERIAL, 2, undefined);
    assert.deepEqual(config.quickSelectSwitches, [other]);
    assert.deepEqual(withSwitch({}, SERIAL, 1, "Radio").quickSelectSwitches, [{ serialNumber: SERIAL, slot: 1, name: "Radio" }]);
  });

  it("checks the names", () => {
    const entry = (slot, name) => ({ serialNumber: SERIAL, slot, name });
    const config = { quickSelectSwitches: [entry(1, "Radio"), entry(2, " radio "), entry(3, ""), entry(4, "Radio ♥"), entry(5, "HEOS Küche: Radio 1")] };
    assert.deepEqual(config.quickSelectSwitches.map((item) => switchError(config, item)), ["errorSwitchTwice", "errorSwitchTwice", "errorName", "errorSwitchName", undefined]);
    assert.equal(invalidSwitches(config).length, 4);
    assert.deepEqual(invalidSwitches({}), []);
  });

  it("suggests a short name that starts with what tells the switches apart", () => {
    const slots = [{ slot: 1, name: "Radio One" }, { slot: 2, name: "Spotify" }, { slot: 3, name: "Spotify" }, { slot: 4, name: "" }, { slot: 5, name: "★ News (1)" }];
    const names = (device, config = {}) => slots.map(({ slot }) => suggestedName(config, device, slot, slots));
    assert.deepEqual(names("Kitchen Speaker"), ["Radio One Kitchen", "Spotify 2 Kitchen", "Spotify 3 Kitchen", "Quick Select 4 Kitchen", "News (1 Kitchen"]);
    assert.equal(names("Küche Lautsprecher")[0], "Radio One Küche");
    assert.equal(names("Terrasse Musik")[0], "Radio One Terrasse");
    assert.equal(names("Musikzimmer")[0], "Radio One Musikzimmer");
    assert.equal(names("HEOS Speaker")[0], "Radio One HEOS Speaker", "nothing would be left");
    // the same station on another device with the same name
    assert.equal(names("Kitchen", withSwitch({}, "OTHER", 1, "radio one kitchen"))[0], "Radio One 1 Kitchen");
    for (const name of names("♥ Kitchen")) assert.equal(sanitizeAccessoryName(name, "x"), name);
  });

  it("shows the slots of the device and switches for slots it doesn't have", () => {
    const config = withSwitch(withSwitch({}, SERIAL, 5, "Old"), SERIAL, 1, "Radio");
    assert.deepEqual(slotsToShow(config, SERIAL, [{ slot: 1, name: "Radio One" }, { slot: 2, name: "News" }]), [
      { slot: 1, name: "Radio One", exists: true },
      { slot: 2, name: "News", exists: true },
      { slot: 5, name: "", exists: false },
    ]);
    // not read (yet): the switches are there, but nothing is claimed about the slots
    assert.deepEqual(slotsToShow(config, SERIAL, undefined).map((entry) => [entry.slot, entry.exists]), [[1, true], [5, true]]);
  });

  it("lists the devices the plugin sets up, and devices that only have switches left", () => {
    const device = (serialNumber, name, controlProtocol = "HEOSCLI") => ({ serialNumber, name, ip: "192.0.2.10", controlProtocol, modelName: "Denon Home 150" });
    const config = {
      deviceDiscovery: true,
      autoAddDiscoveredDevices: true,
      excludedSerialNumbers: ["S3"],
      devices: [device("S1", "Manual"), device("S4", "Old receiver", "AVRCONTROL")],
      quickSelectSwitches: [{ serialNumber: "S3", slot: 1, name: "A" }, { serialNumber: "S9", slot: 1, name: "B" }],
    };
    const rows = (finished) => buildRows(config, [device("S1", "x"), device("S2", "Auto"), device("S3", "Excluded")], finished);
    assert.deepEqual(quickSelectDevices(config, rows(true), true).map((row) => [row.name, row.status]), [["Auto", "auto"], ["Manual", "manual"], ["Excluded", "unused"], ["S9", "unused"]]);
    assert.deepEqual(quickSelectDevices(config, rows(false), false).map((row) => row.name), ["Auto", "Manual"]);
  });
});

describe("Quick Selects tab: reading the slots", () => {
  /** HEOS device that answers each command with the given lines. */
  async function withDevice(answers, run) {
    const commands = [];
    const server = net.createServer((socket) => {
      socket.on("error", () => {});
      socket.on("data", (data) => {
        const command = data.toString().trim().replace("heos://", "");
        commands.push(command);
        for (const part of answers(command.split("?")[0]) ?? []) socket.write(part);
      });
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      return { result: await run(server.address().port), commands };
    } finally {
      server.close();
    }
  }
  const answer = (command, payload, message = "") => Buffer.from(`${JSON.stringify({ heos: { command, result: "success", message }, payload })}\r\n`);
  const players = answer("player/get_players", [{ serial: "X", pid: 1 }, { serial: SERIAL, pid: -5 }]);

  it("asks the player with the serial number and reads names with umlauts, however they arrive", async () => {
    const slots = answer("player/get_quickselects", [{ id: 1, name: "Küche" }, { id: 2 }]);
    const cut = slots.indexOf(0xc3) + 1;
    const { result, commands } = await withDevice(
      (command) => (command === "player/get_players" ? [players] : [answer(command, undefined, "command under process"), slots.subarray(0, cut), slots.subarray(cut)]),
      (port) => readQuickSelectSlots("127.0.0.1", "blt012345678", { port }),
    );
    assert.deepEqual(result, [{ slot: 1, name: "Küche" }, { slot: 2, name: "" }]);
    assert.deepEqual(commands, ["player/get_players", "player/get_quickselects?pid=-5"]);
  });

  it("fails with an error for an unknown serial number, no answer or no connection", async () => {
    await assert.rejects(withDevice(() => [players], (port) => readQuickSelectSlots("127.0.0.1", "OTHER", { port })), /serial number/);
    await assert.rejects(withDevice(() => [], (port) => readQuickSelectSlots("127.0.0.1", SERIAL, { port, timeoutMs: 50 })), /in time/);
    await assert.rejects(readQuickSelectSlots("127.0.0.1", SERIAL, { port: 1, timeoutMs: 500 }));
  });
});

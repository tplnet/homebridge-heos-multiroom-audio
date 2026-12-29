/** Property tests: rules that have to hold for any input, checked with many random and deliberately odd values. */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import * as fc from "fast-check";

import { DenonClientAvrControl } from "../../dist/denonClientAvrControl.js";
import { DenonClientHeosCli } from "../../dist/denonClientHeosCli.js";
import { ControlMode } from "../../dist/controlMode.js";
import { buildDiscoveredDeviceConfig, sanitizeAccessoryName } from "../../dist/discovery.js";
import { HEOS_SEARCH_TARGET, HeosDiscovery, parseDeviceDescription, parseSsdpMessage } from "../../dist/heosDiscovery.js";
import { favoriteSwitchesOf, quickSelectSwitchesOf } from "../../dist/config.js";
import { favoriteNumber, favoriteStationsOf } from "../../dist/favorites.js";
import { fromDeviceVolume, toDeviceVolume } from "../../dist/volumeLimit.js";
import { addManualEntry, buildRows, isExcluded, setExcluded } from "../../homebridge-ui/public/overview.js";
import { LIMITS, deviceErrors, devicesToSave, editableDevices, limited, powerOnMode, withPowerOnMode } from "../../homebridge-ui/public/settings.js";

// fc.assert has to be awaited, otherwise a failed rule could be reported as passed
const check = (...rule) => fc.assert(fc.property(...rule), { numRuns: 1000 });
const checkAsync = (...rule) => fc.assert(fc.asyncProperty(...rule), { numRuns: 1000 });

const anyText = fc.oneof(fc.string({ unit: "binary" }), fc.string({ unit: "grapheme" }), fc.string());
/** Any JSON value, but no field that replaces a method every object has (no device or configuration has one). */
const anyJson = fc.jsonValue().filter((value) => !/"(toString|valueOf|__proto__)"/.test(JSON.stringify(value)));
/** The rule of HAP-NodeJS (checkName) for the names of accessories. */
const VALID_NAME = /^[\p{L}\p{N}](?:[\p{L}\p{N}\p{Zs}\u2019'&!._:;()/,-]*[\p{L}\p{N}])?$/u;

describe("random values: accessory names", () => {
  it("are always valid for Apple Home and stay the same when cleaned again", async () => {
    await check(anyText, (name) => {
      const cleaned = sanitizeAccessoryName(name, "Denon");
      assert.match(cleaned, VALID_NAME);
      assert.equal(sanitizeAccessoryName(cleaned, "Denon"), cleaned);
    });
  });

  it("are valid for every discovered device", async () => {
    await check(fc.option(anyText, { nil: undefined }), anyText, (friendlyName, serialNumber) => {
      const config = buildDiscoveredDeviceConfig({ serialNumber, ip: "192.0.2.10", friendlyName, supportedModes: [ControlMode.HEOSCLI] });
      assert.match(config.name, VALID_NAME);
    });
  });
});

describe("random values: switches", () => {
  // few different values, so that ids and names often match
  const word = fc.constantFrom("", " ", "s1", "s2", "Radio", "radio ", "http://stream.example/1");
  const station = fc.record({ mid: word, name: word });

  it("a favorite that is started always has the id or the name of the switch", async () => {
    await check(fc.array(fc.oneof(station, anyJson)), station, (payload, wanted) => {
      const favorites = favoriteStationsOf(payload);
      const number = favoriteNumber(favorites, wanted);
      if (number > 0) {
        const found = favorites[number - 1];
        assert.ok((found.mid && found.mid === wanted.mid) || (found.name && found.name.toLowerCase() === wanted.name.trim().toLowerCase()));
      } else {
        assert.ok(!favorites.some(({ mid }) => mid && mid === wanted.mid));
      }
    });
  });

  it("any configuration of the switches can be read", async () => {
    await check(fc.oneof(anyJson, fc.array(anyJson)), anyText, (entries, serial) => {
      favoriteSwitchesOf(entries, serial);
      quickSelectSwitchesOf(entries, serial);
    });
  });
});

describe("random values: volume limit", () => {
  const percent = fc.integer({ min: 0, max: 100 });

  it("never exceeds the limit", async () => {
    await check(percent, percent, (volume, limit) => {
      const device = toDeviceVolume(volume, limit);
      assert.ok(device >= 0 && device <= limit);
    });
  });

  it("always shows 0 to 100, and the value that was set after setting it", async () => {
    await check(percent, fc.option(percent, { nil: undefined }), percent, (deviceVolume, limit, volume) => {
      const shown = fromDeviceVolume(deviceVolume, limit, volume);
      assert.ok(shown >= 0 && shown <= 100);
      assert.equal(fromDeviceVolume(toDeviceVolume(volume, limit), limit, volume), volume);
    });
  });
});

describe("random values: messages from the network", () => {
  const xml = fc.oneof(
    anyText,
    fc.array(fc.oneof(fc.constantFrom("<device>", "</device>", "<serialNumber>", "</serialNumber>", "<friendlyName>", "<root>", "</root>", "<?xml version=\"1.0\"?>", "<!DOCTYPE a [", "]>", "&amp;", "&x;", "<![CDATA["), anyText)).map((parts) => parts.join("")),
  );

  it("SSDP messages are parsed without an error", async () => {
    await check(anyText, (text) => {
      const { startLine, headers } = parseSsdpMessage(text);
      assert.equal(typeof startLine, "string");
      Object.values(headers).forEach((value) => assert.equal(typeof value, "string"));
    });
  });

  it("SSDP headers are found whatever stands around them", async () => {
    await check(fc.array(anyText), anyText, (lines, value) => {
      const text = ["HTTP/1.1 200 OK", ...lines.map((line) => `X${line.replace(/[\r\n]/g, "")}`), `LOCATION: ${value.replace(/[\r\n]/g, "")}`].join("\r\n");
      assert.equal(parseSsdpMessage(text).headers.location, value.replace(/[\r\n]/g, "").trim());
    });
  });

  it("no response crashes the discovery", async () => {
    const discovery = new HeosDiscovery();
    discovery.on("error", (error) => assert.fail(error));
    let description = "";
    discovery.fetchText = async () => description; // no real request
    const response = fc.oneof(anyText, anyText.map((location) => `HTTP/1.1 200 OK\r\nST: ${HEOS_SEARCH_TARGET}\r\nLOCATION: ${location}`), fc.webPath().map((path) => `HTTP/1.1 200 OK\r\nST: ${HEOS_SEARCH_TARGET}\r\nLOCATION: http://192.0.2.10${path}`));
    await checkAsync(response, xml, async (text, body) => {
      description = body;
      discovery.handleMessage(text, "192.0.2.10");
      await new Promise((resolve) => setImmediate(resolve)); // an unhandled rejection would fail the test
      assert.equal(discovery.pendingLocations.size, 0);
    });
  });

  it("device descriptions give texts or a normal error", async () => {
    await check(xml, (text) => {
      let result;
      try {
        result = parseDeviceDescription(text);
      } catch (error) {
        assert.ok(error instanceof Error); // caught by the discovery
        return;
      }
      Object.values(result).forEach((value) => assert.ok(value === undefined || (typeof value === "string" && value.trim() !== "")));
    });
  });

  it("the fields of a device description are read as they were written", async () => {
    const escape = (text) => text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
    const name = fc.string({ unit: "grapheme", minLength: 1 }).filter((text) => text.trim() !== "" && !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\uFFFE\uFFFF]/u.test(text));
    await check(name, name, (friendlyName, serialNumber) => {
      const result = parseDeviceDescription(`<root><device><friendlyName>${escape(friendlyName)}</friendlyName><serialNumber>${escape(serialNumber)}</serialNumber></device></root>`);
      assert.equal(result.friendlyName, friendlyName.trim());
      assert.equal(result.serialNumber, serialNumber.trim());
    });
  });
});

describe("random values: messages of the devices", () => {
  const clients = [];
  before(() => {
    // Nothing listens on this address, the first connection fails quickly and is only logged.
    for (const Client of [DenonClientHeosCli, DenonClientAvrControl]) {
      clients.push(new Client("BLT012345678", "Test", "127.0.0.1", 200, 200, () => {}));
    }
    clients[0].player_id = 1;
  });
  after(() => clients.forEach((client) => (client.socket = undefined)));

  it("nothing a device sends crashes the plugin", async () => {
    const event = fc.constantFrom("player_state_changed", "player_volume_changed", "player_now_playing_changed", "groups_changed");
    const heos = fc.record({ heos: fc.record({ command: fc.oneof(event.map((name) => `event/${name}`), anyJson), message: fc.oneof(anyText.map((text) => `pid=1&${text}`), anyJson), result: anyJson }, { requiredKeys: [] }), payload: anyJson }, { requiredKeys: [] });
    const avr = fc.tuple(fc.constantFrom("PW", "MU", "MV", "SI", "NS"), anyText).map((parts) => parts.join(""));
    const message = fc.oneof(anyText, fc.json(), heos.map((value) => JSON.stringify(value)), avr);
    await check(message, (text) => clients.forEach((client) => client.dataHandler(Buffer.from(`${text}\r\n`))));
  });

  it("a message arrives unchanged, however it is split", async () => {
    const [client] = clients;
    const original = client.responseRouter;
    try {
      await check(fc.array(fc.string({ unit: "grapheme" }).map((text) => text.replace(/[\r\n]/g, "")), { minLength: 1 }), fc.array(fc.nat(200)), (messages, cuts) => {
        const received = [];
        client.responseRouter = (text) => received.push(text);
        client.pendingData = "";
        const data = Buffer.from(messages.map((text) => `${text}\r\n`).join(""));
        let start = 0;
        for (const cut of [...new Set(cuts)].sort((a, b) => a - b).filter((position) => position < data.length)) {
          client.dataHandler(data.subarray(start, cut));
          start = cut;
        }
        client.dataHandler(data.subarray(start));
        assert.deepEqual(received, messages);
      });
    } finally {
      client.responseRouter = original;
    }
  });

  it("the input of any payload is a text or a normal error", async () => {
    const media = fc.record({ sid: anyJson, mid: anyJson, album_id: anyJson, type: anyJson }, { requiredKeys: [] });
    await check(fc.oneof(media, anyJson), (payload) => {
      let input;
      try {
        input = DenonClientHeosCli.inputPayloadToInputID(JSON.stringify(payload));
      } catch (error) {
        assert.ok(error instanceof Error); // caught by the callers
        return;
      }
      assert.equal(typeof input, "string");
    });
  });
});

describe("random values: settings page", () => {
  const serial = fc.oneof(fc.constantFrom("BLT012345678", "blt012345678", " BLT012345679 "), fc.string());

  it("excluding and including again gives the list from before", async () => {
    await check(fc.array(serial), serial, (excludedSerialNumbers, device) => {
      const config = { platform: "HeosMultiroomAudio", excludedSerialNumbers };
      fc.pre(!isExcluded(config, device));
      const excluded = setExcluded(config, device, true);
      assert.ok(isExcluded(excluded, device));
      assert.deepEqual(setExcluded(excluded, device, false), config);
    });
  });

  it("numbers always stay within their limits", async () => {
    const input = fc.oneof(fc.double(), fc.integer(), anyText, fc.double().map(String), fc.constantFrom(null, undefined, "1e9", "-0", "0x10", " 5 "));
    for (const [key, [min, max]] of Object.entries(LIMITS)) {
      await check(input, fc.integer({ min, max }), (value, previous) => {
        const result = limited(key, value, previous);
        assert.ok(Number.isInteger(result) && result >= min && result <= max, `${key}: ${result}`);
      });
    }
  });

  it("the chosen action for switching on is the one that is shown", async () => {
    const device = fc.record({ powerOnFavorite: fc.integer({ min: 0, max: 200 }), powerOnQuickSelect: fc.integer({ min: 0, max: 6 }) }, { requiredKeys: [] });
    await check(device, fc.constantFrom("favorite", "quickSelect", "nothing"), (data, mode) => assert.equal(powerOnMode(withPowerOnMode(data, mode)), mode));
  });

  it("any configuration can be shown and saved, saving again changes nothing", async () => {
    const text = fc.oneof(anyText, anyJson);
    const input = fc.oneof(fc.record({ inputID: text, name: text }, { requiredKeys: [] }), anyJson);
    const entry = fc.oneof(fc.record({ name: text, serialNumber: text, ip: text, controlProtocol: text, inputs: fc.oneof(fc.array(input), anyJson) }, { requiredKeys: [] }), anyJson);
    await check(fc.oneof(fc.array(entry), anyJson), (devices) => {
      const config = { devices };
      const edited = editableDevices(config);
      edited.forEach((_, index) => deviceErrors(edited, index));
      const saved = devicesToSave(edited);
      assert.deepEqual(devicesToSave(editableDevices({ devices: saved })), saved);
      buildRows(config, [{ serialNumber: "BLT012345678", ip: "192.0.2.10", name: "Test", controlProtocol: "HEOSCLI" }], true);
      addManualEntry(config, { serialNumber: "BLT012345678", ip: "192.0.2.10", name: "Test", controlProtocol: "HEOSCLI" });
    });
  });
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { DenonClientAvrControl } from "../../dist/denonClientAvrControl.js";
import fs from "node:fs";

import {
  DEVICE_DEFAULTS,
  LIMITS,
  LOG_LEVELS,
  PROTOCOLS,
  deviceErrors,
  devicesToSave,
  editableDevices,
  excludeError,
  inputSuggestions,
  isIpv4,
  limited,
  powerOnMode,
  withDiscovery,
  withPowerOnMode,
} from "../../homebridge-ui/public/settings.js";
import { TEXTS } from "../../homebridge-ui/public/texts.js";

const read = (path) => fs.readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const schema = JSON.parse(read("config.schema.json"));
const deviceSchema = schema.schema.properties.devices.items.properties;
const device = (changes = {}) => ({ name: "Office", serialNumber: "BLT012345678", ip: "192.0.2.112", controlProtocol: "HEOSCLI", ...changes });

describe("settings tab: same options as the schema", () => {
  it("defaults and limits", () => {
    for (const [key, value] of Object.entries(DEVICE_DEFAULTS)) {
      assert.equal(value, deviceSchema[key].default, key);
    }
    for (const [key, [min, max]] of Object.entries(LIMITS)) {
      assert.equal(max, deviceSchema[key].maximum, key);
      // for the power on options 0 = off is chosen with the buttons
      assert.equal(min, key.startsWith("powerOn") ? 1 : deviceSchema[key].minimum, key);
    }
    assert.deepEqual([...PROTOCOLS].sort(), deviceSchema.controlProtocol.oneOf.map((entry) => entry.const).sort());
    const levels = schema.schema.properties.consoleLogLevel;
    assert.deepEqual([...LOG_LEVELS].sort(), (levels.enum ?? levels.oneOf.map((entry) => entry.const)).sort());
  });

  it("the page has a control for every option", () => {
    const page = read("homebridge-ui/public/page.js") + read("homebridge-ui/public/settings.js");
    for (const key of [...Object.keys(schema.schema.properties), ...Object.keys(deviceSchema), ...Object.keys(deviceSchema.inputs.items.properties)]) {
      assert.ok(page.includes(key), key);
    }
  });

  it("suggests the input IDs of the protocol", () => {
    assert.ok(inputSuggestions(schema, "HYBRID").includes("tv"));
    assert.ok(!inputSuggestions(schema, "HYBRID").includes("TV"));
    const avr = inputSuggestions(schema, "AVRCONTROL");
    assert.ok(!avr.includes("CBL/SAT"), "only a name, the code is SAT/CBL");
    assert.deepEqual([...avr].sort(), DenonClientAvrControl.DEFAULT_INPUT_SOURCES.map((input) => input.inputID).sort());
    assert.ok(!inputSuggestions(schema, "AVRCONTROL").includes("aux1"));
    assert.deepEqual(inputSuggestions(undefined, "HYBRID"), []);
  });
});

describe("settings tab: device entries", () => {
  it("leaves out the empty entries older settings forms saved", () => {
    const config = { devices: [device({ inputs: [{ showInList: true }] }), { volumeLimit: 99, inputs: [{ showInList: true }] }] };
    const devices = editableDevices(config);
    assert.deepEqual(devices, [device({ inputs: [] })]);
    assert.deepEqual(devicesToSave(devices), [device()]);
    assert.deepEqual(editableDevices({}), []);
  });

  it("doesn't change the configuration while editing", () => {
    const config = { devices: [device({ inputs: [{ inputID: "tv", name: "TV" }] })] };
    const [edited] = editableDevices(config);
    edited.name = "Other";
    edited.inputs[0].name = "Other";
    assert.equal(config.devices[0].name, "Office");
    assert.equal(config.devices[0].inputs[0].name, "TV");
  });

  it("trims texts and keeps options it doesn't know", () => {
    const saved = devicesToSave([device({ name: " Office ", ip: "192.0.2.112 ", other: 1, inputs: [{ inputID: " tv", name: "TV ", showInList: false }, { inputID: "", name: " " }] })]);
    assert.deepEqual(saved, [device({ other: 1, inputs: [{ inputID: "tv", name: "TV", showInList: false }] })]);
  });

  it("finds missing and wrong entries", () => {
    assert.deepEqual(deviceErrors([device()], 0), {});
    assert.deepEqual(deviceErrors([{}], 0), { name: "errorName", ip: "errorIp", serialNumber: "errorSerial", controlProtocol: "errorProtocol" });
    assert.deepEqual(deviceErrors([device(), device({ serialNumber: " blt012345678" })], 1), { serialNumber: "errorSerialTwice" });
    const inputs = [{ inputID: "tv", name: "TV" }, { inputID: "tv", name: "" }, { inputID: "", name: "Switch" }, { inputID: "", name: "" }];
    assert.deepEqual(deviceErrors([device({ inputs })], 0), { "inputs.1.inputID": "errorInputTwice", "inputs.1.name": "errorInputName", "inputs.2.inputID": "errorInputId" });
  });

  it("checks the IP address", () => {
    for (const ip of ["192.0.2.1", " 10.0.0.255 ", "0.0.0.0"]) {
      assert.ok(isIpv4(ip), ip);
    }
    for (const ip of ["192.0.2", "192.0.2.256", "192.0.2.1.1", "speaker.local", "", undefined]) {
      assert.ok(!isIpv4(ip), String(ip));
    }
  });

  it("limits typed numbers", () => {
    assert.equal(limited("volumeStepSize", "99", 2), 10);
    assert.equal(limited("volumeStepSize", "0", 2), 1);
    assert.equal(limited("volumeLimit", "59.6", 99), 60);
    assert.equal(limited("volumeLimit", "", 60), 60);
    assert.equal(limited("volumeLimit", "abc", 60), 60);
  });
});

describe("settings tab: when switching on", () => {
  it("reads the mode like the plugin: Quick Select, then favorite, 0 = off", () => {
    assert.equal(powerOnMode({}), "favorite");
    assert.equal(powerOnMode({ powerOnFavorite: 3, powerOnQuickSelect: 2 }), "quickSelect");
    assert.equal(powerOnMode({ powerOnFavorite: 0 }), "nothing");
  });

  it("each mode can be chosen and read again", () => {
    for (const start of [{}, { powerOnFavorite: 0 }, { powerOnFavorite: 4, powerOnQuickSelect: 2 }]) {
      for (const mode of ["favorite", "quickSelect", "nothing"]) {
        assert.equal(powerOnMode(withPowerOnMode(start, mode)), mode);
      }
    }
    assert.equal(withPowerOnMode({ powerOnFavorite: 4, powerOnQuickSelect: 2 }, "favorite").powerOnFavorite, 4);
  });
});

describe("settings tab: discovery and excluded devices", () => {
  it("switching the discovery off also switches off adding automatically and keeps the excluded devices", () => {
    const config = { deviceDiscovery: true, autoAddDiscoveredDevices: true, excludedSerialNumbers: ["S1"] };
    assert.deepEqual(withDiscovery(config, false), { deviceDiscovery: false, autoAddDiscoveredDevices: false, excludedSerialNumbers: ["S1"] });
    assert.equal(withDiscovery({ deviceDiscovery: false }, true).deviceDiscovery, true);
  });

  it("checks a serial number typed for excluding", () => {
    assert.equal(excludeError([], " "), "errorSerial");
    assert.equal(excludeError(["BLT012345678"], "blt012345678 "), "errorExcludedTwice");
    assert.equal(excludeError(["BLT012345678"], "BLT087654321"), undefined);
  });
});

describe("settings tab: texts", () => {
  it("every text the page uses exists", () => {
    const page = read("homebridge-ui/public/page.js");
    for (const [, key] of page.matchAll(/\bt\.(\w+)/g)) {
      assert.ok(TEXTS.en[key], key);
    }
    for (const [, key] of read("homebridge-ui/public/settings.js").matchAll(/"(error\w+)"/g)) {
      assert.ok(TEXTS.en[key], key);
    }
    for (const protocol of PROTOCOLS) {
      assert.ok(TEXTS.en[`protocolHelp_${protocol}`], protocol);
    }
    for (const key of ["discovery", "autoAdd", "consoleLog", "volumeLimit", "debug"]) {
      assert.ok(TEXTS.en[key] && TEXTS.en[`${key}Help`], key);
    }
  });
});

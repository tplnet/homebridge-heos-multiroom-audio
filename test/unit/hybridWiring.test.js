import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { DenonClientHybrid } from "../../dist/denonClientHybrid.js";
import { DenonClientAvrControl } from "../../dist/denonClientAvrControl.js";
import { DenonClientHeosCli } from "../../dist/denonClientHeosCli.js";
import { ControlMode } from "../../dist/controlMode.js";
import { DefaultInput, Playing, RaceStatus } from "../../dist/denonClient.js";

// Nothing listens on 127.0.0.1 (ports 23 and 1255): the connection attempts of the constructor fail at once.
function createHybrid(callbacks = {}) {
  return new DenonClientHybrid(
    "SERIAL",
    "Receiver",
    "127.0.0.1",
    200,
    200,
    () => {},
    callbacks.power,
    callbacks.mute,
    callbacks.volume,
    callbacks.input,
  );
}

/** Records every call on a fake client; methods return the given answers. */
function recorder(answers = {}) {
  const calls = [];
  const fake = new Proxy(
    {},
    {
      get: (_target, name) => {
        if (name === "then") return undefined;
        return (...args) => {
          calls.push([name, ...args]);
          const answer = answers[name];
          return typeof answer === "function" ? answer(...args) : answer;
        };
      },
    },
  );
  return { fake, calls };
}

describe("Hybrid: set up of the two connections", () => {
  it("uses AVR Control (port 23) and HEOS CLI (port 1255) of the same device", () => {
    const hybrid = createHybrid();
    assert.equal(hybrid.controlMode, ControlMode.HYBRID);
    assert.equal(hybrid.serialNumber, "SERIAL");
    assert.equal(hybrid.name, "Receiver");
    assert.ok(hybrid.clientAvrControl instanceof DenonClientAvrControl);
    assert.ok(hybrid.clientHeosCli instanceof DenonClientHeosCli);
    assert.equal(hybrid.clientAvrControl.params.port, 23);
    assert.equal(hybrid.clientHeosCli.params.port, 1255);
    assert.equal(hybrid.clientAvrControl.params.host, "127.0.0.1");
    assert.equal(hybrid.clientHeosCli.params.host, "127.0.0.1");
    assert.deepEqual(hybrid.defaultInputs, DenonClientHeosCli.DEFAULT_INPUT_SOURCES);
    assert.deepEqual(hybrid.displayOnlyInputs, DenonClientHeosCli.DISPLAY_ONLY_INPUT_SOURCES);
  });

  it("power changes come from AVR Control, mute, volume and source from HEOS", () => {
    const powerReports = [];
    const power = (on) => powerReports.push(on);
    const mute = () => {};
    const volume = () => {};
    const input = () => {};
    const hybrid = createHybrid({ power, mute, volume, input });
    hybrid.clientAvrControl.powerUpdateCallback(true);
    hybrid.clientAvrControl.powerUpdateCallback(false);
    assert.deepEqual(powerReports, [true, false]);
    assert.equal(hybrid.clientAvrControl.muteUpdateCallback, undefined);
    assert.equal(hybrid.clientAvrControl.volumeUpdateCallback, undefined);
    assert.equal(hybrid.clientHeosCli.powerUpdateCallback, undefined);
    assert.equal(hybrid.clientHeosCli.muteUpdateCallback, mute);
    assert.equal(hybrid.clientHeosCli.volumeUpdateCallback, volume);
    assert.equal(hybrid.clientHeosCli.inputUpdateCallback, input);
  });

  it("an input changed on the receiver (AVR Control SI…) reaches HomeKit as HEOS input id", () => {
    const reported = [];
    const hybrid = createHybrid({ input: (inputID) => reported.push(inputID) });
    hybrid.knownInputIds = ["bluray", "aux1"];
    hybrid.clientAvrControl.inputUpdateCallback("BD");
    assert.deepEqual(reported, ["bluray"]);
  });

  it("without an input callback, AVR Control reports no inputs", () => {
    const hybrid = createHybrid();
    assert.equal(hybrid.clientAvrControl.inputUpdateCallback, undefined);
  });
});

describe("Hybrid: which connection does what", () => {
  function withFakes() {
    const hybrid = createHybrid();
    const avr = recorder({ getPower: true, setPower: (power) => power, isConnected: false, getInput: "NET" });
    const heos = recorder({
      isConnected: false,
      getPlaying: Playing.PLAY,
      setPlaying: (playing) => playing,
      getMute: false,
      setMute: (mute) => mute,
      getVolume: 30,
      setVolume: (volume) => volume,
      getInput: "spotify",
      setInput: (inputID) => inputID,
      getFavorites: ["Radio One"],
      getQuickSelects: ["Quick 1"],
      getInputSources: [new DefaultInput("aux1", "Apple TV"), new DefaultInput("bluray", "Switch")],
    });
    hybrid.clientAvrControl = avr.fake;
    hybrid.clientHeosCli = heos.fake;
    return { hybrid, avr: avr.calls, heos: heos.calls };
  }

  it("power state from AVR Control (HEOS has no real standby)", async () => {
    const { hybrid, avr, heos } = withFakes();
    assert.equal(await hybrid.getPower(), true);
    assert.deepEqual(avr, [["getPower"]]);
    assert.deepEqual(heos, []);
  });

  it("playing, mute and volume via HEOS", async () => {
    const { hybrid, avr, heos } = withFakes();
    const race = new RaceStatus();
    assert.equal(await hybrid.getPlaying(race), Playing.PLAY);
    assert.equal(await hybrid.setPlaying(Playing.PAUSE), Playing.PAUSE);
    await hybrid.setPlayNext();
    await hybrid.setPlayPrevious();
    assert.equal(await hybrid.getMute(race), false);
    assert.equal(await hybrid.setMute(true), true);
    assert.equal(await hybrid.getVolume(race), 30);
    assert.equal(await hybrid.setVolume(25), 25);
    await hybrid.setVolumeUp(5);
    await hybrid.setVolumeDown(5);
    assert.deepEqual(avr, []);
    assert.deepEqual(
      heos.map(([name]) => name),
      ["getPlaying", "setPlaying", "setPlayNext", "setPlayPrevious", "getMute", "setMute", "getVolume", "setVolume", "setVolumeUp", "setVolumeDown"],
    );
    assert.equal(heos[0][1], race, "the race status is passed on");
  });

  it("selecting an input via HEOS", async () => {
    const { hybrid, avr, heos } = withFakes();
    assert.equal(await hybrid.setInput("aux1"), "aux1");
    assert.deepEqual(avr, []);
    assert.deepEqual(heos, [["cancelResume"], ["setInput", "aux1"]], "music that is still starting must not switch back");
  });

  it("the input list comes from HEOS and is remembered for the AVR Control input codes", async () => {
    const { hybrid } = withFakes();
    const inputs = await hybrid.getInputSources();
    assert.deepEqual(inputs.map((input) => input.inputID), ["aux1", "bluray"]);
    assert.deepEqual(hybrid.knownInputIds, ["aux1", "bluray"]);
  });

  it("favorites and Quick Select names from HEOS", async () => {
    const { hybrid, heos } = withFakes();
    assert.deepEqual(await hybrid.getFavorites(), ["Radio One"]);
    assert.deepEqual(await hybrid.getQuickSelects(), ["Quick 1"]);
    assert.deepEqual(heos.map(([name]) => name), ["getFavorites", "getQuickSelects"]);
  });

  it("connected as soon as one of the two connections is open", () => {
    const { hybrid } = withFakes();
    assert.equal(hybrid.isConnected(), false);
    hybrid.clientHeosCli = recorder({ isConnected: true }).fake;
    assert.equal(hybrid.isConnected(), true);
    hybrid.clientHeosCli = recorder({ isConnected: false }).fake;
    hybrid.clientAvrControl = recorder({ isConnected: true }).fake;
    assert.equal(hybrid.isConnected(), true);
  });
});

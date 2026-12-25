import { describe, it } from "node:test";
import assert from "node:assert/strict";
const hap = await import("@homebridge/hap-nodejs").catch(() => import("hap-nodejs"));

import { DenonAudioAccessory } from "../../dist/platformAccessory.js";
import { CommandFailedException, ConnectionTimeoutException, DefaultInput, Playing } from "../../dist/denonClient.js";
import { DenonClientHeosCli } from "../../dist/denonClientHeosCli.js";

const C = hap.Characteristic;
const isCommunicationFailure = (error) => error instanceof hap.HapStatusError && error.hapStatus === hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE;

/** Accessory with a fake device: records the commands, answers from `device`. */
async function createAccessory(config = {}, device = {}) {
  const logs = { warn: [], info: [], error: [], debug: [] };
  const log = {
    debug: (m) => logs.debug.push(m),
    info: (m) => logs.info.push(m),
    success() {},
    warn: (m) => logs.warn.push(m),
    error: (m) => logs.error.push(m),
    log() {},
    prefix: "test",
  };
  const platform = { api: { hap }, Service: hap.Service, Characteristic: hap.Characteristic };
  const accessory = new hap.Accessory("Living Room", hap.uuid.generate(`controls-${Math.random()}`));
  const handler = new DenonAudioAccessory(
    platform,
    accessory,
    { name: "Living Room", serialNumber: "S", ip: "192.0.2.10", controlProtocol: "HEOSCLI", ...config },
    log,
  );
  const state = { playing: Playing.PLAY, volume: 40, ...device };
  const calls = [];
  const fail = (name) => {
    const error = state.fail?.[name];
    if (error) throw error;
  };
  handler.denonClient = {
    defaultInputs: DenonClientHeosCli.DEFAULT_INPUT_SOURCES,
    displayOnlyInputs: DenonClientHeosCli.DISPLAY_ONLY_INPUT_SOURCES,
    getInputSources: async () => [new DefaultInput("aux_in_1", "AUX In"), new DefaultInput("optical_in_1", "Optical")],
    getPower: async () => true,
    getInput: async () => state.input ?? "aux_in_1",
    getPlaying: async () => (fail("getPlaying"), state.playing),
    getMute: async () => false,
    getVolume: async () => (fail("getVolume"), state.volume),
    setInput: async (inputID) => (calls.push(["setInput", inputID]), fail("setInput"), inputID),
    setPlaying: async (playing) => (calls.push(["setPlaying", playing]), fail("setPlaying"), playing),
    setPlayNext: async () => (calls.push(["next"]), fail("setPlayNext")),
    setPlayPrevious: async () => (calls.push(["previous"]), fail("setPlayPrevious")),
    setMute: async (mute) => (calls.push(["setMute", mute]), fail("setMute"), mute),
    setVolume: async (volume) => (calls.push(["setVolume", volume]), fail("setVolume"), volume),
    setVolumeUp: async (step) => (calls.push(["up", step]), fail("setVolumeUp")),
    setVolumeDown: async (step) => (calls.push(["down", step]), fail("setVolumeDown")),
  };
  await handler.setupInputs();
  return { handler, logs, calls, state, accessory };
}

const identifierOf = (handler, inputID) => handler.configuredInputsByInputId.get(inputID).identifier;

describe("Home app: icon", () => {
  const categoryOf = async (controlProtocol, modelName) => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      if (!modelName) throw new Error("not reachable");
      return new Response(`<root><device><modelName>${modelName}</modelName></device></root>`);
    };
    try {
      const { accessory } = await createAccessory({ controlProtocol });
      const television = accessory.services.find((service) => service.UUID === hap.Service.Television.UUID);
      assert.ok(television.linkedServices.some((service) => service.UUID === hap.Service.TelevisionSpeaker.UUID), "still has the functions of a TV");
      return hap.Categories[accessory.category];
    } finally {
      globalThis.fetch = originalFetch;
    }
  };

  it("HEOS CLI devices are speakers, the others audio receivers", async () => {
    assert.equal(await categoryOf("HEOSCLI", "Denon Home 150"), "SPEAKER");
    assert.equal(await categoryOf("HEOSCLI"), "SPEAKER");
    for (const protocol of ["HYBRID", "AVRCONTROL"]) {
      assert.equal(await categoryOf(protocol, "Denon Home Amp"), "AUDIO_RECEIVER");
      assert.equal(await categoryOf(protocol, "Marantz CINEMA 60"), "AUDIO_RECEIVER");
      assert.equal(await categoryOf(protocol), "AUDIO_RECEIVER");
    }
  });

  it("Denon Home speakers are speakers with every protocol", async () => {
    for (const model of ["200", "250", "350", "400", "600"]) {
      assert.equal(await categoryOf("HYBRID", `Denon Home ${model}`), "SPEAKER", model);
    }
  });
});

describe("Home app: selecting an input", () => {
  it("switches the device to the input", async () => {
    const { handler, calls } = await createAccessory();
    await handler.setActiveIdentifier(identifierOf(handler, "optical_in_1"));
    assert.deepEqual(calls, [["setInput", "optical_in_1"]]);
  });

  it("an identifier that isn't configured is refused without a command", async () => {
    const { handler, calls, logs } = await createAccessory();
    await assert.rejects(handler.setActiveIdentifier(999), (error) => error.hapStatus === hap.HAPStatus.NOT_ALLOWED_IN_CURRENT_STATE);
    assert.deepEqual(calls, []);
    assert.equal(logs.error.length, 1);
  });

  it("a failed switch is reported to HomeKit", async () => {
    const { handler } = await createAccessory({}, { fail: { setInput: new Error("boom") } });
    await assert.rejects(handler.setActiveIdentifier(identifierOf(handler, "aux_in_1")), isCommunicationFailure);
  });

  it("shows the input the device reports, an unknown one as 'Unknown Input'", async () => {
    const { handler, state } = await createAccessory();
    state.input = "optical_in_1";
    assert.equal(await handler.getActiveIdentifier(), identifierOf(handler, "optical_in_1"));
    state.input = "something_new";
    assert.equal(await handler.getActiveIdentifier(), handler.unknownInput.identifier);

    handler.callbackInput("optical_in_1");
    assert.equal(handler.tvService.getCharacteristic(C.ActiveIdentifier).value, identifierOf(handler, "optical_in_1"));
    handler.callbackInput("something_new");
    assert.equal(handler.tvService.getCharacteristic(C.ActiveIdentifier).value, handler.unknownInput.identifier);
  });
});

describe("Home app: remote (Control Center)", () => {
  it("arrows left/right skip, select and play/pause toggle, the other keys do nothing", async () => {
    const { handler, calls, state } = await createAccessory();
    await handler.setRemoteKey(C.RemoteKey.ARROW_RIGHT);
    await handler.setRemoteKey(C.RemoteKey.ARROW_LEFT);
    await handler.setRemoteKey(C.RemoteKey.NEXT_TRACK);
    await handler.setRemoteKey(C.RemoteKey.PREVIOUS_TRACK);
    state.playing = Playing.PLAY;
    await handler.setRemoteKey(C.RemoteKey.SELECT);
    state.playing = Playing.PAUSE;
    await handler.setRemoteKey(C.RemoteKey.PLAY_PAUSE);
    for (const key of ["ARROW_UP", "ARROW_DOWN", "BACK", "EXIT", "INFORMATION", "REWIND", "FAST_FORWARD"]) {
      await handler.setRemoteKey(C.RemoteKey[key]);
    }
    assert.deepEqual(calls, [["next"], ["previous"], ["next"], ["previous"], ["setPlaying", Playing.PAUSE], ["setPlaying", Playing.PLAY]]);
  });

  it("play/pause on a stopped source starts playing; an unsupported source gets no command", async () => {
    const { handler, calls, state } = await createAccessory();
    state.playing = Playing.STOP;
    await handler.setPlayPauseToggle();
    state.playing = Playing.UNSUPPORTED;
    await handler.setPlayPauseToggle();
    assert.deepEqual(calls, [["setPlaying", Playing.PLAY]]);
  });

  it("skipping on a radio station (refused by the device) is an info, not an error", async () => {
    const refused = new CommandFailedException("player/play_next", 13, "Processing previous command");
    const { handler, logs } = await createAccessory({}, { fail: { setPlayNext: refused, setPlayPrevious: refused } });
    await handler.setPlayNext();
    await handler.setPlayPrevious();
    assert.equal(logs.error.length, 0);
    assert.equal(logs.info.filter((m) => m.includes("doesn't support skipping")).length, 2);
  });

  it("other skip errors are reported to HomeKit", async () => {
    const { handler } = await createAccessory({}, { fail: { setPlayNext: new Error("boom"), setPlayPrevious: new Error("boom") } });
    await assert.rejects(handler.setPlayNext(), isCommunicationFailure);
    await assert.rejects(handler.setPlayPrevious(), isCommunicationFailure);
  });

  it("a failed play/pause is reported to HomeKit and doesn't block the next one", async () => {
    const { handler, state, calls } = await createAccessory({}, { fail: { setPlaying: new Error("boom") } });
    await assert.rejects(handler.setPlayPauseToggle(), isCommunicationFailure);
    state.fail = {};
    await handler.setPlayPauseToggle();
    assert.equal(calls.length, 2);
  });
});

describe("Home app: play state", () => {
  it("maps HomeKit play/pause/stop to the device", async () => {
    const { handler, calls } = await createAccessory();
    await handler.setTargetMediaState(C.TargetMediaState.PLAY);
    await handler.setTargetMediaState(C.TargetMediaState.PAUSE);
    await handler.setTargetMediaState(C.TargetMediaState.STOP);
    assert.deepEqual(calls, [["setPlaying", Playing.PLAY], ["setPlaying", Playing.PAUSE], ["setPlaying", Playing.STOP]]);
  });

  it("refuses an unknown target state", async () => {
    const { handler, calls } = await createAccessory();
    await assert.rejects(handler.setTargetMediaState(7), (error) => error.hapStatus === hap.HAPStatus.INVALID_VALUE_IN_REQUEST);
    assert.deepEqual(calls, []);
  });

  it("ignores a second change while one is still running", async () => {
    const { handler, calls } = await createAccessory();
    handler.playingChangeOngoing = true;
    await handler.setTargetMediaState(C.TargetMediaState.PLAY);
    await handler.setPlayPauseToggle();
    assert.deepEqual(calls, []);
  });

  it("a failed change is reported to HomeKit", async () => {
    const { handler } = await createAccessory({}, { fail: { setPlaying: new Error("boom") } });
    await assert.rejects(handler.setTargetMediaState(C.TargetMediaState.PLAY), isCommunicationFailure);
    assert.equal(handler.playingChangeOngoing, false);
  });

  it("shows the device's play state (stop for sources without one)", async () => {
    const { handler, state } = await createAccessory();
    const expected = [
      [Playing.PLAY, C.CurrentMediaState.PLAY, C.TargetMediaState.PLAY],
      [Playing.PAUSE, C.CurrentMediaState.PAUSE, C.TargetMediaState.PAUSE],
      [Playing.STOP, C.CurrentMediaState.STOP, C.TargetMediaState.STOP],
      [Playing.UNSUPPORTED, C.CurrentMediaState.STOP, C.TargetMediaState.STOP],
    ];
    for (const [playing, current, target] of expected) {
      state.playing = playing;
      assert.equal(await handler.getCurrentMediaState(), current);
      assert.equal(await handler.getTargetMediaState(), target);
    }
  });

  it("while a change is running, the requested state is shown as target", async () => {
    const { handler, state } = await createAccessory();
    state.playing = Playing.PLAY;
    handler.targetMediaState = Playing.PAUSE;
    assert.equal(await handler.getTargetMediaState(), C.TargetMediaState.PAUSE);
  });
});

describe("Home app: mute and volume", () => {
  it("mute on/off", async () => {
    const { handler, calls } = await createAccessory();
    await handler.setMute(true);
    await handler.setMute(false);
    assert.deepEqual(calls, [["setMute", true], ["setMute", false]]);
  });

  it("a failed mute is reported to HomeKit", async () => {
    const { handler } = await createAccessory({}, { fail: { setMute: new Error("boom") } });
    await assert.rejects(handler.setMute(true), isCommunicationFailure);
  });

  it("volume without a limit is passed on unchanged", async () => {
    const { handler, calls } = await createAccessory();
    await handler.setVolume(35);
    assert.deepEqual(calls, [["setVolume", 35]]);
  });

  it("with a volume limit, 100 % in HomeKit is the limit on the device", async () => {
    const { handler, calls, state } = await createAccessory({ volumeLimitEnabled: true, volumeLimit: 50 });
    await handler.setVolume(100);
    await handler.setVolume(50);
    assert.deepEqual(calls, [["setVolume", 50], ["setVolume", 25]]);
    state.volume = 50;
    assert.equal(await handler.getVolume(), 100);
    handler.callbackVolume(25);
    assert.equal(handler.speakerService.getCharacteristic(C.Volume).value, 50);
  });

  it("a second volume change while one is running is ignored; a failed one is reported", async () => {
    const { handler, calls, state } = await createAccessory();
    handler.volumeChangeOngoing = true;
    await handler.setVolume(10);
    await handler.setVolumeSelector(C.VolumeSelector.INCREMENT);
    assert.deepEqual(calls, []);
    handler.volumeChangeOngoing = false;
    state.fail = { setVolume: new Error("boom"), setVolumeUp: new Error("boom") };
    await assert.rejects(handler.setVolume(10), isCommunicationFailure);
    await assert.rejects(handler.setVolumeSelector(C.VolumeSelector.INCREMENT), isCommunicationFailure);
    assert.equal(handler.volumeChangeOngoing, false);
  });

  it("volume buttons (Control Center) change by the step size", async () => {
    const { handler, calls } = await createAccessory({ volumeStepSize: 3 });
    await handler.setVolumeSelector(C.VolumeSelector.INCREMENT);
    await handler.setVolumeSelector(C.VolumeSelector.DECREMENT);
    assert.deepEqual(calls, [["up", 3], ["down", 3]]);
  });

  it("volume up stops at the volume limit", async () => {
    const { handler, calls, state } = await createAccessory({ volumeLimitEnabled: true, volumeLimit: 50, volumeStepSize: 5 });
    state.volume = 48;
    await handler.setVolumeSelector(C.VolumeSelector.INCREMENT); // only up to the limit
    state.volume = 50;
    await handler.setVolumeSelector(C.VolumeSelector.INCREMENT); // limit reached: nothing
    assert.deepEqual(calls, [["up", 2]]);
  });

  it("mute and volume changes on the device reach HomeKit", async () => {
    const { handler } = await createAccessory();
    handler.callbackMute(true);
    handler.callbackVolume(33);
    assert.equal(handler.speakerService.getCharacteristic(C.Mute).value, true);
    assert.equal(handler.speakerService.getCharacteristic(C.Volume).value, 33);
  });

  it("a device that is switched off at the mains while changing the volume: one warning, no error", async () => {
    const offline = new ConnectionTimeoutException({ host: "192.0.2.10", port: 1255, connect_timeout: 5000 });
    const { handler, logs } = await createAccessory({}, { fail: { setVolume: offline, setMute: offline } });
    await assert.rejects(handler.setVolume(20), isCommunicationFailure);
    await assert.rejects(handler.setMute(true), isCommunicationFailure);
    assert.equal(logs.error.length, 0);
    assert.equal(logs.warn.length, 1);
  });
});

describe("configuration of the accessory", () => {
  it("refuses an invalid volume limit or step size", async () => {
    await assert.rejects(createAccessory({ volumeLimitEnabled: true, volumeLimit: 100 }), /Volume limit must be between 0 and 99/);
    await assert.rejects(createAccessory({ volumeStepSize: 0 }), /Volume step size must be between 1 and 10/);
    await assert.rejects(createAccessory({ volumeStepSize: 11 }), /Volume step size must be between 1 and 10/);
  });

  it("refuses an unknown protocol", async () => {
    await assert.rejects(createAccessory({ controlProtocol: "TELNET" }), /Unknown control protocol 'TELNET'/);
  });
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
const hap = await import("@homebridge/hap-nodejs").catch(
  () => import("hap-nodejs"),
);

import { DenonAudioAccessory } from "../../dist/platformAccessory.js";
import {
  ConnectionTimeoutException,
  DefaultInput,
} from "../../dist/denonClient.js";
import { DenonClientHeosCli } from "../../dist/denonClientHeosCli.js";

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function createAccessory() {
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
  const platform = {
    api: { hap },
    Service: hap.Service,
    Characteristic: hap.Characteristic,
  };
  const accessory = new hap.Accessory(
    "Office Speaker",
    hap.uuid.generate(`unreachable-${Math.random()}`),
  );
  const handler = new DenonAudioAccessory(
    platform,
    accessory,
    {
      name: "Office Speaker",
      serialNumber: "S",
      ip: "192.0.2.10",
      controlProtocol: "HEOSCLI",
    },
    log,
  );
  const state = { reachable: false };
  const offline = () =>
    new ConnectionTimeoutException({ host: "192.0.2.10", port: 1255, connect_timeout: 5000 });
  handler.denonClient = {
    defaultInputs: DenonClientHeosCli.DEFAULT_INPUT_SOURCES,
    displayOnlyInputs: DenonClientHeosCli.DISPLAY_ONLY_INPUT_SOURCES,
    getInputSources: async () => {
      if (!state.reachable) throw offline();
      return [new DefaultInput("aux_in_1", "AUX In")];
    },
    getPower: async () => {
      if (!state.reachable) throw offline();
      return true;
    },
  };
  return { handler, logs, state, accessory };
}

describe("device not reachable (e.g. switched off at the mains)", () => {
  it("logs one warning instead of an error at every query, and an info when it is back", async () => {
    const { handler, logs, state } = createAccessory();
    await handler.setupInputs();
    for (let i = 0; i < 3; i++) {
      await assert.rejects(handler.getActive());
    }
    assert.equal(logs.error.length, 0);
    assert.equal(logs.warn.length, 1);
    assert.match(
      logs.warn[0],
      /The device is not reachable \(connection to 192\.0\.2\.10:1255 timed out after 5000ms\.\)/,
    );

    state.reachable = true;
    assert.equal(await handler.getActive(), true);
    assert.ok(logs.info.some((m) => m.endsWith("The device is reachable again.")));

    // offline again: warned again (once)
    state.reachable = false;
    await assert.rejects(handler.getActive());
    await assert.rejects(handler.getActive());
    assert.equal(logs.warn.length, 2);
  });

  it("reads and shows the inputs once the device answers, if they couldn't be read at startup", async () => {
    const { handler, logs, state, accessory } = createAccessory();
    await handler.setupInputs();
    assert.ok(
      logs.info.some((m) => m.includes("Using the default input list")),
    );
    const service = accessory.getService("Office Speaker Input aux_in_1");
    const visibility = () =>
      service.getCharacteristic(hap.Characteristic.CurrentVisibilityState)
        .value;
    assert.equal(
      visibility(),
      hap.Characteristic.CurrentVisibilityState.HIDDEN,
    );

    state.reachable = true;
    await handler.getActive();
    await tick(10);
    assert.equal(visibility(), hap.Characteristic.CurrentVisibilityState.SHOWN);
    assert.equal(
      service.getCharacteristic(hap.Characteristic.ConfiguredName).value,
      "AUX In",
    );
    assert.ok(
      logs.info.some((m) =>
        m.includes("read later, they couldn't be read at startup"),
      ),
    );
  });
});

describe("device not reachable while switching", () => {
  it("is one warning, not an error, and reachable again after switching worked", async () => {
    const { handler, logs, state } = createAccessory();
    await handler.setupInputs();
    handler.denonClient.setPower = async () => {
      if (!state.reachable) {
        throw new ConnectionTimeoutException({ host: "192.0.2.10", port: 1255, connect_timeout: 5000 });
      }
      return true;
    };
    for (let i = 0; i < 3; i++) {
      // the first attempt notices it; after that HomeKit gets "No Response" right away
      await handler.setActive(hap.Characteristic.Active.ACTIVE).catch(() => {});
      await handler.powerChange;
    }
    assert.equal(logs.error.length, 0);
    assert.equal(logs.warn.length, 1);
    assert.match(logs.warn[0], /The device is not reachable/);

    state.reachable = true;
    await handler.setActive(hap.Characteristic.Active.ACTIVE);
    await handler.powerChange;
    assert.ok(logs.info.some((m) => m.endsWith("The device is reachable again.")));
  });
});

describe("switching off a device that is switched off at the mains", () => {
  it("does not set the tile back to the old state (\"On\"), the device is marked as not responding", async () => {
    const { handler, state } = createAccessory();
    await handler.setupInputs();
    state.reachable = false;
    handler.denonClient.setPower = async () => {
      throw new ConnectionTimeoutException({ host: "192.0.2.10", port: 1255, connect_timeout: 5000 });
    };
    const updates = [];
    const original = handler.tvService.updateCharacteristic.bind(handler.tvService);
    handler.tvService.updateCharacteristic = (characteristic, value) => {
      if (characteristic === hap.Characteristic.Active) updates.push(value);
      return original(characteristic, value);
    };
    await handler.setActive(hap.Characteristic.Active.INACTIVE);
    await handler.powerChange;
    assert.equal(updates.length, 1);
    assert.ok(updates[0] instanceof hap.HapStatusError, "no guessed state, but 'No Response'");
    assert.equal(updates[0].hapStatus, hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
  });

  it("shows the real state if the device answers after a failed switch", async () => {
    const { handler, state } = createAccessory();
    await handler.setupInputs();
    state.reachable = true; // getPower answers "on"
    handler.denonClient.setPower = async () => {
      throw new Error("refused");
    };
    const updates = [];
    const original = handler.tvService.updateCharacteristic.bind(handler.tvService);
    handler.tvService.updateCharacteristic = (characteristic, value) => {
      if (characteristic === hap.Characteristic.Active) updates.push(value);
      return original(characteristic, value);
    };
    await handler.setActive(hap.Characteristic.Active.INACTIVE);
    await handler.powerChange;
    assert.deepEqual(updates, [true]);
  });
});

describe("switching while the device is known to be unreachable", () => {
  it("answers HomeKit with 'No Response' instead of taking over the new state", async () => {
    const { handler, logs, state } = createAccessory();
    await handler.setupInputs();
    await assert.rejects(handler.getActive()); // the plugin notices that the device is gone
    handler.denonClient.setPower = async () => {
      throw new ConnectionTimeoutException({ host: "192.0.2.10", port: 1255, connect_timeout: 5000 });
    };
    for (const value of [hap.Characteristic.Active.INACTIVE, hap.Characteristic.Active.ACTIVE]) {
      await assert.rejects(
        handler.setActive(value),
        (error) => error instanceof hap.HapStatusError && error.hapStatus === hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE,
      );
    }
    assert.equal(logs.error.length, 0);
    assert.equal(logs.warn.length, 1);
    assert.equal(state.reachable, false);
  });

  it("switches and reports the device as reachable again once it answers", async () => {
    const { handler, logs } = createAccessory();
    await handler.setupInputs();
    await assert.rejects(handler.getActive());
    const switched = [];
    handler.denonClient.setPower = async (power) => (switched.push(power), power);
    await handler.setActive(hap.Characteristic.Active.ACTIVE);
    assert.deepEqual(switched, [true]);
    assert.ok(logs.info.some((m) => m.endsWith("The device is reachable again.")));
    assert.equal(await handler.getActive(), true, "the new state is shown while the device settles");
  });
});

describe("a query HomeKit has given up on", () => {
  it("still marks the device as unreachable when the connection attempt fails later", async () => {
    const previous = DenonAudioAccessory.CALLBACK_TIMEOUT;
    DenonAudioAccessory.CALLBACK_TIMEOUT = 20;
    try {
      const { handler, logs } = createAccessory();
      await handler.setupInputs();
      handler.markReachable();
      handler.denonClient.getPower = () =>
        new Promise((_resolve, reject) =>
          setTimeout(() => reject(new ConnectionTimeoutException({ host: "192.0.2.10", port: 1255, connect_timeout: 5000 })), 60),
        );
      await assert.rejects(handler.getActive()); // HomeKit gives up after 20 ms
      assert.equal(handler.unreachable, false);
      await tick(80); // the connection attempt fails
      assert.equal(handler.unreachable, true);
      assert.equal(logs.warn.length, 1);

      // the next switch therefore answers HomeKit with "No Response"
      handler.denonClient.setPower = async () => {
        throw new ConnectionTimeoutException({ host: "192.0.2.10", port: 1255, connect_timeout: 5000 });
      };
      await assert.rejects(handler.setActive(hap.Characteristic.Active.INACTIVE), (error) => error instanceof hap.HapStatusError);
    } finally {
      DenonAudioAccessory.CALLBACK_TIMEOUT = previous;
    }
  });

  it("a late answer marks the device as reachable", async () => {
    const previous = DenonAudioAccessory.CALLBACK_TIMEOUT;
    DenonAudioAccessory.CALLBACK_TIMEOUT = 20;
    try {
      const { handler } = createAccessory();
      await handler.setupInputs();
      handler.unreachable = true;
      handler.denonClient.getPower = () => new Promise((resolve) => setTimeout(() => resolve(true), 60));
      await assert.rejects(handler.getActive());
      await tick(80);
      assert.equal(handler.unreachable, false);
    } finally {
      DenonAudioAccessory.CALLBACK_TIMEOUT = previous;
    }
  });
});

describe("inputs that couldn't be read at startup", () => {
  it("are read again after a delay, without waiting for the Home app", async () => {
    const previous = DenonAudioAccessory.INPUT_RETRY_DELAYS;
    DenonAudioAccessory.INPUT_RETRY_DELAYS = [20, 20, 20];
    try {
      const { handler, logs, state, accessory } = createAccessory();
      await handler.setupInputs();
      const service = accessory.getService("Office Speaker Input aux_in_1");
      const visibility = () => service.getCharacteristic(hap.Characteristic.CurrentVisibilityState).value;

      await tick(30); // first retry: still not reachable
      assert.equal(visibility(), hap.Characteristic.CurrentVisibilityState.HIDDEN);

      state.reachable = true; // the speaker has finished starting
      await tick(40);
      assert.equal(visibility(), hap.Characteristic.CurrentVisibilityState.SHOWN);
      assert.ok(logs.info.some((m) => m.includes("AUX In (aux_in_1) (read later")));
    } finally {
      DenonAudioAccessory.INPUT_RETRY_DELAYS = previous;
    }
  });

  it("stops after the last attempt", async () => {
    const previous = DenonAudioAccessory.INPUT_RETRY_DELAYS;
    DenonAudioAccessory.INPUT_RETRY_DELAYS = [10, 10];
    try {
      const { handler, logs } = createAccessory();
      let reads = 0;
      const read = handler.denonClient.getInputSources;
      handler.denonClient.getInputSources = () => {
        reads++;
        return read();
      };
      await handler.setupInputs();
      await tick(80);
      assert.equal(reads, 3, "startup + 2 retries");
      assert.ok(logs.debug.some((m) => m.includes("after several attempts")));
    } finally {
      DenonAudioAccessory.INPUT_RETRY_DELAYS = previous;
    }
  });
});

describe("now playing without a source", () => {
  it("an empty payload (speaker just started) means no input, not an error", () => {
    assert.equal(DenonClientHeosCli.inputPayloadToInputID("{}"), "");
  });
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import register from "../../dist/index.js";
import { DenonAudioPlatform } from "../../dist/platform.js";
import * as settings from "../../dist/settings.js";

function createPlatform(PlatformClass) {
  const warnings = [];
  const unregistered = [];
  const log = {
    debug() {},
    info() {},
    success() {},
    warn: (...m) => warnings.push(m.join(" ")),
    error() {},
    log() {},
    prefix: "test",
  };
  const api = {
    on() {},
    hap: {
      Service: {},
      Characteristic: {},
      uuid: { generate: (s) => `uuid-${s}` },
    },
    platformAccessory: class {},
    publishExternalAccessories() {},
    unregisterPlatformAccessories: (_plugin, platform) =>
      unregistered.push(platform),
  };
  const platform = new PlatformClass(
    log,
    { name: "HEOS Multiroom-Audio" },
    api,
  );
  platform.runDeviceDiscovery = async () => {};
  return { platform, warnings, unregistered };
}

describe("platform name", () => {
  it("is HeosMultiroomAudio, the name of version 1.x (DenonHeosAudio) is no longer registered (3.0.0)", () => {
    assert.equal(settings.PLATFORM_NAME, "HeosMultiroomAudio");
    assert.equal(settings.LEGACY_PLATFORM_NAME, undefined);
    const registered = new Map();
    register({
      registerPlatform: (name, constructor) =>
        registered.set(name, constructor),
    });
    assert.deepEqual([...registered.keys()], ["HeosMultiroomAudio"]);
    assert.equal(registered.get("HeosMultiroomAudio"), DenonAudioPlatform);
  });

  it("the settings forms use the new name", () => {
    for (const file of [
      "../../config.schema.json",
      "../../schemas/config.schema.de.json",
    ]) {
      const schema = JSON.parse(
        fs.readFileSync(new URL(file, import.meta.url), "utf8"),
      );
      assert.equal(schema.pluginAlias, "HeosMultiroomAudio", file);
    }
  });

  it("the new name starts without a warning", () => {
    const { warnings } = createPlatform(DenonAudioPlatform);
    assert.deepEqual(warnings, []);
  });

  it("cached accessories are removed under the platform name", () => {
    for (const [PlatformClass, name] of [[DenonAudioPlatform, "HeosMultiroomAudio"]]) {
      const { platform, unregistered } = createPlatform(PlatformClass);
      platform.configureAccessory({
        UUID: "uuid-OLD",
        displayName: "Old",
        context: {},
      });
      platform.discoverDevices();
      assert.deepEqual(unregistered, [name]);
    }
  });
});

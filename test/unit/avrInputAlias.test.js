import { describe, it } from "node:test";
import assert from "node:assert/strict";
const hap = await import("@homebridge/hap-nodejs").catch(() => import("hap-nodejs"));

import { DenonAudioAccessory } from "../../dist/platformAccessory.js";

const C = hap.Characteristic;

/** Accessory on AVR Control whose receiver confirms every input. */
async function createAccessory(inputs) {
  const warnings = [];
  const log = { debug() {}, success() {}, log() {}, info() {}, error() {}, warn: (message) => warnings.push(message) };
  const accessory = new hap.Accessory("Receiver", hap.uuid.generate(`alias-${Math.random()}`));
  const config = { name: "Receiver", serialNumber: "BLT012345678", ip: "127.0.0.1", controlProtocol: "AVRCONTROL", inputs };
  const handler = new DenonAudioAccessory({ api: { hap }, Service: hap.Service, Characteristic: C }, accessory, config, log);
  const sent = [];
  handler.denonClient.send = async (command) => (sent.push(command), command.slice(2));
  await handler.readInputs();
  const services = accessory.services.filter((service) => service.UUID === hap.Service.InputSource.UUID);
  const active = () => handler.tvService.getCharacteristic(C.ActiveIdentifier).value;
  return { handler, services, sent, warnings, active };
}

describe("AVR Control: an input configured as CBL/SAT", () => {
  it("is shown when the receiver reports SAT/CBL, selects it, and stays the same input in Apple Home", async () => {
    const { handler, services, sent, active } = await createAccessory([{ inputID: "TV", name: "TV" }, { inputID: "CBL/SAT", name: "Set-top box" }]);
    const subtypes = services.map((service) => service.subtype);
    assert.ok(subtypes.includes("CBL/SAT"));
    assert.ok(!subtypes.includes("SAT/CBL"), "not a second time from the default list");
    handler.callbackInput("SAT/CBL");
    assert.equal(active(), 2);
    await handler.setActiveIdentifier(2);
    assert.deepEqual(sent, ["SISAT/CBL"]);
  });

  it("next to SAT/CBL it is a duplicate", async () => {
    const { services, warnings } = await createAccessory([{ inputID: "SAT/CBL", name: "Box" }, { inputID: "CBL/SAT", name: "Box 2" }]);
    assert.equal(services.filter((service) => /SAT/.test(service.subtype)).length, 1);
    assert.match(warnings.join(), /Duplicate input ID found in configuration: CBL\/SAT/);
  });
});

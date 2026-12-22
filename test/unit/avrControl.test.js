import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

import { DenonClientAvrControl } from "../../dist/denonClientAvrControl.js";

describe("DenonClientAvrControl response handling", () => {
  let client;

  before(() => {
    // Nothing listens on this address, the initial connect fails quickly and is only logged.
    client = new DenonClientAvrControl("SERIAL", "Test", "127.0.0.1", 200, 200, () => {});
  });

  after(() => {
    client.socket = undefined;
  });

  const receive = (data) => client.dataHandler(Buffer.from(data));

  it("dispatches change events to the update callbacks", () => {
    const updates = [];
    client.powerUpdateCallback = (p) => updates.push(["power", p]);
    client.muteUpdateCallback = (m) => updates.push(["mute", m]);
    client.volumeUpdateCallback = (v) => updates.push(["volume", v]);
    client.inputUpdateCallback = (i) => updates.push(["input", i]);

    receive("PWON\rMUOFF\rMV455\rSITUNER\r");

    assert.deepEqual(updates, [
      ["power", true],
      ["mute", false],
      ["volume", 45],
      ["input", "TUNER"],
    ]);
  });

  it("does not throw on unknown values", () => {
    assert.doesNotThrow(() => receive("PWMAYBE\rMUWHATEVER\r"));
  });

  it("resolves a pending command with the matching response", async () => {
    client.socket = { write: () => {}, destroy() {} };
    const pending = client.sendUnchecked("MV?", "MV?", /^MV(\d{2})5?$/);
    receive("MV30\r");
    assert.equal(await pending, "30");
  });
});

describe("AVR Control: switching on / to standby", () => {
  async function createClient(answers) {
    const { ResponseTimeoutException } = await import("../../dist/denonClient.js");
    const client = new DenonClientAvrControl("SERIAL", "Test", "127.0.0.1", 200, 200, () => {});
    const sent = [];
    // replaces the socket part: answers per command, "timeout" = no confirmation in time
    client.send = async (command, _raw, _expected, _passPayload, timeout) => {
      sent.push([command, timeout]);
      const answer = answers[command];
      if (answer === "timeout") {
        throw new ResponseTimeoutException(command, timeout);
      }
      return answer;
    };
    return { client, sent };
  }

  it("waits up to 5 s for the confirmation of switching", async () => {
    const { client, sent } = await createClient({ PWSTANDBY: "STANDBY" });
    assert.equal(await client.setPower(false), false);
    assert.deepEqual(sent, [["PWSTANDBY", 5000]]);
  });

  it("no confirmation in time, but the receiver is in standby: no error", async () => {
    const { client, sent } = await createClient({ PWSTANDBY: "timeout", "PW?": "STANDBY" });
    assert.equal(await client.setPower(false), false);
    assert.deepEqual(sent.map(([command]) => command), ["PWSTANDBY", "PW?"]);
  });

  it("no confirmation and the receiver didn't switch: the timeout is reported", async () => {
    const { client } = await createClient({ PWON: "timeout", "PW?": "STANDBY" });
    await assert.rejects(client.setPower(true), /timed out/);
  });
});

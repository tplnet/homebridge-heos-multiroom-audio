import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";

import { DenonClientAvrControl } from "../../dist/denonClientAvrControl.js";
import { CommandFailedException, InvalidResponseException, Playing, ResponseTimeoutException } from "../../dist/denonClient.js";
import { ControlMode } from "../../dist/controlMode.js";

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * AVR Control client talking to a simulated receiver: `answers` maps a sent command to the lines the receiver sends
 * back (a function gets the command). Commands without an entry get no answer.
 */
async function createReceiver(answers = {}, callbacks = {}) {
  const debug = [];
  const client = new DenonClientAvrControl(
    "SERIAL",
    "Receiver",
    "127.0.0.1",
    200,
    100,
    (message) => debug.push(message),
    callbacks.power,
    callbacks.mute,
    callbacks.volume,
    callbacks.input,
  );
  await tick(20); // the connection attempt of the constructor (nothing listens on port 23) has failed
  const sent = [];
  client.socket = {
    write: (data) => {
      const command = data.replace(/\r\n$/, "");
      sent.push(command);
      const answer = typeof answers[command] === "function" ? answers[command](command) : answers[command];
      if (answer !== undefined) {
        const lines = Array.isArray(answer) ? answer : [answer];
        setImmediate(() => client.dataHandler(Buffer.from(lines.map((line) => line + "\r").join(""))));
      }
      return true;
    },
    destroy() {},
  };
  return { client, sent, debug };
}

describe("AVR Control: protocol and set up", () => {
  it("port 23, commands end with CR LF, answers with CR", async () => {
    const { client } = await createReceiver();
    assert.equal(client.controlMode, ControlMode.AVRCONTROL);
    assert.equal(client.params.port, 23);
    assert.equal(client.params.command_separator, "\r\n");
    assert.equal(client.params.response_separator, "\r");
    assert.ok(client.defaultInputs.some((input) => input.inputID === "SAT/CBL"));
  });

  it("logs a failed connection attempt at startup only in the debug log", async () => {
    const { debug } = await createReceiver();
    assert.ok(debug.some((line) => /^Error connecting client 'Receiver' at 127\.0\.0\.1:23 -/.test(line)));
  });
});

describe("AVR Control: power", () => {
  it("reads on and standby", async () => {
    const on = await createReceiver({ "PW?": "PWON" });
    assert.equal(await on.client.getPower(), true);
    const standby = await createReceiver({ "PW?": "PWSTANDBY" });
    assert.equal(await standby.client.getPower(), false);
    assert.deepEqual(on.sent, ["PW?"]);
  });

  it("switches on and to standby", async () => {
    const { client, sent } = await createReceiver({ PWON: "PWON", PWSTANDBY: "PWSTANDBY" });
    assert.equal(await client.setPower(true), true);
    assert.equal(await client.setPower(false), false);
    assert.deepEqual(sent, ["PWON", "PWSTANDBY"]);
  });

  it("an unknown power state is an invalid response", async () => {
    const { client } = await createReceiver({ "PW?": "PWMAYBE" });
    await assert.rejects(client.getPower(), InvalidResponseException);
  });

  it("other errors while switching are passed on without asking for the state", async () => {
    const { client, sent } = await createReceiver();
    client.sendCommand = async (command, mode) => {
      sent.push(`${command.SET?.COMMAND ?? command.GET.COMMAND}:${mode}`);
      throw new CommandFailedException("PW");
    };
    await assert.rejects(client.setPower(true), CommandFailedException);
    assert.equal(sent.length, 1);
  });
});

describe("AVR Control: mute and volume", () => {
  it("reads and sets mute", async () => {
    const { client, sent } = await createReceiver({ "MU?": "MUOFF", MUON: "MUON", MUOFF: "MUOFF" });
    assert.equal(await client.getMute(), false);
    assert.equal(await client.setMute(true), true);
    assert.equal(await client.setMute(false), false);
    assert.deepEqual(sent, ["MU?", "MUON", "MUOFF"]);
  });

  it("reads the volume, half steps (MV455) are rounded down, the maximum line (MVMAX) is ignored", async () => {
    const { client } = await createReceiver({ "MV?": ["MV455", "MVMAX 70"] });
    assert.equal(await client.getVolume(), 45);
  });

  it("sets the volume with two digits; 100 becomes 99", async () => {
    const { client, sent } = await createReceiver({ MV05: "MV05", MV45: "MV45", MV99: "MV99" });
    assert.equal(await client.setVolume(5), 5);
    assert.equal(await client.setVolume(45), 45);
    assert.equal(await client.setVolume(100), 99);
    assert.deepEqual(sent, ["MV05", "MV45", "MV99"]);
  });

  it("refuses a volume outside 0 to 100", async () => {
    const { client, sent } = await createReceiver();
    await assert.rejects(client.setVolume(-1), /between 0 and 100/);
    await assert.rejects(client.setVolume(101), /between 0 and 100/);
    assert.deepEqual(sent, []);
  });

  it("volume up/down sends one step per unit (no answer expected)", async () => {
    const { client, sent } = await createReceiver();
    await client.setVolumeUp(3);
    await client.setVolumeDown(2);
    assert.deepEqual(sent, ["MVUP", "MVUP", "MVUP", "MVDOWN", "MVDOWN"]);
  });

  it("refuses a step outside 1 to 10", async () => {
    const { client, sent } = await createReceiver();
    await assert.rejects(client.setVolumeUp(0), /between 1 and 10/);
    await assert.rejects(client.setVolumeUp(11), /between 1 and 10/);
    await assert.rejects(client.setVolumeDown(0), /between 1 and 10/);
    await assert.rejects(client.setVolumeDown(11), /between 1 and 10/);
    assert.deepEqual(sent, []);
  });
});

describe("AVR Control: inputs", () => {
  it("reads and selects the input", async () => {
    const { client, sent } = await createReceiver({ "SI?": "SITV", SIBD: "SIBD" });
    assert.equal(await client.getInput(), "TV");
    assert.equal(await client.setInput("BD"), "BD");
    assert.deepEqual(sent, ["SI?", "SIBD"]);
  });

  // codes from Denon's protocol documents
  for (const code of ["SAT/CBL", "USB/IPOD", "NET/USB", "TV/CBL", "V.AUX", "DVR-1", "USB DIRECT", "GAME1", "8K"]) {
    it(`reads and selects ${code}, and notices when the receiver changes to it`, async () => {
      const inputs = [];
      const { client, sent } = await createReceiver({ "SI?": `SI${code}`, [`SI${code}`]: `SI${code}` }, { input: (input) => inputs.push(input) });
      assert.equal(await client.getInput(), code);
      assert.equal(await client.setInput(code), code);
      assert.deepEqual(sent, ["SI?", `SI${code}`]);
      assert.deepEqual(inputs, []);
      client.dataHandler(Buffer.from(`SI${code}\r`));
      assert.deepEqual(inputs, [code]);
    });
  }

  it("an input configured as CBL/SAT selects SAT/CBL", async () => {
    const { client, sent } = await createReceiver({ "SISAT/CBL": "SISAT/CBL" });
    assert.equal(await client.setInput("CBL/SAT"), "SAT/CBL");
    assert.deepEqual(sent, ["SISAT/CBL"]);
  });

  it("can't list the inputs (the default list is used)", async () => {
    const { client } = await createReceiver();
    assert.equal(await client.getInputSources(), undefined);
  });
});

describe("AVR Control: playback is not supported", () => {
  it("reports 'unsupported' and sends nothing", async () => {
    const { client, sent } = await createReceiver();
    assert.equal(await client.getPlaying(), Playing.UNSUPPORTED);
    assert.equal(await client.setPlaying(Playing.PLAY), Playing.UNSUPPORTED);
    await client.setPlayNext();
    await client.setPlayPrevious();
    assert.deepEqual(sent, []);
  });
});

describe("AVR Control: answers and events", () => {
  it("an event that arrives while a command is waiting goes to the update callbacks", async () => {
    const updates = [];
    const { client } = await createReceiver(
      { "MV?": ["MUON", "MV30"] },
      { mute: (mute) => updates.push(["mute", mute]), volume: (volume) => updates.push(["volume", volume]) },
    );
    assert.equal(await client.getVolume(), 30);
    assert.deepEqual(updates, [["mute", true]]);
  });

  it("without callbacks, events are only logged", async () => {
    const { client, debug } = await createReceiver();
    assert.doesNotThrow(() => client.dataHandler(Buffer.from("PWON\rMUOFF\rMV20\rSITV\rZ2ON\r")));
    assert.equal(debug.filter((line) => line.startsWith("Received data event:")).length, 5);
  });

  it("a command without an answer times out", async () => {
    const { client } = await createReceiver();
    await assert.rejects(client.getMute(), ResponseTimeoutException);
  });
});

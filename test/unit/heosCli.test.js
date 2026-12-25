import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

import { CommandFailedException } from "../../dist/denonClient.js";
import { DenonClientHeosCli } from "../../dist/denonClientHeosCli.js";

describe("DenonClientHeosCli.inputPayloadToInputID", () => {
  const toId = (payload) => DenonClientHeosCli.inputPayloadToInputID(JSON.stringify(payload));

  it("maps physical inputs via the media id", () => {
    assert.equal(toId({ sid: 1027, mid: "inputs/aux_in_1" }), "aux_in_1");
  });

  it("maps CDs", () => {
    assert.equal(toId({ sid: 1027, mid: "cd/1234" }), "cd");
  });

  it("maps known HEOS music sources", () => {
    assert.equal(toId({ sid: 4 }), "spotify");
    assert.equal(toId({ sid: 1024 }), "local");
  });

  it("detects AirPlay", () => {
    assert.equal(toId({ sid: 1024, album_id: "1" }), "airplay");
  });

  it("falls back to the source id", () => {
    assert.equal(toId({ sid: 4711 }), "4711");
  });

  it("shows a station with its own stream address (sid 0) as Internet Radio", () => {
    const station = { type: "station", song: "My Station", station: "My Station", album: "", artist: "", image_url: "", album_id: "", mid: "http://stream.example:8700/live", qid: 1, sid: 0 };
    assert.equal(toId(station), "internet_radio");
    assert.ok(DenonClientHeosCli.DISPLAY_ONLY_INPUT_SOURCES.some((input) => input.inputID === "internet_radio"));
    // an address of a known source keeps its source
    assert.equal(toId({ ...station, sid: 3 }), "tunein");
  });

  it("treats a source it can't assign as unknown input instead of an error", () => {
    assert.equal(toId({ mid: "x" }), "");
    assert.equal(toId({ sid: 0, mid: "" }), "");
    assert.equal(toId({ sid: 0, mid: "inputs/aux_in_1" }), "aux_in_1");
  });
});

describe("DenonClientHeosCli response handling", () => {
  const PID = 12345;
  const logs = [];
  let client;
  let written;

  before(() => {
    // Nothing listens on this address, the initial player lookup fails quickly and is only logged.
    client = new DenonClientHeosCli("SERIAL", "Test", "127.0.0.1", 200, 200, (...args) => logs.push(args.join(" ")));
    client.player_id = PID;
  });

  after(() => {
    client.socket = undefined;
  });

  const attachFakeSocket = () => {
    written = [];
    client.socket = { write: (data) => written.push(data), destroy() {} };
  };
  const receive = (data) => client.dataHandler(Buffer.from(data));
  const heos = (obj) => JSON.stringify(obj) + "\r\n";

  it("does not throw on malformed data", () => {
    assert.doesNotThrow(() => receive("this is not json\r\n"));
    assert.doesNotThrow(() => receive(heos({ foo: "bar" })));
    assert.doesNotThrow(() => receive(heos({ heos: { command: "event/player_state_changed", message: `pid=${PID}&state=nonsense` } })));
    assert.doesNotThrow(() => receive(heos({ heos: { command: "event/player_volume_changed", message: `pid=${PID}` } })));
    assert.ok(logs.some((line) => line.includes("Error while processing incoming data")));
  });

  it("resolves a pending command with the matching response", async () => {
    attachFakeSocket();
    const pending = client.sendUnchecked(`player/get_mute?pid=${PID}`, "player/get_mute", /state=(\w+)/);
    receive(heos({ heos: { command: "player/get_mute", result: "success", message: `pid=${PID}&state=on` } }));
    assert.equal(await pending, "on");
    assert.deepEqual(written, [`heos://player/get_mute?pid=${PID}\r\n`]);
  });

  it("handles responses split across several data events", async () => {
    attachFakeSocket();
    const pending = client.sendUnchecked(`player/get_volume?pid=${PID}`, "player/get_volume", /level=(\d+)/);
    const message = heos({ heos: { command: "player/get_volume", result: "success", message: `pid=${PID}&level=27` } });
    receive(message.slice(0, 20));
    receive(message.slice(20));
    assert.equal(await pending, "27");
  });

  it("rejects a pending command immediately on a 'fail' result", async () => {
    attachFakeSocket();
    const pending = client.sendUnchecked(`player/set_mute?pid=${PID}&state=on`, "player/set_mute", /state=(\w+)/);
    receive(heos({ heos: { command: "player/set_mute", result: "fail", message: "eid=2&text=Invalid ID" } }));
    await assert.rejects(pending, CommandFailedException);
  });

  it("handles negative player ids (responses and events)", async () => {
    const NEGATIVE = -1234567890;
    client.player_id = NEGATIVE;
    try {
      attachFakeSocket();
      const pending = client.sendUnchecked(`player/get_volume?pid=${NEGATIVE}`, "player/get_volume", /level=(\d+)/);
      // a response for the player with the positive id must not be taken
      receive(heos({ heos: { command: "player/get_volume", result: "success", message: `pid=1234567890&level=99` } }));
      receive(heos({ heos: { command: "player/get_volume", result: "success", message: `pid=${NEGATIVE}&level=17` } }));
      assert.equal(await pending, "17");

      const volumes = [];
      client.volumeUpdateCallback = (v) => volumes.push(v);
      receive(heos({ heos: { command: "event/player_volume_changed", message: `pid=${NEGATIVE}&level=33&mute=off` } }));
      assert.deepEqual(volumes, [33]);
    } finally {
      client.player_id = PID;
    }
  });

  it("reads the inputs of the player (waits for the result after 'command under process')", async () => {
    attachFakeSocket();
    client.player_name = "Office Speaker";
    const pending = client.getInputSources();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(written, [`heos://browse/browse?sid=${PID}\r\n`]);
    receive(heos({ heos: { command: "browse/browse", result: "success", message: `command under process&sid=${PID}` } }));
    receive(
      heos({
        heos: { command: "browse/browse", result: "success", message: `sid=${PID}&returned=1&count=1` },
        payload: [{ container: "no", mid: "inputs/aux_in_1", type: "station", playable: "yes", name: "Office Speaker - AUX In" }],
      }),
    );
    const inputs = await pending;
    assert.deepEqual(
      inputs.map((input) => [input.inputID, input.displayName]),
      [["aux_in_1", "AUX In"]],
    );
  });

  it("looks up the player id only once for concurrent requests", async () => {
    written = [];
    client.socket = { write: (data) => written.push(data), destroy() {} };
    client.player_id = undefined;
    const first = client.findPlayerId();
    const second = client.findPlayerId();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(written.filter((data) => data.includes("player/get_players")).length, 1);
    receive(heos({ heos: { command: "player/get_players", result: "success", message: "" }, payload: [{ pid: PID, serial: "SERIAL", name: "Test" }] }));
    await Promise.all([first, second]);
    assert.equal(client.player_id, PID);
  });

  it("ignores responses for other players", async () => {
    attachFakeSocket();
    const pending = client.sendUnchecked(`player/get_mute?pid=${PID}`, "player/get_mute", /state=(\w+)/);
    receive(heos({ heos: { command: "player/get_mute", result: "success", message: `pid=999&state=off` } }));
    receive(heos({ heos: { command: "player/get_mute", result: "success", message: `pid=${PID}&state=off` } }));
    assert.equal(await pending, "off");
  });

  it("treats the undocumented play state 'unknown' as stopped (power off)", async () => {
    attachFakeSocket();
    const pending = client.getPower();
    await new Promise((resolve) => setImmediate(resolve));
    receive(heos({ heos: { command: "player/get_play_state", result: "success", message: `pid=${PID}&state=unknown` } }));
    assert.equal(await pending, false);
    assert.deepEqual(written, [`heos://player/get_play_state?pid=${PID}\r\n`]);
  });

  it("still sends 'stop' when switching off", async () => {
    attachFakeSocket();
    const pending = client.setPower(false);
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(written, [`heos://player/set_play_state?pid=${PID}&state=stop\r\n`]);
    receive(heos({ heos: { command: "player/set_play_state", result: "success", message: `pid=${PID}&state=stop` } }));
    assert.equal(await pending, false);
  });

  it("dispatches change events to the update callbacks", () => {
    const updates = [];
    client.volumeUpdateCallback = (v) => updates.push(["volume", v]);
    client.muteUpdateCallback = (m) => updates.push(["mute", m]);
    client.powerUpdateCallback = (p) => updates.push(["power", p]);

    receive(heos({ heos: { command: "event/player_volume_changed", message: `pid=${PID}&level=42&mute=off` } }));
    receive(heos({ heos: { command: "event/player_state_changed", message: `pid=${PID}&state=play` } }));
    receive(heos({ heos: { command: "event/player_state_changed", message: `pid=999&state=pause` } }));
    receive(heos({ heos: { command: "event/player_state_changed", message: `pid=${PID}&state=unknown` } }));

    assert.deepEqual(updates, [
      ["mute", false],
      ["volume", 42],
      ["power", true],
      ["power", false],
    ]);
  });
});

import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";

import { CommandFailedException, Playing } from "../../dist/denonClient.js";
import { DenonClientHeosCli } from "../../dist/denonClientHeosCli.js";

const PID = -555;
const heos = (obj) => JSON.stringify(obj) + "\r\n";

// "now playing" payloads as reported by real devices
const RADIO = { type: "station", song: "", station: "RADIO HAMBURG Live", album: "", artist: "", mid: "https://stream.example/live", qid: 1, sid: 3 };
const EMPTY = { type: "station", song: "", station: "", album: "", artist: "", album_id: "1", mid: "1", qid: 1, sid: 4 };
const SPOTIFY = { type: "song", song: "Title", station: "", album: "Album", artist: "Artist", mid: "spotify:track:1", sid: 4 };
const AUX = { type: "station", song: "", station: "", album: "", artist: "", mid: "inputs/aux_in_1", sid: 1027 };

describe("HEOS power on", () => {
  let client;
  let written;
  let infos;
  const powerUpdates = [];

  before(() => {
    client = new DenonClientHeosCli("SERIAL", "Test", "127.0.0.1", 200, 200, () => {}, (power) => powerUpdates.push(power));
    client.player_id = PID;
    client.playVerifyIntervalMs = 5;
  });

  beforeEach(() => {
    infos = [];
    client.setPowerOnFavorite(1, (message) => infos.push(message));
  });

  after(() => {
    client.socket = undefined;
  });

  /**
   * Fake device. `states` is the sequence of answers to get_play_state (the last one repeats).
   */
  const device = ({ states, media = RADIO, setPlay = "success", favorites = [], events = {}, refuse = [] }) => {
    written = [];
    let stateIndex = 0;
    client.socket = {
      destroy() {},
      write: (data) => {
        const command = data.replace("heos://", "").replace("\r\n", "");
        written.push(command);
        const [name] = command.split("?");
        let reply;
        // an event sent right after the command, e.g. { "player/set_play_state": "event/player_state_changed" }
        if (events[name]) {
          setImmediate(() => client.dataHandler(Buffer.from(heos({ heos: { command: events[name], message: `pid=${PID}&state=stop` } }))));
        }
        if (refuse.includes(name)) {
          reply = { heos: { command: name, result: "fail", message: "eid=3&text=Wrong number of arguments" } };
        } else if (name === "browse/browse") {
          reply = { heos: { command: name, result: "success", message: `sid=1028&returned=${favorites.length}&count=${favorites.length}` }, payload: favorites };
        } else if (name === "browse/play_stream") {
          reply = { heos: { command: name, result: "success", message: `command under process&pid=${PID}` } };
        } else if (name === "player/get_play_state") {
          const state = states[Math.min(stateIndex++, states.length - 1)];
          reply = { heos: { command: name, result: "success", message: `pid=${PID}&state=${state}` } };
        } else if (name === "player/get_now_playing_media") {
          reply = { heos: { command: name, result: "success", message: `pid=${PID}` }, payload: media };
        } else if (name === "player/set_play_state") {
          reply =
            setPlay === "success"
              ? { heos: { command: name, result: "success", message: `pid=${PID}&state=${command.match(/state=(\w+)/)[1]}` } }
              : { heos: { command: name, result: "fail", message: "eid=7&text=Command could not be executed" } };
        } else if (name === "browse/play_preset") {
          reply = { heos: { command: name, result: "success", message: `pid=${PID}&preset=${command.match(/preset=(\d+)/)[1]}` } };
        }
        setImmediate(() => reply && client.dataHandler(Buffer.from(heos(reply))));
      },
    };
  };
  const commands = () => written.map((command) => command.split("?")[0]);

  it("does nothing if the speaker is already playing", async () => {
    device({ states: ["play"] });
    assert.equal(await client.setPower(true), true);
    assert.deepEqual(commands(), ["player/get_play_state"]);
  });

  it("resumes a radio station that needs a few seconds to buffer", async () => {
    device({ states: ["stop", "stop", "stop", "stop", "stop", "stop", "stop", "play"], events: { "player/set_play_state": "event/player_state_changed" } });
    assert.equal(await client.setPower(true), true);
    assert.ok(!commands().some((command) => command.startsWith("browse/")), "the device reacted: no restart, no favorite");
    assert.deepEqual(infos, []);
  });

  it("resumes the current media (radio)", async () => {
    device({ states: ["stop", "play"] });
    assert.equal(await client.setPower(true), true);
    assert.deepEqual(commands(), ["player/get_play_state", "player/get_now_playing_media", "player/set_play_state", "player/get_play_state"]);
    assert.deepEqual(infos, []);
  });

  it("resumes a physical input", async () => {
    device({ states: ["pause", "play"], media: AUX });
    assert.equal(await client.setPower(true), true);
    assert.ok(!commands().includes("browse/play_preset"));
  });

  it("starts the favorite if there is no source (state unknown)", async () => {
    device({ states: ["unknown", "play"] });
    powerUpdates.length = 0;
    assert.equal(await client.setPower(true), true);
    assert.deepEqual(commands(), ["player/get_play_state", "browse/play_preset", "player/get_play_state"]);
    assert.deepEqual(infos, ["Nothing to resume, starting HEOS favorite 1."]);
    assert.deepEqual(powerUpdates, [true]);
  });

  it("starts the favorite if the current media is empty (Denon Home Amp after a streaming session)", async () => {
    device({ states: ["pause", "play"], media: EMPTY });
    assert.equal(await client.setPower(true), true);
    assert.deepEqual(commands(), ["player/get_play_state", "player/get_now_playing_media", "browse/play_preset", "player/get_play_state"]);
    assert.deepEqual(infos, ["Nothing to resume (no current media), starting HEOS favorite 1."]);
  });

  it("starts the favorite if play is accepted but playback doesn't start", async () => {
    // reacts, but stays paused until the favorite plays
    device({ states: [...Array(9).fill("pause"), "play"], media: SPOTIFY, events: { "player/set_play_state": "event/player_now_playing_changed" } });
    assert.equal(await client.setPower(true), true);
    assert.deepEqual(commands(), [
      "player/get_play_state",
      "player/get_now_playing_media",
      "player/set_play_state",
      // waits up to 8 s (radio streams need time to buffer)
      ...Array(8).fill("player/get_play_state"),
      "browse/play_preset",
      "player/get_play_state",
    ]);
    assert.deepEqual(infos, ["Playback did not start, starting HEOS favorite 1."]);
  });

  describe("the device confirms play, but doesn't react (Denon Home Amp after standby)", () => {
    const OWN_STATION = { type: "station", song: "My Station", station: "My Station", album: "", artist: "", mid: "http://stream.example:8700/live?a=1&b=$&", qid: 1, sid: 0 };
    const noReaction = Array(5).fill("stop"); // before, three checks, before the restart

    it("starts the last station again by its address, unchanged", async () => {
      device({ states: [...noReaction, "stop", "unknown", "play"], media: OWN_STATION, favorites: [{ name: "Other Station", mid: "s1" }] });
      assert.equal(await client.setPower(true), true);
      assert.ok(written.includes(`browse/play_stream?pid=${PID}&url=${OWN_STATION.mid}`));
      assert.ok(!commands().includes("browse/play_preset"));
      assert.deepEqual(infos, ['The device did not react to "play", starting the last station again (My Station).']);
    });

    it("a station that is a HEOS favorite is started as favorite", async () => {
      device({ states: [...noReaction, "play"], favorites: [{ name: "Other Station", mid: "s1" }, { name: "RADIO HAMBURG Live", mid: "s2" }] });
      assert.equal(await client.setPower(true), true);
      assert.deepEqual(written.filter((command) => command.startsWith("browse/play")), [`browse/play_preset?pid=${PID}&preset=2`]);
    });

    it("uses the address if the favorites can't be read", async () => {
      device({ states: [...noReaction, "play"], media: OWN_STATION, refuse: ["browse/browse"] });
      assert.equal(await client.setPower(true), true);
      assert.ok(commands().includes("browse/play_stream"));
    });

    it("other sources get a second play", async () => {
      device({ states: [...noReaction, "play"], media: SPOTIFY });
      assert.equal(await client.setPower(true), true);
      assert.equal(commands().filter((command) => command === "player/set_play_state").length, 2);
      assert.ok(!commands().some((command) => command.startsWith("browse/")));
      assert.deepEqual(infos, ['The device did not react to "play", trying again.']);
    });

    it("waits up to 25 seconds for a slow station if the device reacts to the restart", async () => {
      const slow = { media: OWN_STATION, favorites: [{ name: "My Station", mid: OWN_STATION.mid }], events: { "browse/play_preset": "event/player_state_changed" } };
      device({ states: [...noReaction, ...Array(17).fill("stop"), "play"], ...slow });
      assert.equal(await client.setPower(true), true);
      assert.equal(commands().filter((command) => command === "browse/play_preset").length, 1, "the station isn't interrupted");

      device({ states: [...noReaction, ...Array(25).fill("stop"), "play"], ...slow });
      client.setPowerOnFavorite(4, (message) => infos.push(message));
      assert.equal(await client.setPower(true), true);
      assert.equal(written.at(-2), `browse/play_preset?pid=${PID}&preset=4`, "the favorite after that");
    });

    it("starts the power on favorite if that doesn't help either", async () => {
      device({ states: [...noReaction, ...Array(5).fill("stop"), "play"], media: OWN_STATION });
      assert.equal(await client.setPower(true), true);
      assert.equal(commands().at(-2), "browse/play_preset");
      assert.equal(infos.at(-1), "Playback did not start, starting HEOS favorite 1.");
    });

    it("starts the power on favorite if the device refuses the station", async () => {
      device({ states: [...noReaction, "play"], media: OWN_STATION, refuse: ["browse/play_stream"] });
      assert.equal(await client.setPower(true), true);
      assert.equal(commands().at(-2), "browse/play_preset");
    });
  });

  it("starts the configured favorite if the speaker refuses to play", async () => {
    client.setPowerOnFavorite(3, (message) => infos.push(message));
    device({ states: ["stop", "play"], setPlay: "fail" });
    assert.equal(await client.setPower(true), true);
    assert.equal(written.filter((c) => c.startsWith("browse/play_preset")).at(-1), `browse/play_preset?pid=${PID}&preset=3`);
    assert.deepEqual(infos, ["The speaker refused to resume playback, starting HEOS favorite 3."]);
  });

  it("with the fallback disabled: only resumes and reports refusals", async () => {
    client.setPowerOnFavorite(0);
    device({ states: ["pause"], media: EMPTY });
    assert.equal(await client.setPower(true), true);
    assert.deepEqual(commands(), ["player/get_play_state", "player/set_play_state"]);

    device({ states: ["stop"], setPlay: "fail" });
    await assert.rejects(client.setPower(true), CommandFailedException);
    assert.ok(!commands().includes("browse/play_preset"));
  });

  it("starts the favorite a second time if it doesn't play (device idle for days, seen on a Denon Home Amp)", async () => {
    // unknown → favorite → 8 checks without playback → favorite again → plays
    device({ states: ["unknown", ...Array(8).fill("unknown"), "play"] });
    assert.equal(await client.setPower(true), true);
    assert.equal(commands().filter((c) => c === "browse/play_preset").length, 2);
    assert.deepEqual(infos, ["Nothing to resume, starting HEOS favorite 1.", "HEOS favorite 1 did not start, trying again."]);
  });

  it("reports power off if the favorite doesn't start at all", async () => {
    device({ states: ["unknown"] }); // never plays
    powerUpdates.length = 0;
    assert.equal(await client.setPower(true), false);
    assert.equal(commands().filter((c) => c === "browse/play_preset").length, 2);
    assert.deepEqual(infos, [
      "Nothing to resume, starting HEOS favorite 1.",
      "HEOS favorite 1 did not start, trying again.",
      "HEOS favorite 1 did not start. Check that it plays in the HEOS app.",
    ]);
    assert.deepEqual(powerUpdates, [false]);
  });

  it("switching off, pausing or choosing an input while waiting: nothing is started afterwards", async () => {
    for (const interrupt of [() => client.setPower(false), () => client.setPlaying(Playing.PAUSE), () => client.cancelResume()]) {
      device({ states: ["stop"], events: { "player/set_play_state": "event/player_state_changed" } });
      powerUpdates.length = 0;
      const on = client.setPower(true);
      await new Promise((resolve) => setTimeout(resolve, 25));
      await interrupt();
      assert.equal(await on, false);
      await new Promise((resolve) => setTimeout(resolve, 60));
      assert.ok(!commands().some((command) => command.startsWith("browse/")));
      assert.deepEqual(infos, []);
      assert.ok(!powerUpdates.includes(true));
    }
  });

  it("a slow power on favorite isn't interrupted while the device is loading it", async () => {
    device({ states: ["unknown", ...Array(17).fill("unknown"), "play"], events: { "browse/play_preset": "event/player_state_changed" } });
    assert.equal(await client.setPower(true), true);
    assert.equal(commands().filter((command) => command === "browse/play_preset").length, 1);
  });

  it("switching off still sends stop", async () => {
    device({ states: ["play"] });
    powerUpdates.length = 0;
    assert.equal(await client.setPower(false), false);
    assert.deepEqual(written, [`player/set_play_state?pid=${PID}&state=stop`]);
    assert.deepEqual(powerUpdates, [false]);
  });
});

describe("HEOS power on with Quick Select", () => {
  it("starts the Quick Select slot instead of the favorite", async () => {
    const infos = [];
    const client = new DenonClientHeosCli("SERIAL", "Test", "127.0.0.1", 200, 200, () => {});
    client.player_id = PID;
    client.setPowerOnFavorite(1, (message) => infos.push(message));
    client.setPowerOnQuickSelect(2);
    client.playVerifyIntervalMs = 5;
    let playStateQueries = 0;
    const written = [];
    client.socket = {
      write: (data) => {
        const command = data.replace("heos://", "").replace("\r\n", "");
        written.push(command);
        const [name] = command.split("?");
        const state = name === "player/get_play_state" && (playStateQueries++ === 0 ? "unknown" : "play");
        const reply =
          name === "player/get_play_state"
            ? { heos: { command: name, result: "success", message: `pid=${PID}&state=${state}` } }
            : { heos: { command: name, result: "success", message: `pid=${PID}&id=${command.match(/id=(\d+)/)?.[1]}` } };
        setImmediate(() => client.dataHandler(Buffer.from(heos(reply))));
        return true;
      },
      destroy() {},
    };
    assert.equal(await client.setPower(true), true);
    assert.ok(written.includes(`player/play_quickselect?pid=${PID}&id=2`));
    assert.deepEqual(infos, ["Nothing to resume, starting Quick Select 2."]);
    client.socket = undefined;
  });
});

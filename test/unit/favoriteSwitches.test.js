import { describe, it } from "node:test";
import assert from "node:assert/strict";
const hap = await import("@homebridge/hap-nodejs").catch(() => import("hap-nodejs"));

import { favoriteSwitchesOf } from "../../dist/config.js";
import { FAVORITES_PAGE, favoriteNumber, isOtherStation, isStation, readAllFavorites } from "../../dist/favorites.js";
import { DenonClientHeosCli } from "../../dist/denonClientHeosCli.js";
import { DenonClientHybrid } from "../../dist/denonClientHybrid.js";
import { DenonAudioAccessory } from "../../dist/platformAccessory.js";
import { favoritesToAdd, favoriteSwitchesOf as switchesOnPage, invalidSwitches, isFavorite, quickSelectDevices, slotWithName, suggestedFavoriteName, suggestedName, switchCount, withFavorite, withSwitch } from "../../homebridge-ui/public/quickselects.js";

const C = hap.Characteristic;
const SERIAL = "BLT012345678";
const tick = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));
DenonAudioAccessory.QUICK_SELECT_SETTLE_TIME = 1;
DenonAudioAccessory.NOW_PLAYING_DELAY = 1;
DenonAudioAccessory.FAVORITES_RETRY_DELAY = 5;

const ONE = { mid: "s12345", name: "Radio One" };
const OWN = { mid: "http://stream.example/own", name: "Own Station" };
const plays = (station, playing = true) => ({ playing, ids: [station.mid, "https://server.example/live"], station: station.name });
const SILENT = { playing: false, ids: [] };

describe("Favorite switches: configuration and rules", () => {
  it("belong to the serial number, incomplete and doubled entries are left out", () => {
    const entry = (station, more = {}) => ({ serialNumber: SERIAL, station, stationName: "Radio One", name: " Radio ", ...more });
    const entries = [entry("s1", { serialNumber: " blt012345678 " }), entry("s1"), entry(" "), entry(5), entry("s2", { serialNumber: "OTHER" }), { station: "s3" }, null, entry("s4", { stationName: 1, name: undefined })];
    assert.deepEqual(favoriteSwitchesOf(entries, SERIAL), [
      { station: { mid: "s1", name: "Radio One" }, name: "Radio" },
      { station: { mid: "s4", name: "" }, name: "" },
    ]);
    assert.deepEqual(favoriteSwitchesOf(undefined, SERIAL), []);
  });

  it("finds the favorite by its station wherever it is in the list, never another one", () => {
    assert.equal(favoriteNumber([OWN, ONE], ONE), 2);
    assert.equal(favoriteNumber([ONE, OWN], ONE), 1);
    assert.equal(favoriteNumber([{ mid: "s1", name: "Radio One" }, ONE], ONE), 2, "the id comes before the name");
    assert.equal(favoriteNumber([OWN, { mid: "http://stream.example/moved", name: "radio one" }], ONE), 2, "new address, same name");
    assert.equal(favoriteNumber([{ mid: "s1", name: "Radio One" }, { mid: "s2", name: "Radio One" }], ONE), 0, "not clear which one");
    assert.equal(favoriteNumber([OWN], ONE), 0);
    assert.equal(favoriteNumber([{ mid: "", name: "" }], { mid: "s9", name: "" }), 0);
  });

  it("recognises the station that is playing", () => {
    assert.ok(isStation(ONE, { playing: true, ids: ["s12345", "https://server.example/live"], station: "Radio One Live" }));
    assert.ok(isStation(OWN, { playing: true, ids: ["1", OWN.mid] }));
    assert.ok(isStation(OWN, { playing: true, ids: ["1", "http://other.example"], station: "own station" }));
    assert.ok(!isStation(ONE, { playing: true, ids: ["s999", "https://server.example/live"], station: "Radio One" }), "another station with the same name");
    assert.ok(!isStation({ mid: "s1", name: "" }, { playing: true, ids: [], station: undefined }));
  });

  it("tells when surely another station plays", () => {
    assert.ok(!isOtherStation(ONE, plays(ONE), [ONE, OWN]));
    assert.ok(isOtherStation(ONE, plays(OWN), [ONE, OWN]), "another favorite");
    assert.ok(isOtherStation(ONE, { playing: true, ids: ["s999"] }, [ONE]), "another TuneIn id");
    assert.ok(!isOtherStation(OWN, { playing: true, ids: ["x"], station: "Something" }, [ONE, OWN]), "not known");
  });

  it("reads a long list page by page, also from devices that don't know pages", async () => {
    const all = Array.from({ length: 120 }, (_, index) => ({ mid: `s${index}`, name: `Radio ${index}` }));
    const ranges = [];
    const paged = async (range = `0,${FAVORITES_PAGE - 1}`) => {
      ranges.push(range);
      const [from, to] = range.split(",").map(Number);
      return all.slice(from, to + 1);
    };
    assert.deepEqual(await readAllFavorites(paged), all);
    assert.deepEqual(ranges, ["0,49", "50,99", "100,149"]);
    assert.equal((await readAllFavorites(async () => all.slice(0, 60))).length, 60, "same entries again");
    assert.equal((await readAllFavorites(async (range) => (range ? Promise.reject(new Error("no ranges")) : all))).length, 120);
    assert.deepEqual(await readAllFavorites(async () => undefined), []);
  });
});

/** Accessory with switches for two favorites and Quick Select 1, and a fake device. */
function createAccessory(config = {}) {
  const logs = { warn: [], info: [], error: [] };
  const log = { debug() {}, success() {}, log() {}, info: (m) => logs.info.push(m), warn: (m) => logs.warn.push(m), error: (m) => logs.error.push(m) };
  const accessory = new hap.Accessory("Kitchen", hap.uuid.generate(`favorites-${Math.random()}`));
  const calls = [];
  const device = { favorites: [OWN, ONE], now: SILENT, start: async () => true, readFavorites: async () => device.favorites };
  const fake = {
    startQuickSelect: async (slot) => (calls.push(["slot", slot]), device.start()),
    startFavorite: async (preset) => (calls.push(["favorite", await preset()]), device.start()),
    getFavoriteStations: () => device.readFavorites(),
    getNowPlaying: async () => device.now,
    getSourceKey: async () => `station:${device.now.station}`,
    getPower: async () => device.now.playing,
    setPower: async (power) => (calls.push(["power", power]), (device.now = SILENT), power),
    getQuickSelects: async () => ["Radio One"],
  };
  const handler = new DenonAudioAccessory(
    { api: { hap }, Service: hap.Service, Characteristic: C },
    accessory,
    {
      name: "Kitchen",
      serialNumber: SERIAL,
      ip: "127.0.0.1",
      controlProtocol: "HEOSCLI",
      quickSelectSwitches: [{ slot: 1, name: "Quick Kitchen" }],
      favoriteSwitches: [{ station: ONE, name: "Radio One Kitchen" }, { station: OWN, name: "" }],
      ...config,
    },
    log,
  );
  handler.denonClient = fake;
  const switches = accessory.services.filter((service) => service.UUID === hap.Service.Switch.UUID);
  const on = () => switches.map((service) => service.getCharacteristic(C.On).value);
  const set = async (index, value) => {
    await switches[index].getCharacteristic(C.On).handleSetRequest(value);
    await tick();
  };
  /** The device reports a change. */
  const report = async (now) => {
    device.now = now;
    handler.callbackInput("tunein");
    handler.callbackActive(now.playing);
    await tick();
  };
  return { handler, switches, calls, device, logs, on, set, report };
}
const [QUICK, RADIO_ONE, OWN_STATION] = [0, 1, 2];

describe("Favorite switches: Apple Home", () => {
  it("are services of the device next to the Quick Selects, with subtypes that don't change", () => {
    const { switches } = createAccessory();
    assert.deepEqual(switches.map((service) => service.subtype), ["quickselect-1", "favorite-s12345", "favorite-http://stream.example/own"]);
    assert.deepEqual(switches.map((service) => service.getCharacteristic(C.ConfiguredName).value), ["Quick Kitchen", "Radio One Kitchen", "Own Station Kitchen"]);
    const { switches: none, logs } = createAccessory({ controlProtocol: "AVRCONTROL" });
    assert.equal(none.length, 0);
    assert.match(logs.warn.join(), /Favorite switches need the protocol HEOS CLI or Hybrid/);
  });

  it("on plays the station by its current number", async () => {
    const { calls, device, on, set } = createAccessory();
    device.start = async () => ((device.now = plays(ONE)), true);
    await set(RADIO_ONE, true);
    assert.deepEqual(calls, [["favorite", 2]]);
    assert.deepEqual(on(), [false, true, false]);
    await set(RADIO_ONE, false);
    device.favorites = [ONE, OWN]; // sorted differently in the HEOS app
    await set(RADIO_ONE, true);
    assert.deepEqual(calls.slice(1), [["power", false], ["favorite", 1]]);
  });

  it("is on while the device is loading the station, whatever was playing before", async () => {
    const { device, on, set, report } = createAccessory();
    await report(plays(OWN));
    assert.deepEqual(on(), [false, false, true]);
    let finish;
    device.start = () => new Promise((resolve) => (finish = resolve));
    await set(RADIO_ONE, true);
    assert.deepEqual(on(), [false, true, false]);
    device.now = plays(ONE);
    finish(true);
    await tick();
    assert.deepEqual(on(), [false, true, false]);
  });

  it("follows the station when it is started and stopped elsewhere", async () => {
    const { on, report } = createAccessory();
    await report(plays(ONE));
    assert.deepEqual(on(), [false, true, false]);
    await report(plays(OWN));
    assert.deepEqual(on(), [false, false, true]);
    await report(plays(OWN, false));
    assert.deepEqual(on(), [false, false, false]);
    await report({ playing: true, ids: [] }); // e.g. Spotify
    assert.deepEqual(on(), [false, false, false]);
  });

  it("the same station as Quick Select: both are on, off on one switches the device and both off", async () => {
    const { calls, device, on, set } = createAccessory();
    device.start = async () => ((device.now = plays(ONE)), true);
    await set(QUICK, true);
    assert.deepEqual(on(), [true, true, false]);
    await set(RADIO_ONE, false);
    assert.deepEqual(on(), [false, false, false]);
    assert.deepEqual(calls, [["slot", 1], ["power", false]]);
  });

  it("switching a switch off that is already off doesn't stop the music", async () => {
    const { calls, set, report } = createAccessory();
    await report(plays(ONE));
    await set(OWN_STATION, false);
    await set(RADIO_ONE, true);
    assert.deepEqual(calls, []);
  });

  it("a station that is no longer a favorite starts nothing and shows an error", async () => {
    const { calls, device, logs, on, switches } = createAccessory();
    device.favorites = [OWN];
    await assert.rejects(switches[RADIO_ONE].getCharacteristic(C.On).handleSetRequest(true), (status) => status === hap.HAPStatus.RESOURCE_DOES_NOT_EXIST);
    await tick();
    assert.deepEqual(calls, []);
    assert.equal(on()[RADIO_ONE], false);
    assert.match(logs.warn.join(), /"Radio One" is no longer in your HEOS favorites/);
  });

  it("goes off if the favorites can't be read or the station doesn't start", async () => {
    const { device, on, set } = createAccessory();
    device.start = async () => false;
    await set(RADIO_ONE, true);
    assert.equal(on()[RADIO_ONE], false);
    const other = createAccessory();
    other.device.readFavorites = async () => {
      throw new Error("boom");
    };
    await other.set(RADIO_ONE, true);
    assert.equal(other.on()[RADIO_ONE], false);
    assert.deepEqual(other.calls, []);
    assert.equal(other.logs.error.length, 1);
  });

  it("reads the favorites again after a while if that fails at the start", async () => {
    const { handler, device, logs } = createAccessory();
    let attempts = 0;
    device.readFavorites = async () => {
      if (++attempts < 3) throw new Error("timed out");
      return device.favorites;
    };
    await handler.checkPowerOnSource();
    await tick(40);
    assert.equal(attempts, 3);
    assert.equal(logs.warn.length, 1, "only one warning");
    assert.match(logs.info.at(-1), /could be read now/);
  });

  it("starts with the list read before if the device doesn't send it", async () => {
    const { handler, calls, device, logs, on, set } = createAccessory();
    await handler.checkPowerOnSource();
    device.readFavorites = async () => {
      throw new Error("timed out");
    };
    device.start = async () => ((device.now = plays(ONE)), true);
    await set(RADIO_ONE, true);
    assert.deepEqual(calls, [["favorite", 2]]);
    assert.equal(on()[RADIO_ONE], true);
    assert.match(logs.info.at(-1), /Using the list read before/);
  });

  it("stops another station that was started because the old list no longer fits", async () => {
    const { handler, calls, device, logs, on, set } = createAccessory();
    await handler.checkPowerOnSource();
    device.readFavorites = async () => {
      throw new Error("timed out");
    };
    device.start = async () => ((device.now = plays(OWN)), true);
    await set(RADIO_ONE, true);
    assert.deepEqual(calls, [["favorite", 2], ["power", false]]);
    assert.deepEqual(on(), [false, false, false]);
    assert.match(logs.warn.at(-1), /has moved in the list/);
  });

  it("a station the device reports differently is still on after its switch was used", async () => {
    const { device, on, set, report } = createAccessory();
    device.start = async () => ((device.now = { playing: true, ids: ["x"], station: "Something" }), true);
    await set(RADIO_ONE, true);
    await tick();
    assert.equal(on()[RADIO_ONE], true);
    await report({ playing: true, ids: ["y"], station: "Other" });
    assert.equal(on()[RADIO_ONE], false);
  });

  it("the check at the start warns about missing favorites and shows what is playing", async () => {
    const { handler, device, logs, on } = createAccessory();
    device.favorites = [ONE];
    device.now = plays(ONE);
    await handler.checkPowerOnSource();
    await tick();
    assert.match(logs.warn.join(), /"Own Station" has a switch in Apple Home, but is no longer/);
    assert.equal(on()[RADIO_ONE], true);
    device.readFavorites = () => Promise.reject(new Error("User not logged in"));
    await handler.checkPowerOnSource();
    assert.match(logs.warn.at(-1), /signed in to the account in the HEOS app/);
  });
});

describe("Favorite switches: HEOS CLI and Hybrid", () => {
  function heosClient(answers) {
    const client = new DenonClientHeosCli(SERIAL, "Kitchen", "127.0.0.1", 200, 200, () => {});
    client.playVerifyIntervalMs = 1;
    client.signInIntervalMs = 1;
    const infos = [];
    client.setPowerOnFavorite(1, (message) => infos.push(message));
    const sent = [];
    const P = DenonClientHeosCli.PROTOCOL;
    client.sendCommand = async (command, _mode, { value } = {}) => {
      if (command === P.PLAY_PRESET) sent.push(`preset ${value}`);
      if (command === P.ACCOUNT) return answers.account?.() ?? "signed_in";
      return command === P.PLAY_STATE ? (value ?? answers.state()) : command === P.INPUT ? JSON.stringify(answers.media) : JSON.stringify(answers.favorites ?? []);
    };
    return { client, sent, infos };
  }

  it("waits until the device is signed in again", async () => {
    const accounts = ["signed_out", "signed_out", "signed_in"];
    const { client, sent, infos } = heosClient({ state: () => (sent.length > 0 ? "play" : "stop"), account: () => (accounts.length > 1 ? accounts.shift() : accounts[0]) });
    assert.equal(await client.startFavorite(async () => 3, "Radio"), true);
    assert.deepEqual(sent, ["preset 3"]);
    assert.match(infos.join(), /not signed in to the HEOS account at the moment/);
  });

  it("starts nothing if the device stays signed out, and tells why", async () => {
    const { client, sent, infos } = heosClient({ state: () => "stop", account: () => "signed_out" });
    assert.equal(await client.startFavorite(async () => 3, "Radio"), false);
    assert.deepEqual(sent, []);
    assert.match(infos.at(-1), /still not signed in/);
  });

  it("tries again if the sign-in got lost while starting, but not for other reasons", async () => {
    const accounts = ["signed_in", "signed_out", "signed_out", "signed_in"];
    const lost = heosClient({ state: () => (lost.sent.length > 2 ? "play" : "stop"), account: () => (accounts.length > 1 ? accounts.shift() : accounts[0]) });
    assert.equal(await lost.client.startFavorite(async () => 3, "Radio"), true);
    assert.equal(lost.sent.length, 3);
    const other = heosClient({ state: () => "stop" });
    assert.equal(await other.client.startFavorite(async () => 3, "Radio"), false);
    assert.equal(other.sent.length, 2);
  });

  it("switching off while waiting for the sign-in cancels the start", async () => {
    const { client, sent } = heosClient({ state: () => "stop", account: () => "signed_out" });
    client.signInIntervalMs = 5;
    const starting = client.startFavorite(async () => 3, "Radio");
    await tick(8);
    client.cancelResume();
    assert.equal(await starting, false);
    assert.deepEqual(sent, []);
  });

  it("never writes the user name of the account to the debug log", async () => {
    const lines = [];
    const client = new DenonClientHeosCli(SERIAL, "Kitchen", "127.0.0.1", 200, 200, (...parts) => lines.push(parts.join(" ")));
    let answer;
    client.responseCallback = { command: "system/check_account", expectedResponse: /^(signed_in|signed_out)/, callback: (value) => (answer = value), reject() {} };
    client.responseRouter('{"heos": {"command": "system/check_account", "result": "success", "message": "signed_in&un=user@example.com"}}');
    assert.equal(answer, "signed_in");
    assert.match(lines.join(), /un=\*\*\*/);
    assert.doesNotMatch(lines.join(), /example\.com/);
  });

  it("starts the favorite, unless something else was chosen while it was looked up", async () => {
    const states = ["stop", "unknown", "play"];
    const { client, sent } = heosClient({ state: () => (states.length > 1 ? states.shift() : states[0]) });
    assert.equal(await client.startFavorite(async () => 3, "Radio"), true);
    assert.deepEqual(sent, ["preset 3"]);
    assert.equal(await client.startFavorite(async () => (client.cancelResume(), 3), "Radio"), false);
    assert.equal(sent.length, 1);
  });

  it("reads the station with its ids; music services are no station", async () => {
    const media = { type: "station", station: "Radio One", song: "Song", album_id: "s12345", mid: "https://server.example/live", sid: 3 };
    const answers = { state: () => "play", media, favorites: [{ mid: "s12345", name: " Radio One " }] };
    const { client } = heosClient(answers);
    assert.deepEqual(await client.getNowPlaying(), { playing: true, ids: ["s12345", "https://server.example/live"], station: "Radio One" });
    assert.deepEqual(await client.getFavoriteStations(), [ONE]);
    answers.media = { type: "station", station: "Song", mid: "spotify:track:1", sid: 4 };
    assert.deepEqual(await client.getNowPlaying(), { playing: true, ids: [] });
  });

  it("tells about changes of this player", () => {
    const { client } = heosClient({});
    client.player_id = 5;
    let changes = 0;
    client.setPlaybackListener(() => changes++);
    const event = (command, message) => client.genericResponseHandler({ heos: { command, message } });
    event("event/player_state_changed", "pid=5&state=play");
    event("event/player_state_changed", "pid=6&state=play");
    event("event/player_queue_changed", "pid=5");
    event("event/player_now_playing_changed", "pid=5");
    assert.equal(changes, 2);
  });

  function createHybrid(start = async () => true, input = "TV") {
    const hybrid = new DenonClientHybrid(SERIAL, "Receiver", "127.0.0.1", 200, 200, () => {}, () => {}, undefined, undefined, () => {});
    hybrid.resumeDelayMs = 5;
    const state = { cancelled: 0, input };
    hybrid.clientAvrControl = { getPower: async () => false, setPower: async (on) => (hybrid.onAvrInputChanged(input), on), getInput: async () => state.input };
    hybrid.clientHeosCli = { cancelResume: () => state.cancelled++, startFavorite: () => start(hybrid), startQuickSelect: () => start(hybrid), getInput: async () => "tunein", getNowPlaying: async () => plays(ONE) };
    return { hybrid, state };
  }

  it("a receiver that reports its old input while waking up doesn't cancel the start, another input does", async () => {
    assert.equal(await createHybrid().hybrid.startFavorite(async () => 1, "Radio"), true);
    assert.equal(await createHybrid(async (hybrid) => (hybrid.onAvrInputChanged("TV"), true)).hybrid.startFavorite(async () => 1, "Radio"), true);
    assert.equal(await createHybrid(async (hybrid) => (hybrid.onAvrInputChanged("BD"), true)).hybrid.startFavorite(async () => 1, "Radio"), false);
    assert.equal(await createHybrid(async () => false).hybrid.startQuickSelect(1), false, "the old input isn't taken for the one of the slot");
  });

  it("plays nothing while the receiver is on another input", async () => {
    const { hybrid, state } = createHybrid();
    assert.deepEqual(await hybrid.getNowPlaying(), SILENT);
    state.input = "NET";
    assert.deepEqual(await hybrid.getNowPlaying(), plays(ONE));
  });
});

describe("Favorite switches: settings page", () => {
  it("adds, renames and removes the switch of a station, other entries stay", () => {
    let config = withSwitch({}, SERIAL, 1, "Radio One Kitchen");
    config = withFavorite(config, SERIAL, ONE, "Radio");
    config = withFavorite(config, "OTHER", ONE, "Radio Bath");
    assert.deepEqual(switchesOnPage(config, " blt012345678 "), [{ serialNumber: SERIAL, station: "s12345", stationName: "Radio One", name: "Radio" }]);
    config = withFavorite(config, SERIAL, { mid: ONE.mid }, "News");
    assert.deepEqual(switchesOnPage(config, SERIAL), [{ serialNumber: SERIAL, station: "s12345", stationName: "Radio One", name: "News" }]);
    assert.equal(switchCount(config), 3);
    config = withFavorite(config, SERIAL, ONE, undefined);
    assert.deepEqual(config.favoriteSwitches.map((entry) => entry.name), ["Radio Bath"]);
  });

  it("names are checked and suggested across Quick Selects and favorites", () => {
    let config = withSwitch({}, SERIAL, 1, "Radio One Kitchen");
    assert.equal(suggestedFavoriteName({}, "Kitchen Speaker", "Radio One", "Favorite"), "Radio One Kitchen");
    assert.equal(suggestedFavoriteName(config, "Kitchen Speaker", "Radio One", "Favorite"), "Radio One Favorite Kitchen");
    config = withFavorite(config, SERIAL, ONE, "Radio One Favorite Kitchen");
    assert.equal(suggestedFavoriteName(config, "Kitchen", "Radio One", "Favorite"), "Radio One 2 Kitchen");
    assert.equal(suggestedName(config, "Kitchen", 2, [{ slot: 2, name: "Radio One Favorite" }]), "Radio One Favorite 2 Kitchen");
    assert.deepEqual(invalidSwitches(config), []);
    assert.equal(invalidSwitches(withFavorite(config, SERIAL, OWN, "radio one kitchen")).length, 2);
  });

  it("offers the favorites that have no switch yet, filtered by the search", () => {
    const config = withFavorite({}, SERIAL, ONE, "Radio");
    const favorites = [ONE, OWN, { mid: "s3", name: "Radio Three" }];
    assert.deepEqual(favoritesToAdd(config, SERIAL, favorites), favorites.slice(1));
    assert.deepEqual(favoritesToAdd(config, "OTHER", favorites, " RADIO "), [ONE, favorites[2]]);
  });

  it("recognises missing favorites like the plugin, and names shared with a Quick Select", () => {
    const lists = [[ONE], [OWN], [], [{ mid: "s1", name: "radio one" }], [{ mid: "s1", name: "Radio One" }, { mid: "s2", name: "Radio One" }]];
    for (const list of lists) assert.equal(isFavorite({ station: ONE.mid, stationName: ONE.name }, list), favoriteNumber(list, ONE) > 0);
    assert.equal(slotWithName([{ slot: 2, name: "Radio One " }], "radio one"), 2);
    assert.equal(slotWithName([{ slot: 2, name: "" }], ""), undefined);
  });

  it("lists devices that only have favorite switches left", () => {
    const config = withFavorite({}, SERIAL, ONE, "Radio");
    assert.deepEqual(quickSelectDevices(config, [], true).map((row) => [row.serialNumber, row.status]), [[SERIAL, "unused"]]);
  });
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";

import { Playing } from "../../dist/denonClient.js";
import { DenonClientHybrid } from "../../dist/denonClientHybrid.js";

// HEOS input ids of a Marantz Cinema 60 (browse/browse?sid=<pid>)
const CINEMA_60_INPUTS = ["bluray", "game", "aux1", "aux2"];

/** Hybrid client without network connections, only the input mapping. */
function hybridWithoutConnections(knownInputIds, heosInput = "spotify") {
  const reported = [];
  const hybrid = Object.create(DenonClientHybrid.prototype);
  Object.assign(hybrid, {
    knownInputIds,
    debugLog: () => {},
    inputUpdateCallback: (input) => reported.push(input),
    clientHeosCli: { cancelResume: () => {},
      getInput: async () => heosInput },
  });
  return { hybrid, reported };
}

describe("Hybrid: input changed on the receiver (AVR Control SI…)", () => {
  it("maps AVR Control input codes to the HEOS input ids of the device", () => {
    assert.equal(
      DenonClientHybrid.heosInputFromAvrInput("AUX1", CINEMA_60_INPUTS),
      "aux1",
    );
    assert.equal(
      DenonClientHybrid.heosInputFromAvrInput("BD", CINEMA_60_INPUTS),
      "bluray",
    );
    assert.equal(
      DenonClientHybrid.heosInputFromAvrInput("GAME1", CINEMA_60_INPUTS),
      "game",
    );
    assert.equal(
      DenonClientHybrid.heosInputFromAvrInput("GAME", CINEMA_60_INPUTS),
      "game",
    );
  });

  it("prefers the candidate the device offers", () => {
    assert.equal(
      DenonClientHybrid.heosInputFromAvrInput("TV", ["tv", "optical_in_1"]),
      "tv",
    );
    assert.equal(
      DenonClientHybrid.heosInputFromAvrInput("TV", ["tvaudio", "cd"]),
      "tvaudio",
    );
    assert.equal(
      DenonClientHybrid.heosInputFromAvrInput("CBL/SAT", ["cable_sat"]),
      "cable_sat",
    );
    assert.equal(
      DenonClientHybrid.heosInputFromAvrInput("MPLAY", ["mediaplayer"]),
      "mediaplayer",
    );
  });

  it("uses the first candidate while the input list is unknown", () => {
    assert.equal(DenonClientHybrid.heosInputFromAvrInput("TV", []), "tvaudio");
    assert.equal(DenonClientHybrid.heosInputFromAvrInput("AUX2", []), "aux2");
  });

  it("leaves HEOS music sources and inputs HEOS doesn't offer to HEOS", () => {
    assert.equal(
      DenonClientHybrid.heosInputFromAvrInput("NET", CINEMA_60_INPUTS),
      undefined,
    );
    assert.equal(DenonClientHybrid.heosInputFromAvrInput("BT", []), undefined);
    assert.equal(
      DenonClientHybrid.heosInputFromAvrInput("PHONO", CINEMA_60_INPUTS),
      undefined,
    );
  });

  it("reports a mapped input directly", () => {
    const { hybrid, reported } = hybridWithoutConnections(CINEMA_60_INPUTS);
    hybrid.onAvrInputChanged("GAME1");
    hybrid.onAvrInputChanged("AUX1");
    assert.deepEqual(reported, ["game", "aux1"]);
  });

  it("asks HEOS for the current source of a HEOS music source", async () => {
    const { hybrid, reported } = hybridWithoutConnections(
      CINEMA_60_INPUTS,
      "spotify",
    );
    hybrid.onAvrInputChanged("NET");
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(reported, ["spotify"]);
  });

  it("ignores a failed HEOS query", async () => {
    const { hybrid, reported } = hybridWithoutConnections(CINEMA_60_INPUTS);
    hybrid.clientHeosCli = {
      getInput: async () => Promise.reject(new Error("timeout")),
    };
    hybrid.onAvrInputChanged("NET");
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(reported, []);
  });
});

describe("Hybrid: switching on resumes the music like HEOS CLI", () => {
  function hybrid({ input = "spotify", inputs, avrInput, resumeFails = false, knownInputIds = ["tv", "optical_in_1", "line_in_1"] } = {}) {
    const calls = [];
    // answers to getInput: before switching on, after switching on (default: the same input both times)
    const answers = inputs ? [...inputs] : [input, input];
    const h = Object.create(DenonClientHybrid.prototype);
    Object.assign(h, {
      knownInputIds,
      resumeDelayMs: 0,
      resumeRun: 0,
      debugLog: () => {},
      clientAvrControl: {
        setPower: async (power) => (calls.push(power ? "PWON" : "PWSTANDBY"), power),
        // default: AVR Control doesn't answer, the HEOS check is used
        getInput: async () => {
          if (avrInput instanceof Error || avrInput === undefined) throw avrInput ?? new Error("no answer");
          return avrInput;
        },
      },
      clientHeosCli: {
        getInput: async () => {
          const answer = answers.length > 1 ? answers.shift() : answers[0];
          if (answer instanceof Error) throw answer;
          return answer;
        },
        cancelResume: () => {},
        resumePlayback: async () => {
          calls.push("resume");
          if (resumeFails) throw new Error("timeout");
          return true;
        },
      },
    });
    return { h, calls };
  }

  it("switches on and continues the music (or starts the favorite) if a HEOS music source was last", async () => {
    for (const input of ["spotify", "airplay", "tunein", "1024"]) {
      const { h, calls } = hybrid({ input });
      assert.equal(await h.setPower(true), true);
      assert.deepEqual(calls, ["PWON", "resume"], input);
    }
  });

  it("only switches on if an input was the last source (TV, HDMI, optical …)", async () => {
    for (const input of ["tv", "optical_in_1", "aux1", "hdmi_in_1", "cd"]) {
      const { h, calls } = hybrid({ input });
      assert.equal(await h.setPower(true), true);
      assert.deepEqual(calls, ["PWON"], input);
    }
  });

  it("receiver last used with an input: the source read in standby counts, even if HEOS reports none right after waking up", async () => {
    // Marantz Cinema 60: in standby "inputs/aux1" (Apple TV), right after power on an empty payload ("")
    const { h, calls } = hybrid({ inputs: ["aux1", ""], knownInputIds: ["bluray", "game", "aux1", "aux2"] });
    assert.equal(await h.setPower(true), true);
    assert.deepEqual(calls, ["PWON"]);
  });

  it("no source known before switching on, an input after: only switches on", async () => {
    const { h, calls } = hybrid({ inputs: [new Error("timeout"), "tv"] });
    assert.equal(await h.setPower(true), true);
    assert.deepEqual(calls, ["PWON"]);
  });

  it("nothing known at all (e.g. after a power cut): continues / starts the favorite", async () => {
    const { h, calls } = hybrid({ inputs: ["", ""] });
    assert.equal(await h.setPower(true), true);
    assert.deepEqual(calls, ["PWON", "resume"]);
  });

  it("receiver set to Apple TV with its remote: AVR Control reports the input, HEOS still its last music source", async () => {
    // Marantz Cinema 60: SI? → AUX1, HEOS now playing: TuneIn (stale)
    const { h, calls } = hybrid({ avrInput: "AUX1", input: "tunein", knownInputIds: ["bluray", "game", "aux1", "aux2"] });
    assert.equal(await h.setPower(true), true);
    assert.deepEqual(calls, ["PWON"]);
  });

  it("AVR Control reports HEOS music (NET): continues the music / starts the favorite", async () => {
    for (const avrInput of ["NET", "BT", "USB/IPOD", "NET/USB"]) {
      const { h, calls } = hybrid({ avrInput, input: "tv" });
      assert.equal(await h.setPower(true), true);
      assert.deepEqual(calls, ["PWON", "resume"], avrInput);
    }
  });

  it("AVR Control input codes: inputs vs. HEOS music sources", () => {
    for (const code of ["AUX1", "BD", "GAME1", "TV", "CBL/SAT", "SAT/CBL", "V.AUX", "MPLAY", "PHONO"]) assert.equal(DenonClientHybrid.isHeosMusicSource(code), false, code);
    for (const code of ["NET", "BT", "USB", "SERVER", "IRADIO"]) assert.equal(DenonClientHybrid.isHeosMusicSource(code), true, code);
  });

  it("stays switched on if resuming fails", async () => {
    const { h, calls } = hybrid({ resumeFails: true });
    assert.equal(await h.setPower(true), true);
    assert.deepEqual(calls, ["PWON", "resume"]);
  });

  it("switched off or to another input right after switching on: the music doesn't start", async () => {
    for (const interrupt of [(h) => h.setPower(false), (h) => h.onAvrInputChanged("AUX1")]) {
      const { h, calls } = hybrid({ avrInput: "NET" });
      h.resumeDelayMs = 20;
      let cancelled = 0;
      h.clientHeosCli.cancelResume = () => cancelled++;
      const on = h.setPower(true);
      await new Promise((resolve) => setTimeout(resolve, 5));
      cancelled = 0;
      await interrupt(h);
      await on;
      assert.ok(!calls.includes("resume"));
      assert.equal(cancelled, 1, "also a running attempt of the HEOS client is cancelled");
    }
  });

  describe("switched off while the music is starting", () => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    /** Switches on, and off again while the start of the music is running. */
    async function onAndOff({ wakeUps = 0, ignored = 0, sameTime = false } = {}) {
      const { h, calls } = hybrid({ avrInput: "NET" });
      const reports = [];
      h.powerUpdateCallback = (power) => reports.push(power);
      h.repeatedStopDelayMs = 3;
      h.repeatedStandbyDelayMs = 3;
      let endStart;
      h.clientHeosCli.resumePlayback = () => (calls.push("resume"), new Promise((resolve) => (endStart = resolve)));
      h.clientHeosCli.cancelResume = () => endStart?.(false);
      h.clientHeosCli.setPlaying = async (playing) => (assert.equal(playing, Playing.STOP), calls.push("stop"), playing);
      const setPower = h.clientAvrControl.setPower;
      h.clientAvrControl.setPower = async (power) => {
        const result = await setPower(power);
        if (!power && calls.includes("stop") && ignored-- > 0) {
          throw new Error("response for command 'PWSTANDBY' timed out");
        }
        if (!power && wakeUps-- > 0) {
          // the pending start wakes the device up
          if (sameTime) {
            h.onPowerChanged(true);
          } else {
            setImmediate(() => h.onPowerChanged(true));
          }
        }
        return result;
      };
      const on = h.setPower(true);
      await wait(5);
      await h.setPower(false);
      return { h, on, calls, reports };
    }

    it("a wake-up by the pending start is answered with standby again", async () => {
      const { on, calls, reports } = await onAndOff({ wakeUps: 2 });
      await on;
      await wait(60);
      assert.deepEqual(calls, ["PWON", "resume", "PWSTANDBY", "stop", "PWSTANDBY", "stop", "PWSTANDBY"]);
      assert.deepEqual(reports, [], "the tile stays off");
    });

    it("also if the wake-up arrives together with the answer", async () => {
      const { calls, reports } = await onAndOff({ wakeUps: 2, sameTime: true });
      await wait(60);
      assert.equal(calls.filter((call) => call === "PWSTANDBY").length, 3);
      assert.deepEqual(reports, []);
    });

    it("tries again if the device ignores the standby shortly after waking up", async () => {
      const { calls, reports } = await onAndOff({ wakeUps: 1, ignored: 1 });
      await wait(60);
      assert.deepEqual(calls, ["PWON", "resume", "PWSTANDBY", "stop", "PWSTANDBY", "stop", "PWSTANDBY"]);
      assert.deepEqual(reports, []);
    });

    it("gives up after three times and shows the real state", async () => {
      const { calls, reports } = await onAndOff({ wakeUps: 10 });
      await wait(100);
      assert.equal(calls.filter((call) => call === "PWSTANDBY").length, 4);
      assert.deepEqual(reports, [true]);
    });

    it("switching off a second time in the meantime doesn't end the protection", async () => {
      const { h, calls, reports } = await onAndOff({ wakeUps: 2 });
      await h.setPower(false);
      await wait(60);
      assert.equal(calls.at(-1), "PWSTANDBY");
      assert.deepEqual(reports, []);
    });

    it("switching on again on purpose wins", async () => {
      const { h, calls } = await onAndOff({ wakeUps: 1 });
      await wait(1);
      void h.setPower(true);
      await wait(40);
      assert.equal(calls.filter((call) => call === "PWSTANDBY").length, 1);
    });

    it("later, or if nothing was being started, a device switched on elsewhere stays on", async () => {
      const { h, calls, reports } = await onAndOff();
      h.wakeUpGuard.until = Date.now() - 1;
      h.onPowerChanged(true);
      assert.deepEqual(reports, [true]);

      const plain = hybrid();
      plain.h.powerUpdateCallback = (power) => reports.push(power);
      await plain.h.setPower(false);
      plain.h.onPowerChanged(true);
      await wait(20);
      assert.deepEqual(plain.calls, ["PWSTANDBY"]);
      assert.deepEqual(reports, [true, true]);
      assert.equal(calls.filter((call) => call === "PWSTANDBY").length, 1);
    });
  });

  it("switching off only sends standby", async () => {
    const { h, calls } = hybrid();
    assert.equal(await h.setPower(false), false);
    assert.deepEqual(calls, ["PWSTANDBY"]);
  });

  it("passes favorite and Quick Select on to HEOS", () => {
    const set = [];
    const h = Object.create(DenonClientHybrid.prototype);
    h.clientHeosCli = { setPowerOnFavorite: (p) => set.push(`favorite ${p}`), setPowerOnQuickSelect: (q) => set.push(`quick select ${q}`) };
    h.setPowerOnFavorite(2);
    h.setPowerOnQuickSelect(3);
    assert.deepEqual(set, ["favorite 2", "quick select 3"]);
  });
});

describe("Hybrid: current input shown in the Home app", () => {
  function hybrid({ avrInput, heosInput = "tunein" }) {
    const h = Object.create(DenonClientHybrid.prototype);
    Object.assign(h, {
      knownInputIds: ["bluray", "game", "aux1", "aux2"],
      debugLog: () => {},
      clientAvrControl: {
        getInput: async () => {
          if (avrInput === undefined) throw new Error("no answer");
          return avrInput;
        },
      },
      clientHeosCli: { getInput: async () => heosInput },
    });
    return h;
  }

  it("receiver on Apple TV (set with its remote): shows Apple TV, not the stale HEOS source", async () => {
    assert.equal(await hybrid({ avrInput: "AUX1" }).getInput(), "aux1");
    assert.equal(await hybrid({ avrInput: "BD" }).getInput(), "bluray");
  });

  it("HEOS music on the receiver (NET): shows the exact HEOS source", async () => {
    assert.equal(await hybrid({ avrInput: "NET", heosInput: "tunein" }).getInput(), "tunein");
  });

  it("AVR Control doesn't answer, or an input HEOS doesn't offer: asks HEOS", async () => {
    assert.equal(await hybrid({ avrInput: undefined, heosInput: "aux1" }).getInput(), "aux1");
    assert.equal(await hybrid({ avrInput: "PHONO", heosInput: "spotify" }).getInput(), "spotify");
  });
});

describe("Hybrid: inputs with a slash (SAT/CBL), through the real AVR Control client", () => {
  /** The receiver answers over AVR Control; HEOS keeps reporting its last music source. */
  async function createReceiver(input, power = "ON") {
    const reported = [];
    const hybrid = new DenonClientHybrid("BLT012345678", "Receiver", "127.0.0.1", 200, 100, () => {}, () => {}, undefined, undefined, (id) => reported.push(id));
    await new Promise((resolve) => setTimeout(resolve, 20)); // the connection attempts of the constructor have failed
    hybrid.knownInputIds = ["cable_sat", "bluray"];
    hybrid.resumeDelayMs = 1;
    const avr = hybrid.clientAvrControl;
    const receive = (line) => avr.dataHandler(Buffer.from(`${line}\r`));
    avr.socket = {
      write: (data) => {
        const answer = { "SI?": `SI${input}`, "PW?": `PW${power}`, PWON: "PWON" }[data.trim()];
        if (answer) setImmediate(() => receive(answer));
        return true;
      },
      destroy() {},
    };
    const calls = [];
    const heos = hybrid.clientHeosCli;
    heos.getInput = async () => "tunein";
    heos.resumePlayback = async () => (calls.push("resume"), true);
    heos.cancelResume = () => calls.push("cancel");
    return { hybrid, receive, reported, calls };
  }

  it("shows the receiver's input, not the last music source of HEOS", async () => {
    const { hybrid } = await createReceiver("SAT/CBL");
    assert.equal(await hybrid.getInput(), "cable_sat");
    assert.deepEqual(await hybrid.getNowPlaying(), { playing: false, ids: [] });
  });

  it("follows a change on the receiver and cancels a music start that is still waiting", async () => {
    const { receive, reported, calls } = await createReceiver("NET");
    receive("SISAT/CBL");
    assert.deepEqual(reported, ["cable_sat"]);
    assert.deepEqual(calls, ["cancel"]);
  });

  it("switching on doesn't start music while the receiver is on this input", async () => {
    const { hybrid, calls } = await createReceiver("SAT/CBL", "STANDBY");
    assert.equal(await hybrid.setPower(true), true);
    assert.ok(!calls.includes("resume"));
    const music = await createReceiver("NET/USB", "STANDBY");
    await music.hybrid.setPower(true);
    assert.ok(music.calls.includes("resume"), "a music source: the music continues");
  });
});

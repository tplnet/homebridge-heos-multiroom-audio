import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { ConsoleLogger } from "../../dist/customLogging.js";

/** The filter of the Homebridge UI window "Plugin Logs" up to homebridge-config-ui-x 5.30. */
const shownInPluginLogs = (line, alias) => line.includes(`\x1b[36m[${alias}]`);

/** The source of a coloured line since homebridge-config-ui-x 5.31: white timestamp, then the cyan name. */
const COLOURED_LINE =
  // eslint-disable-next-line no-control-regex
  /^(?:\x1B\[(?:0|39)?m)*(\x1B\[(?:0;)?37m\[[^\x1B]*\]\s*\x1B\[(?:0|39)?m)?\s*(?:\x1B\[(?:0;)?36m\[([^\x1B]*)\]\x1B\[(?:0|39)?m)?/;
const sourceOf = (line) => COLOURED_LINE.exec(line)[2];

function captureConsole(fn) {
  const lines = [];
  const original = console.log;
  console.log = (...args) => lines.push(args.join(" "));
  try {
    fn();
  } finally {
    console.log = original;
  }
  return lines;
}

describe('Homebridge UI "Plugin Logs"', () => {
  it("console log lines carry the prefix the way the Homebridge UI filters them", () => {
    const lines = captureConsole(() =>
      new ConsoleLogger("debug", "HEOS Multiroom-Audio", true).info(
        "[Platform] hello",
      ),
    );
    assert.equal(lines.length, 1);
    assert.ok(
      shownInPluginLogs(lines[0], "HEOS Multiroom-Audio"),
      JSON.stringify(lines[0]),
    );
    assert.equal(sourceOf(lines[0]), "HEOS Multiroom-Audio");
  });

  it("the Homebridge UI recognizes the plugin with and without a timestamp", () => {
    for (const timestamp of [true, false]) {
      const [line] = captureConsole(() => new ConsoleLogger("debug", "HEOS Multiroom-Audio", timestamp).info("hello"));
      assert.equal(sourceOf(line), "HEOS Multiroom-Audio", JSON.stringify(line));
    }
  });

  it("the settings form sets a name (the UI filters by it), in all languages", () => {
    for (const file of [
      "../../config.schema.json",
      "../../schemas/config.schema.de.json",
    ]) {
      const schema = JSON.parse(
        fs.readFileSync(new URL(file, import.meta.url), "utf8"),
      );
      assert.equal(schema.schema.properties.name.type, "string", file);
      assert.equal(
        schema.schema.properties.name.default,
        "HEOS Multiroom-Audio",
        file,
      );
      assert.equal(schema.layout[0], "name", file);
    }
  });
});

/**
 * Logic of the Quick Selects tab on the plugin settings page (no DOM access, also used by the unit tests).
 * The switches are saved in the platform option "quickSelectSwitches", so automatically added devices don't need an entry.
 */
import { isManual, normalizeSerial } from "./overview.js";

const listOf = (config) => (Array.isArray(config.quickSelectSwitches) ? config.quickSelectSwitches : []).filter((entry) => entry && typeof entry === "object");
const isSame = (entry, serial, slot) => normalizeSerial(entry.serialNumber) === normalizeSerial(serial) && entry.slot === slot;
const text = (value) => (typeof value === "string" ? value.trim() : "");

/** The switches of a device. */
export const switchesOf = (config, serial) => listOf(config).filter((entry) => normalizeSerial(entry.serialNumber) === normalizeSerial(serial));

/** Number of switches of all devices. */
export const switchCount = (config) => listOf(config).length;

export const switchOf = (config, serial, slot) => listOf(config).find((entry) => isSame(entry, serial, slot));

/** Returns a copy of the config with a switch for the slot (new or renamed), or without it if the name is undefined. */
export function withSwitch(config, serial, slot, name) {
  const list = listOf(config);
  if (name === undefined) {
    return { ...config, quickSelectSwitches: list.filter((entry) => !isSame(entry, serial, slot)) };
  }
  const exists = list.some((entry) => isSame(entry, serial, slot));
  return { ...config, quickSelectSwitches: exists ? list.map((entry) => (isSame(entry, serial, slot) ? { ...entry, name } : entry)) : [...list, { serialNumber: serial, slot, name }] };
}

const VALID_NAME = /^[\p{L}\p{N}](?:[\p{L}\p{N}\p{Zs}’'&!._:;()/,-]*[\p{L}\p{N}])?$/u;

/** What is wrong with the name of a switch (text key), or undefined. */
export function switchError(config, entry) {
  const name = text(entry.name);
  if (!name) {
    return "errorName";
  }
  if (!VALID_NAME.test(name)) {
    return "errorSwitchName";
  }
  return listOf(config).some((other) => other !== entry && text(other.name).toLowerCase() === name.toLowerCase()) ? "errorSwitchTwice" : undefined;
}

export const invalidSwitches = (config) => listOf(config).filter((entry) => switchError(config, entry));

/** Words that don't help to tell devices apart; "music" is also taken by Siri for its own player. */
const GENERIC_WORDS = /(?<![\p{L}\p{N}])(lautsprecher|speakers?|musik|music|audio|heos)(?![\p{L}\p{N}])/giu;
const clean = (value) => text(value).replace(/[^\p{L}\p{N}\p{Zs}’'&!._:;()/,-]/gu, " ").replace(/\s+/g, " ").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

/**
 * Suggested name, e.g. "Radio One Kitchen": the Home app cuts off long names, so what tells the switches apart comes first.
 * @param slots all slots of the device: buttons with the same name (e.g. "Spotify") get their number
 */
export function suggestedName(config, device, slot, slots = []) {
  const slotName = clean(slots.find((entry) => entry.slot === slot)?.name);
  const place = clean(clean(device).replace(GENERIC_WORDS, " ")) || clean(device);
  const named = (label) => clean(`${label} ${place}`);
  const label = slotName || `Quick Select ${slot}`;
  const doubled = slotName !== "" && slots.filter((entry) => clean(entry.name).toLowerCase() === slotName.toLowerCase()).length > 1;
  const taken = (name) => listOf(config).some((entry) => text(entry.name).toLowerCase() === name.toLowerCase());
  return doubled || taken(named(label)) ? named(`${label} ${slot}`) : named(label);
}

/** The slots to show: those the device reports, and switches for slots it doesn't (so they can be switched off). */
export function slotsToShow(config, serial, reported) {
  const slots = (reported ?? []).map((entry) => ({ slot: entry.slot, name: entry.name, exists: true }));
  for (const { slot } of switchesOf(config, serial)) {
    if (!slots.some((entry) => entry.slot === slot)) {
      slots.push({ slot, name: "", exists: reported === undefined });
    }
  }
  return slots.sort((a, b) => a.slot - b.slot);
}

/** The devices of the tab: everything the plugin sets up with a protocol that knows Quick Selects, and devices that aren't found but have switches. */
export function quickSelectDevices(config, rows, scanFinished) {
  const devices = rows.filter((row) => (isManual(row) || row.status === "auto") && row.controlProtocol !== "AVRCONTROL");
  const known = new Set(devices.map((row) => normalizeSerial(row.serialNumber)));
  if (scanFinished) {
    for (const entry of listOf(config)) {
      if (text(entry.serialNumber) && !known.has(normalizeSerial(entry.serialNumber))) {
        known.add(normalizeSerial(entry.serialNumber));
        const row = rows.find((other) => normalizeSerial(other.serialNumber) === normalizeSerial(entry.serialNumber));
        devices.push({ serialNumber: entry.serialNumber, name: row?.name ?? entry.serialNumber, modelName: row?.modelName, status: "unused" });
      }
    }
  }
  return devices;
}

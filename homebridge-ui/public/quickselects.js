/**
 * Logic of the Switches tab on the plugin settings page (no DOM access, also used by the unit tests).
 * The switches are saved in the platform options "quickSelectSwitches" and "favoriteSwitches", so automatically added devices don't need an entry.
 */
import { isManual, normalizeSerial } from "./overview.js";

const entriesOf = (list) => (Array.isArray(list) ? list : []).filter((entry) => entry && typeof entry === "object");
const listOf = (config) => entriesOf(config.quickSelectSwitches);
const favoritesOf = (config) => entriesOf(config.favoriteSwitches);
const allOf = (config) => [...listOf(config), ...favoritesOf(config)];
const isDevice = (entry, serial) => normalizeSerial(entry.serialNumber) === normalizeSerial(serial);
const isSame = (entry, serial, slot) => normalizeSerial(entry.serialNumber) === normalizeSerial(serial) && entry.slot === slot;
const text = (value) => (typeof value === "string" ? value.trim() : "");

/** The switches of a device. */
export const switchesOf = (config, serial) => listOf(config).filter((entry) => normalizeSerial(entry.serialNumber) === normalizeSerial(serial));

/** Number of switches of all devices. */
export const switchCount = (config) => allOf(config).length;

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
  return allOf(config).some((other) => other !== entry && text(other.name).toLowerCase() === name.toLowerCase()) ? "errorSwitchTwice" : undefined;
}

export const invalidSwitches = (config) => allOf(config).filter((entry) => switchError(config, entry));

/** Words that don't help to tell devices apart; "music" is also taken by Siri for its own player. */
const GENERIC_WORDS = /(?<![\p{L}\p{N}])(lautsprecher|speakers?|musik|music|audio|heos)(?![\p{L}\p{N}])/giu;
const clean = (value) => text(value).replace(/[^\p{L}\p{N}\p{Zs}’'&!._:;()/,-]/gu, " ").replace(/\s+/g, " ").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

const placeOf = (device) => clean(clean(device).replace(GENERIC_WORDS, " ")) || clean(device);
const isTaken = (config, name) => allOf(config).some((entry) => text(entry.name).toLowerCase() === name.toLowerCase());

/**
 * Suggested name, e.g. "Radio One Kitchen": the Home app cuts off long names, so what tells the switches apart comes first.
 * @param slots all slots of the device: buttons with the same name (e.g. "Spotify") get their number
 */
export function suggestedName(config, device, slot, slots = []) {
  const slotName = clean(slots.find((entry) => entry.slot === slot)?.name);
  const place = placeOf(device);
  const named = (label) => clean(`${label} ${place}`);
  const label = slotName || `Quick Select ${slot}`;
  const doubled = slotName !== "" && slots.filter((entry) => clean(entry.name).toLowerCase() === slotName.toLowerCase()).length > 1;
  return doubled || isTaken(config, named(label)) ? named(`${label} ${slot}`) : named(label);
}

/** The favorite switches of a device, in the order they were added. */
export const favoriteSwitchesOf = (config, serial) => favoritesOf(config).filter((entry) => isDevice(entry, serial));

/** Returns a copy of the config with a switch for the station (new or renamed), or without it if the name is undefined. */
export function withFavorite(config, serial, { mid, name: stationName }, name) {
  const list = favoritesOf(config);
  const isSameStation = (entry) => isDevice(entry, serial) && entry.station === mid;
  if (name === undefined) {
    return { ...config, favoriteSwitches: list.filter((entry) => !isSameStation(entry)) };
  }
  const exists = list.some(isSameStation);
  return { ...config, favoriteSwitches: exists ? list.map((entry) => (isSameStation(entry) ? { ...entry, name } : entry)) : [...list, { serialNumber: serial, station: mid, stationName, name }] };
}

/** Suggested name, e.g. "Radio One Kitchen", or "Radio One Favorite Kitchen" if a Quick Select already has that name. */
export function suggestedFavoriteName(config, device, station, word) {
  const label = clean(station) || word;
  const place = placeOf(device);
  const names = [`${label} ${place}`, `${label} ${word} ${place}`];
  for (let number = 2; number < 100; number++) {
    names.push(`${label} ${number} ${place}`);
  }
  return names.map(clean).find((name) => !isTaken(config, name));
}

/** The favorites that can still get a switch, filtered by the search text. */
export function favoritesToAdd(config, serial, favorites, search = "") {
  const used = new Set(favoriteSwitchesOf(config, serial).map((entry) => entry.station));
  return favorites.filter(({ mid, name }) => !used.has(mid) && name.toLowerCase().includes(search.trim().toLowerCase()));
}

/** Whether the station of a switch is still a favorite (same rule as the plugin: address, or a name that only one favorite has). */
export function isFavorite({ station, stationName }, favorites) {
  const name = text(stationName).toLowerCase();
  return favorites.some(({ mid }) => mid === station) || (name !== "" && favorites.filter((favorite) => text(favorite.name).toLowerCase() === name).length === 1);
}

/** Number of the Quick Select with the same name as the station, if there is one. */
export const slotWithName = (slots, name) => (text(name) ? slots.find((entry) => text(entry.name).toLowerCase() === text(name).toLowerCase())?.slot : undefined);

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

/** The devices of the tab: everything the plugin sets up with HEOS, and devices that aren't found but have switches. */
export function quickSelectDevices(config, rows, scanFinished) {
  const devices = rows.filter((row) => (isManual(row) || row.status === "auto") && row.controlProtocol !== "AVRCONTROL");
  const known = new Set(devices.map((row) => normalizeSerial(row.serialNumber)));
  if (scanFinished) {
    for (const entry of allOf(config)) {
      if (text(entry.serialNumber) && !known.has(normalizeSerial(entry.serialNumber))) {
        known.add(normalizeSerial(entry.serialNumber));
        const row = rows.find((other) => normalizeSerial(other.serialNumber) === normalizeSerial(entry.serialNumber));
        devices.push({ serialNumber: entry.serialNumber, name: row?.name ?? entry.serialNumber, modelName: row?.modelName, status: "unused" });
      }
    }
  }
  return devices;
}

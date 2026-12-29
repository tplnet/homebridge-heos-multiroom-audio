/**
 * Typed representation of the plugin configuration (see config.schema.json).
 */

import type { FavoriteStation } from "./favorites.js";

export interface InputConfig {
  inputID: string;
  name: string;
  showInList?: boolean;
}

/**
 * A device entry without name, serial number and IP address. The Homebridge settings form starts with such an
 * entry (only default values) and saves it if the user doesn't remove it: it is ignored, not reported as an error.
 */
export function isEmptyDeviceEntry(entry: Partial<DeviceConfig> | null | undefined): boolean {
  const filled = (value: unknown) => typeof value === "string" && value.trim() !== "";
  return !entry || (!filled(entry.name) && !filled(entry.serialNumber) && !filled(entry.ip));
}

/** A Quick Select slot of a device that gets a switch of its own in Apple Home (config option "quickSelectSwitches"). */
export interface QuickSelectSwitch {
  slot: number;
  name: string;
}

export const MAX_QUICK_SELECT_SLOT = 6;

/** The switches configured for a device; entries that are incomplete or doubled are left out. */
export function quickSelectSwitchesOf(entries: unknown, serialNumber: string): QuickSelectSwitch[] {
  const key = (value: unknown) => (typeof value === "string" ? value.trim().toUpperCase() : "");
  const result: QuickSelectSwitch[] = [];
  for (const entry of Array.isArray(entries) ? entries : []) {
    const slot = entry?.slot;
    if (!key(entry?.serialNumber) || key(entry.serialNumber) !== key(serialNumber)) {
      continue;
    }
    if (!Number.isInteger(slot) || slot < 1 || slot > MAX_QUICK_SELECT_SLOT || result.some((other) => other.slot === slot)) {
      continue;
    }
    result.push({ slot, name: typeof entry.name === "string" ? entry.name.trim() : "" });
  }
  return result.sort((a, b) => a.slot - b.slot);
}

/** A HEOS favorite that gets a switch at a device (config option "favoriteSwitches"). Saved is the station, not its number: the order can change. */
export interface FavoriteSwitch {
  station: FavoriteStation;
  name: string;
}

/** The favorite switches configured for a device; entries that are incomplete or doubled are left out. */
export function favoriteSwitchesOf(entries: unknown, serialNumber: string): FavoriteSwitch[] {
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const result: FavoriteSwitch[] = [];
  for (const entry of Array.isArray(entries) ? entries : []) {
    const mid = text(entry?.station);
    if (!text(entry?.serialNumber) || text(entry.serialNumber).toUpperCase() !== serialNumber.trim().toUpperCase()) {
      continue;
    }
    if (!mid || result.some((other) => other.station.mid === mid)) {
      continue;
    }
    result.push({ station: { mid, name: text(entry.stationName) }, name: text(entry.name) });
  }
  return result;
}

export interface DeviceConfig {
  name: string;
  serialNumber: string;
  ip: string;
  controlProtocol: "AVRCONTROL" | "HEOSCLI" | "HYBRID";
  volumeLimitEnabled?: boolean;
  volumeLimit?: number;
  volumeStepSize?: number;
  powerOnFavorite?: number;
  powerOnQuickSelect?: number;
  inputs?: InputConfig[];
  /** Writes the debug messages of this device to the normal log (troubleshooting). */
  debug?: boolean;
  /** Filled by the platform from its option "quickSelectSwitches" (also for automatically added devices). */
  quickSelectSwitches?: QuickSelectSwitch[];
  /** Filled by the platform from its option "favoriteSwitches". */
  favoriteSwitches?: FavoriteSwitch[];
}

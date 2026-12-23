/**
 * Logic of the settings tab on the plugin settings page (no DOM access, also used by the unit tests).
 * Defaults and limits are the ones of config.schema.json (checked by test/unit/settingsForm.test.js).
 */
import { isEmptyDeviceEntry, normalizeSerial } from "./overview.js";

export const PROTOCOLS = ["HEOSCLI", "HYBRID", "AVRCONTROL"];
export const LOG_LEVELS = ["error", "warn", "success", "info", "debug"];
export const DEVICE_DEFAULTS = { volumeLimitEnabled: false, volumeLimit: 99, volumeStepSize: 2, powerOnFavorite: 1, powerOnQuickSelect: 0, debug: false };
/** Allowed values while the option is in use (0 = off is chosen with the buttons above, not as a number). */
export const LIMITS = { volumeLimit: [0, 99], volumeStepSize: [1, 10], powerOnFavorite: [1, 200], powerOnQuickSelect: [1, 6] };

const text = (value) => String(value ?? "").trim();

/** The value of an option of a device, or its default. */
export const valueOf = (device, key) => device[key] ?? DEVICE_DEFAULTS[key];

/** A number typed by the user, limited to the allowed values; anything else keeps the previous value. */
export function limited(key, input, previous) {
  const [min, max] = LIMITS[key];
  const number = Math.round(Number(input));
  return text(input) === "" || !Number.isFinite(number) ? previous : Math.min(max, Math.max(min, number));
}

const isEmptyInput = (input) => !input || (!text(input.inputID) && !text(input.name));

/** The device entries to edit: without the empty entry (and empty inputs) older settings forms saved. */
export function editableDevices(config) {
  return (Array.isArray(config.devices) ? config.devices : [])
    .filter((entry) => !isEmptyDeviceEntry(entry))
    .map((entry) => ({ ...entry, inputs: (Array.isArray(entry.inputs) ? entry.inputs : []).filter((input) => !isEmptyInput(input)).map((input) => ({ ...input })) }));
}

/** The device entries to save: texts trimmed, empty inputs left out. Options the page doesn't know are kept. */
export function devicesToSave(devices) {
  return devices.map(({ inputs, ...device }) => {
    const result = { ...device, name: text(device.name), serialNumber: text(device.serialNumber), ip: text(device.ip) };
    const filled = (inputs ?? []).filter((input) => !isEmptyInput(input)).map((input) => ({ ...input, inputID: text(input.inputID), name: text(input.name) }));
    return filled.length > 0 ? { ...result, inputs: filled } : result;
  });
}

export const isIpv4 = (value) => /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(text(value));

/**
 * What is missing or wrong in a device entry: text keys by field ("name", "ip", "serialNumber", "controlProtocol",
 * "inputs.0.inputID", …). Empty if the entry can be saved.
 */
export function deviceErrors(devices, index) {
  const device = devices[index];
  const errors = {};
  if (!text(device.name)) {
    errors.name = "errorName";
  }
  if (!isIpv4(device.ip)) {
    errors.ip = "errorIp";
  }
  if (!text(device.serialNumber)) {
    errors.serialNumber = "errorSerial";
  } else if (devices.some((other, i) => i !== index && normalizeSerial(other.serialNumber) === normalizeSerial(device.serialNumber))) {
    errors.serialNumber = "errorSerialTwice";
  }
  if (!PROTOCOLS.includes(device.controlProtocol)) {
    errors.controlProtocol = "errorProtocol";
  }
  (device.inputs ?? []).forEach((input, i) => {
    if (isEmptyInput(input)) {
      return;
    }
    if (!text(input.inputID)) {
      errors[`inputs.${i}.inputID`] = "errorInputId";
    } else if (device.inputs.some((other, j) => j < i && text(other?.inputID) === text(input.inputID))) {
      errors[`inputs.${i}.inputID`] = "errorInputTwice";
    }
    if (!text(input.name)) {
      errors[`inputs.${i}.name`] = "errorInputName";
    }
  });
  return errors;
}

/** Why a serial number can't be added to the excluded devices (text key), or undefined. */
export function excludeError(excluded, serial) {
  if (!text(serial)) {
    return "errorSerial";
  }
  return excluded.some((entry) => normalizeSerial(entry) === normalizeSerial(serial)) ? "errorExcludedTwice" : undefined;
}

/** What the plugin starts when the device has nothing to resume: Quick Select wins over the favorite, 0 = off. */
export function powerOnMode(device) {
  if (valueOf(device, "powerOnQuickSelect") > 0) {
    return "quickSelect";
  }
  return valueOf(device, "powerOnFavorite") > 0 ? "favorite" : "nothing";
}

/** The options for a mode; the numbers used before are kept where possible. */
export function withPowerOnMode(device, mode) {
  if (mode === "quickSelect") {
    return { ...device, powerOnQuickSelect: valueOf(device, "powerOnQuickSelect") || 1 };
  }
  return { ...device, powerOnQuickSelect: 0, powerOnFavorite: mode === "favorite" ? valueOf(device, "powerOnFavorite") || 1 : 0 };
}

/** Switching the discovery off also switches off adding automatically, which needs it (the plugin would log a warning). */
export function withDiscovery(config, enabled) {
  return enabled ? { ...config, deviceDiscovery: true } : { ...config, deviceDiscovery: false, autoAddDiscoveredDevices: false };
}

/** The input IDs of the schema that fit to the protocol (AVR Control uses capital letters). */
export function inputSuggestions(schema, protocol) {
  const ids = schema?.schema?.properties?.devices?.items?.properties?.inputs?.items?.properties?.inputID?.typeahead?.source ?? [];
  return ids.filter((id) => (id === id.toUpperCase()) === (protocol === "AVRCONTROL"));
}

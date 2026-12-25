/**
 * Logic of the device overview on the plugin settings page (no DOM access, also used by the unit tests).
 * Mirrors the rules of the plugin (src/platform.ts): manual entries win, then excluded, then auto-add.
 */
import { format } from "./texts.js";

export const PLATFORM = "HeosMultiroomAudio";
export const DEFAULT_NAME = "HEOS Multiroom-Audio";

/** Serial numbers are compared like the plugin compares the excluded ones: trimmed, case-insensitive. */
export const normalizeSerial = (serial) => String(serial ?? "").trim().toUpperCase();

const filled = (value) => typeof value === "string" && value.trim() !== "";

/** Same as isEmptyDeviceEntry() of the plugin: the empty entry the settings form starts with. */
export const isEmptyDeviceEntry = (entry) => !entry || (!filled(entry.name) && !filled(entry.serialNumber) && !filled(entry.ip));

/** Same as discoveryEnabled() of the plugin. */
export function discoveryEnabled(config) {
  if (config.deviceDiscovery === undefined) {
    return config.autoAddDiscoveredDevices === true;
  }
  return config.deviceDiscovery === true;
}

export const autoAddEnabled = (config) => config.autoAddDiscoveredDevices === true && discoveryEnabled(config);

export const isExcluded = (config, serial) =>
  Array.isArray(config.excludedSerialNumbers) && config.excludedSerialNumbers.some((entry) => normalizeSerial(entry) === normalizeSerial(serial));

/**
 * Builds the rows of the overview.
 * @param config the platform config block
 * @param discovered devices reported by the search (serialNumber, ip, modelName, name, controlProtocol)
 * @param scanFinished whether the search is over (only then a manual device can be "not found")
 */
export function buildRows(config, discovered, scanFinished) {
  const rows = [];
  const manualSerials = new Set();
  const found = new Map(discovered.map((device) => [normalizeSerial(device.serialNumber), device]));

  for (const entry of Array.isArray(config.devices) ? config.devices : []) {
    if (isEmptyDeviceEntry(entry) || manualSerials.has(normalizeSerial(entry.serialNumber))) {
      continue;
    }
    manualSerials.add(normalizeSerial(entry.serialNumber));
    const device = found.get(normalizeSerial(entry.serialNumber));
    const newIp = device && device.ip !== String(entry.ip ?? "").trim() ? device.ip : undefined;
    rows.push({
      serialNumber: entry.serialNumber,
      name: entry.name,
      modelName: device?.modelName,
      ip: entry.ip,
      controlProtocol: entry.controlProtocol,
      status: device || !scanFinished ? "manual" : "manualNotFound",
      newIp,
      actions: newIp ? ["edit", "useAddress"] : ["edit"],
    });
  }

  for (const device of discovered) {
    if (manualSerials.has(normalizeSerial(device.serialNumber))) {
      continue;
    }
    const base = { serialNumber: device.serialNumber, name: device.name, modelName: device.modelName, ip: device.ip, controlProtocol: device.controlProtocol };
    if (!device.controlProtocol) {
      rows.push({ ...base, status: "unreachable", actions: [] });
    } else if (isExcluded(config, device.serialNumber)) {
      rows.push({ ...base, status: "excluded", actions: ["include", "edit"] });
    } else if (autoAddEnabled(config)) {
      rows.push({ ...base, status: "auto", actions: ["edit", "exclude"] });
    } else {
      rows.push({ ...base, status: "notAdded", actions: ["setup"] });
    }
  }

  return rows.sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

/** True for a device from the manual configuration. */
export const isManual = (row) => row.status === "manual" || row.status === "manualNotFound";

/** Statuses in the order of the summary line. Manual devices the search didn't find are not counted as "in the network". */
const SUMMARY_ORDER = ["auto", "manual", "notAdded", "excluded", "unreachable", "manualNotFound"];

/** Heading and summary line above the devices, e.g. "3 devices in the network" / "2 automatic · 1 excluded". */
export function summary(rows, t) {
  const count = rows.filter((row) => row.status !== "manualNotFound").length;
  const parts = SUMMARY_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]).filter(([, number]) => number > 0);
  return {
    title: format(count === 1 ? t.summaryOne : t.summaryMany, { count }),
    details: parts.map(([status, number]) => format(t[`count_${status}`], { count: number })).join(" · "),
  };
}

const PROTOCOL_LABELS = { HEOSCLI: "HEOS CLI", AVRCONTROL: "AVR Control", HYBRID: "Hybrid" };
export const protocolLabel = (protocol) => PROTOCOL_LABELS[String(protocol ?? "").toUpperCase()] ?? protocol ?? "";

/** Icon of a device: "receiver", "amp" or "speaker" (also the fallback for an unknown model). */
export function deviceKind(modelName) {
  const model = String(modelName ?? "");
  if (/\b(AVR|AVC|AV ?\d|SR ?\d|NR ?\d|cinema \d|stereo \d)/i.test(model)) {
    return "receiver";
  }
  return /\b(amp|link|ceol|model \w+|pm-?\d)/i.test(model) ? "amp" : "speaker";
}

/** Returns a copy of the config with a manual entry for the device (replaces the empty entry of the form). */
export function addManualEntry(config, device) {
  const devices = (Array.isArray(config.devices) ? config.devices : []).filter((entry) => !isEmptyDeviceEntry(entry));
  if (devices.some((entry) => normalizeSerial(entry.serialNumber) === normalizeSerial(device.serialNumber))) {
    return config;
  }
  devices.push({ name: device.name, serialNumber: device.serialNumber, ip: device.ip, controlProtocol: device.controlProtocol });
  return { ...config, devices };
}

/** Returns a copy of the config with the device added to or removed from the excluded devices. */
export function setExcluded(config, serial, excluded) {
  const list = (Array.isArray(config.excludedSerialNumbers) ? config.excludedSerialNumbers : []).filter(
    (entry) => normalizeSerial(entry) !== normalizeSerial(serial),
  );
  if (excluded) {
    list.push(serial);
  }
  return { ...config, excludedSerialNumbers: list };
}

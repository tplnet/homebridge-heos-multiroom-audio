/** The plugin settings page: settings tab, devices tab and what they share. The rules are in settings.js and overview.js. */
import { PLATFORM, DEFAULT_NAME, addManualEntry, autoAddEnabled, buildRows, deviceKind, discoveryEnabled, isManual, normalizeSerial, protocolLabel, setExcluded, summary } from "./overview.js";
import * as quick from "./quickselects.js";
import * as rules from "./settings.js";
import { format, texts } from "./texts.js";

const MIN_CARDS_WHILE_SEARCHING = 4;
/** An error appears a moment after leaving a field, so the button that is being clicked doesn't move away. */
const SHOW_ERRORS_DELAY_MS = 250;
const PROGRESS_STEP_MS = 200;

const t = texts(await homebridge.i18nCurrentLang());
const byId = (id) => document.getElementById(id);
const settingsTab = byId("heos-tab-settings");
const devicesTab = byId("heos-tab-devices");
const quickTab = byId("heos-tab-quick");
const settingsElement = byId("heos-settings");
const quickElement = byId("heos-quick");
const overviewElement = byId("heos-overview");
const invalidElement = byId("heos-invalid");

/* ---------- configuration ---------- */

const pluginConfig = await homebridge.getPluginConfig();
const schema = await homebridge.getPluginConfigSchema().catch(() => undefined);
let config = pluginConfig[0] ?? { platform: PLATFORM, name: DEFAULT_NAME };
/** Devices of the settings tab: the entry of the configuration and how it is shown. */
let devices = rules.editableDevices(config).map((data) => deviceState(data));
let excludeForm; // undefined: closed, otherwise { text, error }

function deviceState(data, isNew = false) {
  return { data, isNew, open: false, groups: new Set(), touched: new Set(), allTouched: !isNew, ownInputs: data.inputs?.length > 0 };
}

const deviceData = () => devices.map((device) => (device.ownInputs ? device.data : { ...device.data, inputs: [] }));
const errorsOf = (device) => rules.deviceErrors(deviceData(), devices.indexOf(device));
const nameOf = (device) => device.data.name?.trim() || t.newDevice;

/** Hands the current state to the Homebridge UI, which saves it with its button "Save". Keys are never removed: the Homebridge UI
 * copies the new block over the old one, a missing key would stay saved. */
function configChanged() {
  config = { ...config, devices: rules.devicesToSave(deviceData()) };
  homebridge.updatePluginConfig([config, ...pluginConfig.slice(1)]).catch((error) => homebridge.toast.error(String(error?.message ?? error)));
  updateSaveButton();
}

function updateSaveButton() {
  const invalid = devices.filter((device) => Object.keys(errorsOf(device)).length > 0);
  const names = [...invalid.map(nameOf), ...(quick.invalidSwitches(config).length > 0 ? [t.tabQuickSelects] : [])];
  invalidElement.hidden = names.length === 0;
  invalidElement.textContent = names.length === 0 ? "" : format(t.invalid, { names: names.join(", ") });
  if (names.length > 0) {
    homebridge.disableSaveButton?.();
  } else {
    homebridge.enableSaveButton?.();
  }
}

/* ---------- elements ---------- */

/** The Homebridge UI has no CSS variable for its theme colour, only the class "primary-text". Adjusted for readable text. */
function applyAccent() {
  const style = byId("heos-page").style;
  const dark = document.body.classList.contains("dark-mode");
  const color = getComputedStyle(byId("heos-theme")).color;
  style.setProperty("--heos-accent", `color-mix(in srgb, ${color} ${dark ? "45%, white" : "80%, black"})`);
  style.setProperty("--heos-switch", dark ? `color-mix(in srgb, ${color} 75%, white)` : color);
}

function element(tag, className, content) {
  const result = document.createElement(tag);
  result.className = className;
  result.append(...[content ?? ""].flat());
  return result;
}

function icon(name, size) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const attributes = { width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": 1.7, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" };
  Object.entries(attributes).forEach(([key, value]) => svg.setAttribute(key, value));
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#heos-icon-${name}`);
  svg.append(use);
  return svg;
}

function button(className, content, onClick, { label, key } = {}) {
  const result = element("button", className, content);
  result.type = "button";
  if (label) {
    result.setAttribute("aria-label", label);
    result.title = label;
  }
  if (key) {
    result.dataset.key = key;
  }
  result.addEventListener("click", onClick);
  return result;
}

const joined = (...parts) => parts.filter(Boolean).join(" · ");

function tile(kind) {
  return element("div", "tile", [icon(kind, 26)]);
}

/* ---------- settings tab ---------- */

/** Updates texts, errors and summaries without building the elements again, so the text cursor stays where it is. */
let refreshers = [];
const refresh = () => refreshers.forEach((update) => update());
function live(update) {
  refreshers.push(update);
  update();
}

const found = (serial) => discovered.find((device) => normalizeSerial(device.serialNumber) === normalizeSerial(serial));

/** Builds the settings tab from the current state; the focus stays on the same control. */
function renderSettings(focusKey = document.activeElement?.dataset?.key) {
  refreshers = [];
  const discovery = discoveryEnabled(config);
  const autoAdd = autoAddEnabled(config);
  const general = [nameRow(), switchRow("discovery", discovery, (on) => changeConfig(rules.withDiscovery(config, on)))];
  if (discovery) {
    general.push(switchRow("autoAdd", autoAdd, (on) => changeConfig({ ...config, deviceDiscovery: true, autoAddDiscoveredDevices: on })));
  }
  const sections = [section(t.general, "", panel(general)), devicesSection()];
  if (autoAdd) {
    sections.push(excludedSection());
  }
  sections.push(troubleshootingSection());
  settingsElement.replaceChildren(...sections);
  if (focusKey) {
    settingsElement.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus();
  }
}

/** A change that shows or hides parts of the page. */
function changeConfig(next) {
  config = next;
  configChanged();
  renderSettings();
}

function section(title, help, content, headButton) {
  const head = element("div", "section-head", [element("div", "", [element("h2", "", title), element("div", "help", help)]), headButton ?? ""]);
  return element("section", "", [head, content].flat());
}

const panel = (rows, className = "panel") => element("div", className, rows);
const labelled = (label, help) => element("div", "", [element("div", "label", label), element("div", "help", help)]);

function checkbox(key, label, checked, onChange) {
  const input = document.createElement("input");
  input.type = "checkbox";
  input.setAttribute("role", "switch");
  input.setAttribute("aria-label", label);
  input.dataset.key = key;
  input.checked = checked;
  input.addEventListener("change", () => onChange(input.checked));
  return input;
}

function textInput(key, value, onInput) {
  const input = document.createElement("input");
  input.type = "text";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.dataset.key = key;
  input.value = value ?? "";
  input.addEventListener("input", () => onInput(input.value));
  return input;
}

const switchRow = (key, checked, onChange) => element("label", "item", [labelled(t[key], t[`${key}Help`]), checkbox(key, t[key], checked, onChange)]);
const switchLine = (id, key, checked, onChange) => element("label", "line", [labelled(t[key], t[`${key}Help`]), checkbox(`${id}.${key}`, t[key], checked, onChange)]);

function nameRow() {
  const input = textInput("name", config.name, (value) => {
    config = { ...config, name: value };
    configChanged();
  });
  input.placeholder = DEFAULT_NAME;
  input.addEventListener("change", () => {
    if (!input.value.trim()) {
      // without a name the plugin log of the Homebridge UI stays empty
      input.value = DEFAULT_NAME;
      config = { ...config, name: DEFAULT_NAME };
      configChanged();
    }
  });
  return element("label", "item stacks", [labelled(t.name, t.nameHelp), input]);
}

function segments(key, label, options, selected, onChange) {
  const group = element("div", "segments", "");
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", label);
  for (const [value, text] of options) {
    const input = document.createElement("input");
    input.type = "radio";
    input.name = key;
    input.dataset.key = `${key}.${value}`;
    input.checked = value === selected;
    input.addEventListener("change", () => onChange(value));
    group.append(element("label", "", [input, text]));
  }
  return group;
}

function stepper(id, device, key, label, help, unit = "") {
  const value = () => rules.valueOf(device.data, key);
  const set = (next) => {
    device.data[key] = rules.limited(key, next, value());
    input.value = value();
    configChanged();
    refresh();
  };
  const input = textInput(`${id}.${key}`, value(), () => {});
  input.inputMode = "numeric";
  input.setAttribute("aria-label", label);
  input.addEventListener("change", () => set(input.value));
  const step = (text, change) => button("", text, () => set(value() + change), { label: `${label}: ${change < 0 ? t.less : t.more}`, key: `${id}.${key}.${change}` });
  const control = element("div", "stepper", [step("−", -1), input, element("span", "unit", unit), step("+", 1)]);
  return element("div", "line", [labelled(label, help), control]);
}

function devicesSection() {
  const add = button(
    "action main",
    [icon("add", 18), element("span", "", t.addDevice)],
    () => {
      const device = deviceState({ name: "", serialNumber: "", ip: "", controlProtocol: "HEOSCLI" }, true);
      devices.push(device);
      openDevice(device);
      configChanged();
      renderSettings(`${devices.indexOf(device)}.name`);
    },
    { label: t.addDevice, key: "addDevice" },
  );
  const cards = devices.length > 0 ? devices.map(deviceCard) : panel([element("div", "item help", t.noManualDevices)]);
  return section(t.manualDevices, t.manualDevicesHelp, cards, add);
}

function openDevice(device) {
  devices.forEach((other) => (other.open = other === device));
}

function deviceCard(device, index) {
  const id = String(index);
  const name = element("h3", "");
  const details = element("div", "sub");
  const address = element("div", "sub address");
  // easily forgotten after looking for an error
  const debugOn = element("div", "status debug", t.debugOn);
  live(() => {
    const { data, isNew, allTouched } = device;
    const errors = Object.keys(errorsOf(device)).length;
    name.textContent = nameOf(device);
    details.classList.toggle("error", errors > 0 && allTouched);
    if (errors === 0) {
      const limit = rules.valueOf(data, "volumeLimitEnabled") && format(t.volumeUpToCard, { value: rules.valueOf(data, "volumeLimit") });
      details.textContent = joined(found(data.serialNumber)?.modelName, protocolLabel(data.controlProtocol), limit);
    } else if (isNew && !allTouched) {
      details.textContent = t.incomplete;
    } else {
      details.textContent = errors === 1 ? t.missingOne : format(t.missingMany, { count: errors });
    }
    address.textContent = joined(data.ip, data.serialNumber);
    debugOn.hidden = !rules.valueOf(data, "debug");
  });
  const model = found(device.data.serialNumber)?.modelName;
  const kind = model ? deviceKind(model) : device.data.controlProtocol === "HEOSCLI" ? "speaker" : "receiver";
  const toggle = device.open
    ? button("plain", [icon("close", 20)], () => finishDevice(device, index), { label: t.collapse, key: `${id}.toggle` })
    : button(
        "action main",
        t.action_edit,
        () => {
          openDevice(device);
          renderSettings(`${id}.toggle`);
        },
        { label: `${t.action_edit}: ${nameOf(device)}`, key: `${id}.toggle` },
      );
  const head = element("div", "item", [tile(kind), element("div", "info", [name, details, address, debugOn]), toggle]);
  head.dataset.device = id;
  return device.open ? panel([head, ...deviceEditor(device, index, id)], "panel open") : panel([head]);
}

/** Closes the editor; with missing or wrong entries it stays open and shows them. */
function finishDevice(device, index) {
  const [first] = Object.keys(errorsOf(device));
  device.allTouched = true;
  if (first) {
    if (first.startsWith("inputs.")) {
      device.groups.add("inputs");
    }
    renderSettings(first === "controlProtocol" ? `${index}.protocol.HEOSCLI` : `${index}.${first}`);
    return;
  }
  device.isNew = false;
  device.open = false;
  renderSettings(`${index}.toggle`);
}

function deviceEditor(device, index, id) {
  const { data } = device;
  const change = () => {
    configChanged();
    refresh();
  };
  const rebuild = () => {
    configChanged();
    renderSettings();
  };

  /** A text field with help or error below it. */
  const field = (key, label, help, target, property, { wide, suggestions } = {}) => {
    const input = textInput(`${id}.${key}`, target[property], (value) => {
      target[property] = value;
      change();
    });
    const error = element("span", "error");
    const helpElement = element("span", "help", help);
    error.id = `heos-error-${id}-${key.replaceAll(".", "-")}`;
    input.addEventListener("blur", () => {
      if (!device.touched.has(key)) {
        device.touched.add(key);
        setTimeout(refresh, SHOW_ERRORS_DELAY_MS);
      }
    });
    if (suggestions) {
      input.setAttribute("list", suggestions);
    }
    live(() => {
      const code = device.allTouched || device.touched.has(key) ? errorsOf(device)[key] : undefined;
      error.textContent = code ? t[code] : "";
      helpElement.hidden = Boolean(code) || !help;
      input.setAttribute("aria-invalid", String(Boolean(code)));
      input.setAttribute("aria-describedby", error.id);
    });
    return element("label", wide ? "field wide" : "field", [label, input, error, helpElement]);
  };

  /** A part of the editor that folds; closed it shows the current value. */
  const group = (key, title, value, content) => {
    const open = device.groups.has(key);
    const current = element("span", "help");
    if (!open) {
      live(() => (current.textContent = value()));
    }
    const fold = button(
      "fold",
      [element("span", "", title), current, icon(open ? "close" : "open", 20)],
      () => {
        device.groups[open ? "delete" : "add"](key);
        renderSettings();
      },
      { key: `${id}.fold.${key}` },
    );
    fold.setAttribute("aria-expanded", String(open));
    return element("div", "group folds", open ? [fold, element("div", "body", content())] : [fold]);
  };

  const basics = element("div", "group", [
    element("h4", "", t.device),
    element("div", "fields", [
      field("name", t.name, "", data, "name", { wide: true }),
      field("ip", t.ip, t.ipHelp, data, "ip"),
      field("serialNumber", t.serialNumber, t.serialNumberHelp, data, "serialNumber"),
    ]),
    ...(device.isNew ? [element("div", "help", t.newDeviceHelp)] : []),
  ]);

  const protocolError = element("span", "error");
  live(() => (protocolError.textContent = errorsOf(device).controlProtocol ? t.errorProtocol : ""));
  const protocol = element("div", "group", [
    element("h4", "", t.protocol),
    segments(
      `${id}.protocol`,
      t.protocol,
      rules.PROTOCOLS.map((value) => [value, protocolLabel(value)]),
      data.controlProtocol,
      (value) => {
        data.controlProtocol = value;
        rebuild();
      },
    ),
    protocolError,
    element("div", "help", t[`protocolHelp_${data.controlProtocol}`]),
  ]);

  const limited = () => rules.valueOf(data, "volumeLimitEnabled");
  const volume = group(
    "volume",
    t.volume,
    () => (limited() ? format(t.volumeUpTo, { value: rules.valueOf(data, "volumeLimit") }) : t.volumeNoLimit),
    () => [
      switchLine(id, "volumeLimit", limited(), (on) => {
        data.volumeLimitEnabled = on;
        rebuild();
      }),
      ...(limited() ? [stepper(id, device, "volumeLimit", t.volumeLimitValue, "", "%")] : []),
      stepper(id, device, "volumeStepSize", t.volumeStep, "", "%"),
    ],
  );

  const mode = rules.powerOnMode(data);
  const powerOnValue = () => {
    const number = mode === "favorite" ? rules.valueOf(data, "powerOnFavorite") : mode === "quickSelect" ? rules.valueOf(data, "powerOnQuickSelect") : "";
    return `${t[`powerOn_${mode}`]} ${number}`.trim();
  };
  const powerOnDetails = {
    favorite: () => stepper(id, device, "powerOnFavorite", t.favoriteNumber, t.favoriteHelp),
    quickSelect: () => stepper(id, device, "powerOnQuickSelect", t.quickSelectNumber, t.quickSelectHelp),
    nothing: () => element("div", "help", t.nothingHelp),
  };
  const powerOn = group("powerOn", t.powerOn, powerOnValue, () => [
    element("div", "help", t.powerOnHelp),
    segments(
      `${id}.powerOn`,
      t.powerOn,
      ["favorite", "quickSelect", "nothing"].map((value) => [value, t[`powerOn_${value}`]]),
      mode,
      (value) => {
        device.data = rules.withPowerOnMode(data, value);
        rebuild();
      },
    ),
    powerOnDetails[mode](),
  ]);

  const inputs = group(
    "inputs",
    t.inputs,
    () => {
      const count = device.ownInputs ? (rules.devicesToSave([data])[0].inputs?.length ?? 0) : 0;
      return count === 0 ? t.inputsFromDevice : count === 1 ? t.inputsOne : format(t.inputsMany, { count });
    },
    () => inputsEditor(device, id, field, rebuild),
  );

  const debug = group(
    "debug",
    t.troubleshooting,
    () => (rules.valueOf(data, "debug") ? t.on : t.off),
    () => [
      switchLine(id, "debug", rules.valueOf(data, "debug"), (on) => {
        data.debug = on;
        change();
      }),
    ],
  );

  const remove = button(
    device.isNew ? "action" : "action danger",
    device.isNew ? t.discard : t.removeDevice,
    () => {
      devices = devices.filter((other) => other !== device);
      configChanged();
      renderSettings("addDevice");
      if (!device.isNew) {
        homebridge.toast.info(format(t.toastRemove, { name: nameOf(device) }));
      }
    },
    { key: `${id}.remove` },
  );
  const done = button("action main", t.done, () => finishDevice(device, index), { key: `${id}.done` });
  // Favorites and Quick Select are HEOS functions
  return [basics, protocol, volume, ...(data.controlProtocol === "AVRCONTROL" ? [] : [powerOn]), inputs, debug, element("div", "buttons", [remove, done])];
}

function inputsEditor(device, id, field, rebuild) {
  const { data } = device;
  data.inputs ??= [];
  const content = [
    segments(
      `${id}.inputs`,
      t.inputs,
      [
        ["device", t.inputsFromDevice],
        ["own", t.inputsOwn],
      ],
      device.ownInputs ? "own" : "device",
      (value) => {
        device.ownInputs = value === "own";
        if (device.ownInputs && data.inputs.length === 0) {
          data.inputs.push({ inputID: "", name: "", showInList: true });
        }
        rebuild();
      },
    ),
  ];
  if (!device.ownInputs) {
    return [...content, element("div", "help", data.controlProtocol === "AVRCONTROL" ? t.inputsAvrHelp : t.inputsFromDeviceHelp)];
  }
  const suggestions = document.createElement("datalist");
  suggestions.id = `heos-inputs-${id}`;
  suggestions.append(...rules.inputSuggestions(schema, data.controlProtocol).map((value) => new Option(value)));
  const entries = data.inputs.map((input, i) => {
    const inList = element("label", "in-list", [
      t.inputInList,
      checkbox(`${id}.inputs.${i}.showInList`, t.inputInList, input.showInList !== false, (on) => {
        input.showInList = on;
        configChanged();
      }),
    ]);
    const remove = button(
      "plain",
      [icon("remove", 20)],
      () => {
        data.inputs.splice(i, 1);
        device.touched.clear();
        rebuild();
      },
      { label: `${t.removeInput}: ${input.name || input.inputID || i + 1}`, key: `${id}.inputs.${i}.remove` },
    );
    return element("div", "input-entry", [
      field(`inputs.${i}.inputID`, t.inputId, "", input, "inputID", { suggestions: suggestions.id }),
      field(`inputs.${i}.name`, t.inputName, "", input, "name"),
      inList,
      remove,
    ]);
  });
  const add = button(
    "action main",
    [icon("add", 18), t.addInput],
    () => {
      data.inputs.push({ inputID: "", name: "", showInList: true });
      configChanged();
      renderSettings(`${id}.inputs.${data.inputs.length - 1}.inputID`);
    },
    { key: `${id}.addInput` },
  );
  return [...content, element("div", "help", t.inputsOwnHelp), suggestions, ...entries, element("div", "", [add])];
}

function excludedSection() {
  const excluded = Array.isArray(config.excludedSerialNumbers) ? config.excludedSerialNumbers : [];
  const rows = excluded.map((serial) => {
    const name = found(serial)?.name;
    const manual = devices.some((device) => normalizeSerial(device.data.serialNumber) === normalizeSerial(serial));
    const include = button("action", t.action_include, () => changeConfig(setExcluded(config, serial, false)), { label: `${t.action_include}: ${name ?? serial}` });
    return element("div", "item", [labelled(name ?? serial, joined(name && serial, manual && t.excludedButManual)), include]);
  });
  if (excludeForm) {
    rows.push(excludeFormElement(excluded));
  } else if (rows.length === 0) {
    rows.push(element("div", "item help", t.noExcludedDevices));
  }
  const open = button(
    "action main",
    [icon("add", 18), element("span", "", t.excludeDevice)],
    () => {
      excludeForm ??= { text: "" };
      renderSettings("exclude.serial");
    },
    { label: t.excludeDevice, key: "excludeDevice" },
  );
  return section(t.excludedDevices, t.excludedDevicesHelp, panel(rows), open);
}

function excludeFormElement(excluded) {
  const submit = () => {
    excludeForm.error = rules.excludeError(excluded, excludeForm.text);
    if (excludeForm.error) {
      renderSettings("exclude.serial");
      return;
    }
    const serial = excludeForm.text.trim();
    excludeForm = undefined;
    config = setExcluded(config, serial, true);
    configChanged();
    renderSettings("excludeDevice");
  };
  const error = element("span", "error", excludeForm.error ? t[excludeForm.error] : "");
  const help = element("span", "help");
  const input = textInput("exclude.serial", excludeForm.text, (value) => {
    excludeForm.text = value;
    excludeForm.error = undefined;
    error.textContent = "";
    input.removeAttribute("aria-invalid");
    refresh();
  });
  if (excludeForm.error) {
    input.setAttribute("aria-invalid", "true");
  }
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      // otherwise the same key press would also click the button that gets the focus
      event.preventDefault();
      submit();
    }
  });
  live(() => (help.textContent = excludeForm?.text.trim() ? t.excludePending : t.excludeHelp));
  const cancel = button("action", t.cancel, () => {
    excludeForm = undefined;
    renderSettings("excludeDevice");
  });
  return element("div", "group", [
    element("label", "field wide", [t.serialNumber, input, error, help]),
    element("div", "buttons end", [cancel, button("action main", t.action_exclude, submit)]),
  ]);
}

function troubleshootingSection() {
  const enabled = config.consoleLogEnabled === true;
  const rows = [switchRow("consoleLog", enabled, (on) => changeConfig({ ...config, consoleLogEnabled: on }))];
  if (enabled) {
    const select = document.createElement("select");
    select.dataset.key = "logLevel";
    const selected = config.consoleLogLevel ?? "debug";
    select.append(...rules.LOG_LEVELS.map((level) => new Option(level, level, false, level === selected)));
    select.addEventListener("change", () => {
      config = { ...config, consoleLogLevel: select.value };
      configChanged();
    });
    rows.push(element("label", "item", [labelled(t.logLevel, t.logLevelHelp), select]));
  }
  return section(t.troubleshooting, "", panel(rows));
}

/* ---------- devices tab ---------- */

const rescanButton = byId("heos-rescan");
const progressElement = byId("heos-progress");
const errorElement = byId("heos-error");
let discovered = [];
let scanId = 0;
let scanFinished = false;
let scanStarted = false;

function overviewCard(row) {
  const card = document.createElement("li");
  const name = element("div", "name", [element("h3", "", row.name), element("span", `status ${row.status}`, t[`status_${row.status}`])]);
  const info = element("div", "info", [
    name,
    element("div", "sub", joined(row.modelName, protocolLabel(row.controlProtocol))),
    element("div", "sub address", joined(row.ip, row.serialNumber)),
    ...(row.newIp ? [element("div", "sub", format(t.newAddress, { ip: row.newIp }))] : []),
  ]);
  card.append(tile(deviceKind(row.modelName)), info);
  if (row.actions.length > 0) {
    const actions = element("div", "actions");
    for (const action of row.actions) {
      const main = action === "edit" || action === "setup";
      const text = t[`action_${action}`];
      const actionButton = button(main ? "action main" : "action", text, () => runAction(action, row), { label: `${text}: ${row.name}` });
      // the main action comes last (right)
      actions[main ? "append" : "prepend"](actionButton);
    }
    card.append(actions);
  }
  return card;
}

function placeholderCard(tag = "li", className = "placeholder-card") {
  const bars = [130, 210, 180].map((width) => {
    const bar = element("div", "bar");
    bar.style.width = `${width}px`;
    return bar;
  });
  const card = element(tag, className, [element("div", "tile"), element("div", "info", bars)]);
  card.setAttribute("aria-hidden", "true");
  return card;
}

const isSelected = (tab) => tab.getAttribute("aria-selected") === "true";

/** Heading of the tab: the plugin (settings), or the progress of the search and then a summary (devices, switches). */
function renderHead() {
  const rows = buildRows(config, discovered, scanFinished);
  let title = t.searching;
  let details = format(discovered.length === 1 ? t.foundSoFarOne : t.foundSoFarMany, { count: discovered.length });
  if (isSelected(settingsTab)) {
    title = DEFAULT_NAME;
    details = t.pluginDescription;
  } else if (scanFinished && isSelected(quickTab)) {
    const count = quickRows().filter((row) => row.status !== "unused").length;
    title = format(count === 1 ? t.quickDevicesOne : t.quickDevicesMany, { count });
    details = switchCount(quick.switchCount(config));
  } else if (scanFinished) {
    ({ title, details } = summary(rows, t));
    details = rows.length > 0 ? details : t.noDevices;
  }
  // only what changed, otherwise a screen reader would read it out again
  for (const [id, text] of [["heos-title", title], ["heos-details", details]]) {
    if (byId(id).textContent !== text) {
      byId(id).textContent = text;
    }
  }
}

function renderOverview() {
  renderHead();
  const rows = buildRows(config, discovered, scanFinished);
  const cards = rows.map(overviewCard);
  if (!scanFinished) {
    do {
      cards.push(placeholderCard());
    } while (cards.length < MIN_CARDS_WHILE_SEARCHING);
  }
  byId("heos-devices").replaceChildren(...cards);
  // devices set up manually are already in the settings, "Edit" only opens them there
  const actions = new Set(rows.filter((row) => !isManual(row)).flatMap((row) => row.actions));
  const hint = byId("heos-hint");
  hint.textContent = actions.has("setup") ? t.hintSetup : t.hintEdit;
  hint.classList.toggle("d-none", !actions.has("setup") && !actions.has("edit"));
}

/** The entry of a device on the settings tab. */
const manualDevice = (serial) => devices.find((device) => normalizeSerial(device.data.serialNumber) === normalizeSerial(serial));

function runAction(action, row) {
  if (action === "edit" || action === "setup") {
    const existing = manualDevice(row.serialNumber);
    const device = existing ?? deviceState({ ...addManualEntry({ devices: [] }, row).devices[0], inputs: [] });
    if (!existing) {
      devices.push(device);
      configChanged();
    }
    openDevice(device);
    showTab("settings");
    // after the Homebridge UI has adjusted the height of the page
    setTimeout(() => settingsElement.querySelector(`[data-device="${devices.indexOf(device)}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 200);
    if (!existing) {
      homebridge.toast.success(format(t.toastEdit, row));
    }
    return;
  }
  if (action === "useAddress") {
    manualDevice(row.serialNumber).data.ip = row.newIp;
    configChanged();
    renderOverview();
    homebridge.toast.success(format(t.toastUseAddress, { name: row.name, ip: row.newIp }));
    return;
  }
  config = setExcluded(config, row.serialNumber, action === "exclude");
  configChanged();
  renderOverview();
  homebridge.toast.info(format(action === "exclude" ? t.toastExclude : t.toastInclude, row));
}

let progressTimer;

/**
 * Fills the progress line during the search (null: hides it). It stops shortly before the end until the search is over.
 * The width follows the time since the start, not an animation: that would stop in some browsers while the other tab is shown.
 */
function showProgress(durationMs) {
  const line = progressElement.firstElementChild;
  clearInterval(progressTimer);
  line.style.width = "0";
  progressElement.classList.toggle("d-none", durationMs === null);
  if (durationMs) {
    const start = Date.now();
    progressTimer = setInterval(() => (line.style.width = `${Math.min(95, ((Date.now() - start) / durationMs) * 95)}%`), PROGRESS_STEP_MS);
  }
}

async function scan() {
  scanStarted = true;
  discovered = [];
  reportedSlots.clear();
  scanFinished = false;
  rescanButton.disabled = true;
  errorElement.classList.add("d-none");
  renderOverview();
  renderQuickSelects();
  const id = Date.now();
  scanId = id;
  try {
    const { durationMs } = await homebridge.request("/scan", { scanId: id });
    if (id === scanId && !scanFinished) {
      showProgress(durationMs);
    }
  } catch (error) {
    scanDone({ error: error?.message ?? String(error) });
  }
}

function scanDone({ error }) {
  scanFinished = true;
  rescanButton.disabled = false;
  showProgress(null);
  if (error) {
    errorElement.textContent = format(t.searchFailed, { error });
    errorElement.classList.remove("d-none");
  }
  renderOverview();
  renderQuickSelects();
}

/* ---------- Switches tab (Quick Selects and HEOS favorites) ---------- */

/** What the devices report, by serial number: { ip, slots, favorites, signedIn } or { ip, error }; without slots and error it is still being read. */
const reportedSlots = new Map();
let openQuickDevice;

async function readSlots({ serialNumber, ip }) {
  const key = normalizeSerial(serialNumber);
  const entry = { ip };
  reportedSlots.set(key, entry);
  try {
    Object.assign(entry, await homebridge.request("/switch-sources", { serialNumber, ip }));
  } catch {
    entry.error = true;
  }
  if (reportedSlots.get(key) === entry) {
    renderQuickSelects();
  }
}

const switchCount = (count) => (count === 0 ? t.switchesNone : count === 1 ? t.switchesOne : format(t.switchesMany, { count }));
const quickRows = () => quick.quickSelectDevices(config, buildRows(config, discovered, scanFinished), scanFinished);

/** Builds the tab from the current state; the focus stays on the same control. */
function renderQuickSelects(focusKey = quickElement.contains(document.activeElement) ? document.activeElement.dataset.key : undefined) {
  if (!isSelected(quickTab)) {
    return;
  }
  renderHead();
  quickErrors = [];
  const rows = quickRows();
  for (const row of rows) {
    const ip = row.newIp ?? row.ip;
    if (ip && row.status !== "unused" && reportedSlots.get(normalizeSerial(row.serialNumber))?.ip !== ip) {
      void readSlots({ serialNumber: row.serialNumber, ip });
    }
  }
  const cards = rows.map(quickCard);
  if (!scanFinished) {
    do {
      cards.push(panel([placeholderCard("div", "item placeholder-card")]));
    } while (cards.length < MIN_CARDS_WHILE_SEARCHING);
  } else if (rows.length === 0) {
    cards.push(panel([element("div", "item help", t.noQuickSelectDevices)]));
  }
  quickElement.replaceChildren(section(t.quickSelectSwitches, t.quickSelectSwitchesHelp, cards), element("p", "hint", t.quickSelectHint));
  if (focusKey) {
    quickElement.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus();
  }
}

function quickCard(row) {
  const id = normalizeSerial(row.serialNumber);
  const open = openQuickDevice === id;
  const count = quick.switchesOf(config, row.serialNumber).length + quick.favoriteSwitchesOf(config, row.serialNumber).length;
  const info = element("div", "info", [
    element("h3", "", row.name),
    element("div", "sub", joined(row.modelName, protocolLabel(row.controlProtocol))),
    element("div", "sub", row.status === "unused" ? t.switchesUnused : switchCount(count)),
  ]);
  const setOpen = (value) => {
    openQuickDevice = value;
    picker = undefined;
    renderQuickSelects(`${id}.toggle`);
  };
  const toggle = open
    ? button("plain", [icon("close", 20)], () => setOpen(undefined), { label: t.collapse, key: `${id}.toggle` })
    : button("action main", t.action_edit, () => setOpen(id), { label: `${t.action_edit}: ${row.name}`, key: `${id}.toggle` });
  const kind = row.modelName ? deviceKind(row.modelName) : row.controlProtocol === "HYBRID" ? "receiver" : "speaker";
  const head = element("div", "item", [tile(kind), info, toggle]);
  return open ? panel([head, ...quickSlots(row, id)], "panel open") : panel([head]);
}

const groupHead = (title, help) => element("div", "group-head", [element("h4", "", title), element("div", "help", help)]);

function quickSlots(row, id) {
  const reported = reportedSlots.get(id);
  if (reported?.error) {
    return [element("div", "item error", t.slotsFailed), ...switchRows(row, id, reported)];
  }
  if (reported && !reported.slots) {
    return [element("div", "item help", t.slotsLoading), ...switchRows(row, id, reported)];
  }
  return switchRows(row, id, reported);
}

function switchRows(row, id, reported) {
  const slots = quick.slotsToShow(config, row.serialNumber, reported?.slots);
  const parts = [];
  if (slots.length > 0 || reported?.slots) {
    parts.push(groupHead(t.quickSelects, t.quickSelectsHelp));
    parts.push(...(slots.length > 0 ? slots.map((entry) => quickSlot(row, id, entry)) : [element("div", "item help", t.slotsNone)]));
  }
  const favorites = quick.favoriteSwitchesOf(config, row.serialNumber);
  if (favorites.length > 0 || reported?.slots) {
    parts.push(groupHead(t.favorites, t.favoritesHelp), ...favorites.map((entry) => favoriteRow(row, id, entry, reported)));
  }
  if (reported?.slots) {
    parts.push(addFavorite(row, id, reported));
  }
  return parts;
}

/** The field for the name of a switch. `find` returns its current entry in the configuration. */
function nameField(key, find, change) {
  const error = element("span", "error");
  error.id = `heos-error-${key.replace(/[^\w-]/g, "-")}`;
  const input = textInput(`${key}.name`, find().name ?? "", (value) => {
    change(value);
    quickErrors.forEach((show) => show());
  });
  input.setAttribute("aria-describedby", error.id);
  const show = () => {
    const entry = find();
    const code = entry && quick.switchError(config, entry);
    error.textContent = code ? t[code] : "";
    input.setAttribute("aria-invalid", String(Boolean(code)));
  };
  quickErrors.push(show);
  show();
  return element("label", "field", [t.switchName, input, error]);
}

function quickSlot(row, id, { slot, name, exists }) {
  const key = `${id}.${slot}`;
  const label = element("div", "info", [element("div", "label", name || format(t.slotUnnamed, { slot })), element("div", "help", exists ? "" : t.slotMissing)]);
  const find = () => quick.switchOf(config, row.serialNumber, slot);
  const change = (value) => {
    config = quick.withSwitch(config, row.serialNumber, slot, value);
    configChanged();
  };
  const toggle = checkbox(key, `${format(t.quickSelectSwitch, { slot })}${name ? `, ${name}` : ""}`, Boolean(find()), (on) => {
    change(on ? quick.suggestedName(config, row.name, slot, reportedSlots.get(id)?.slots) : undefined);
    renderQuickSelects(on ? `${key}.name` : key);
  });
  const parts = [element("span", "number", String(slot)), label, toggle];
  if (find()) {
    parts.push(nameField(key, find, change));
  }
  return element("div", "slot", parts);
}

/* the picker for further favorites of the open device */
const FAVORITES_SHOWN = 6;
let picker; // undefined: closed, otherwise { search, all }

function changeFavorite(row, station, name) {
  config = quick.withFavorite(config, row.serialNumber, station, name);
  configChanged();
}

/** A favorite that has a switch. */
function favoriteRow(row, id, { station, stationName }, reported) {
  const key = `${id}.favorite.${station}`;
  const title = stationName || station;
  const missing = reported?.favorites && !quick.isFavorite({ station, stationName }, reported.favorites);
  const sameSlot = missing ? undefined : quick.slotWithName(reported?.slots ?? [], stationName);
  const label = element("div", "info", [
    element("div", "label", title),
    element("div", "help", sameSlot ? format(t.favoriteSameName, { slot: sameSlot }) : ""),
    element("div", "warning", missing ? t.favoriteMissing : ""),
  ]);
  const remove = button(
    "plain",
    [icon("remove", 20)],
    () => {
      changeFavorite(row, { mid: station }, undefined);
      renderQuickSelects(`${id}.addFavorite`);
    },
    { label: `${t.favoriteRemove}: ${title}`, key: `${key}.remove` },
  );
  const find = () => quick.favoriteSwitchesOf(config, row.serialNumber).find((entry) => entry.station === station);
  return element("div", "slot", [element("span", "number", [icon("star", 17)]), label, remove, nameField(key, find, (name) => changeFavorite(row, { mid: station }, name))]);
}

function addFavorite(row, id, { favorites, signedIn }) {
  const key = `${id}.addFavorite`;
  if (!favorites || favorites.length === 0) {
    return element("div", "add-favorite help", favorites ? t.favoritesNone : signedIn === false ? t.favoritesSignedOut : t.favoritesFailed);
  }
  if (!picker) {
    const open = () => {
      picker = { search: "", all: false };
      renderQuickSelects(key);
    };
    return element("div", "add-favorite", button("action main", [icon("add", 18), element("span", "", t.favoritesAdd)], open, { key }));
  }
  const list = element("div", "");
  const count = quick.favoritesToAdd(config, row.serialNumber, favorites).length;
  const search = textInput(key, picker.search, (value) => {
    picker.search = value;
    list.replaceChildren(...favoriteChoices(row, id, favorites, list));
  });
  search.placeholder = format(t.favoritesSearch, { count });
  search.setAttribute("aria-label", t.favoritesAdd);
  const done = button("action", t.done, () => {
    picker = undefined;
    renderQuickSelects(key);
  });
  list.replaceChildren(...favoriteChoices(row, id, favorites, list));
  return element("div", "add-favorite", element("div", "picker", [element("div", "search", [search, done]), element("div", "help", t.favoriteAddHint), list]));
}

/** The favorites to choose from: the first ones, all of them, or what matches the search. */
function favoriteChoices(row, id, favorites, list) {
  const matches = quick.favoritesToAdd(config, row.serialNumber, favorites, picker.search);
  if (matches.length === 0) {
    return [element("div", "help", picker.search.trim() ? t.favoritesNoMatch : t.favoritesAllUsed)];
  }
  const shown = picker.all || picker.search.trim() ? matches : matches.slice(0, FAVORITES_SHOWN);
  const choices = shown.map((station) =>
    button(
      "favorite",
      [icon("star", 17), element("span", "", station.name), icon("add", 18)],
      () => {
        changeFavorite(row, station, quick.suggestedFavoriteName(config, row.name, station.name, t.favoriteWord));
        picker.search = "";
        renderQuickSelects(`${id}.addFavorite`);
      },
      { label: `${t.favoriteAdd}: ${station.name}` },
    ),
  );
  if (shown.length < matches.length) {
    const more = button("favorite more", element("span", "", format(t.favoritesMore, { count: matches.length - shown.length })), () => {
      picker.all = true;
      list.replaceChildren(...favoriteChoices(row, id, favorites, list));
      list.children[shown.length]?.focus();
    });
    choices.push(more);
  }
  return choices;
}

/** Updates the errors of the open device while typing. */
let quickErrors = [];

/* ---------- page ---------- */

/** The search starts when the devices or the switches tab is opened the first time, not with the settings. */
function showTab(tab) {
  for (const [name, tabElement, content] of [
    ["settings", settingsTab, settingsElement],
    ["devices", devicesTab, overviewElement],
    ["quick", quickTab, quickElement],
  ]) {
    tabElement.setAttribute("aria-selected", String(name === tab));
    content.classList.toggle("d-none", name !== tab);
  }
  rescanButton.classList.toggle("d-none", tab === "settings");
  progressElement.hidden = tab === "settings";
  errorElement.hidden = tab === "settings";
  applyAccent();
  if (tab === "settings") {
    renderHead();
    renderSettings();
    return;
  }
  if (!scanStarted) {
    scan();
  }
  if (tab === "quick") {
    renderQuickSelects();
  } else {
    renderOverview();
  }
}

document.querySelectorAll("[data-text]").forEach((item) => (item.textContent = t[item.dataset.text]));
rescanButton.prepend(icon("search", 18));
rescanButton.setAttribute("aria-label", t.rescan);
rescanButton.addEventListener("click", scan);
settingsTab.addEventListener("click", () => showTab("settings"));
devicesTab.addEventListener("click", () => showTab("devices"));
quickTab.addEventListener("click", () => showTab("quick"));
homebridge.addEventListener("device", ({ data }) => {
  if (data.scanId === scanId && !discovered.some((device) => device.serialNumber === data.serialNumber)) {
    discovered.push(data);
    renderOverview();
    renderQuickSelects();
  }
});
homebridge.addEventListener("scan-done", ({ data }) => {
  if (data.scanId === scanId) {
    scanDone(data);
  }
});
// the styles of the Homebridge UI may arrive after this script
homebridge.addEventListener("ready", applyAccent);

if (pluginConfig.length === 0) {
  // not configured yet: the defaults, so the configuration can be saved right away
  configChanged();
}
updateSaveButton();
showTab("settings");

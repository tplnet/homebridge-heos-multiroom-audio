import type { CharacteristicValue, Logger, PlatformAccessory, Service } from "homebridge";

import type { DenonAudioPlatform } from "./platform.js";

import { DOMParser } from "@xmldom/xmldom";
import { PromiseTimeoutException } from "./promiseTimeoutException.js";
import { CommandFailedException, ConnectionTimeoutException, DefaultInput, IDenonClient, Playing, RaceStatus, ResponseTimeoutException } from "./denonClient.js";
import * as DenonProtocol from "./denonProtocol.js";
import * as CustomLogging from "./customLogging.js";
import type { DeviceConfig, FavoriteSwitch, InputConfig, QuickSelectSwitch } from "./config.js";
import { favoriteNumber, isOtherStation, isStation, type FavoriteStation, type NowPlaying } from "./favorites.js";
import { sanitizeAccessoryName } from "./discovery.js";
import { fromDeviceVolume, toDeviceVolume } from "./volumeLimit.js";

/**
 * Platform Accessory
 * An instance of this class is created for each accessory your platform registers
 * Each accessory may expose multiple services of different service types.
 */
export class DenonAudioAccessory {
  private static readonly CALLBACK_TIMEOUT = 1500;
  /** Commands the device refuses within this time after a logged refusal are summarized in one line. */
  static REFUSAL_SUMMARY_WINDOW = 10_000;
  private static readonly API_CONNECT_TIMEOUT = 5 * 1000;
  private static readonly API_RESPONSE_TIMEOUT = 1 * 1000;
  private static readonly DEFAULT_VOLUME_STEP_SIZE = 2;
  private static readonly DEFAULT_POWER_ON_FAVORITE = 1;
  // after switching, devices report the old state for a moment; HomeKit gets the new state during this time
  private static readonly POWER_STATE_SETTLE_TIME = 5 * 1000;
  // includes the time to connect to the device and to look up the player id
  private static readonly INPUT_QUERY_TIMEOUT = 15 * 1000;
  /**
   * Delays for reading the inputs again if they couldn't be read at startup (e.g. a speaker that was just switched on
   * answers the discovery before HEOS CLI is ready). Without a retry they would only be read at the next query of the
   * Home app. After the last attempt, the next query of the Home app still triggers a read.
   */
  static INPUT_RETRY_DELAYS = [30_000, 60_000, 120_000, 300_000];
  private static readonly DEFAULT_VOLUME_LIMIT = 99;
  /** Right after a Quick Select slot started, some devices still report the source from before. */
  static QUICK_SELECT_SETTLE_TIME = 3000;
  /** Pause after a change reported by the device, before reading what it plays (ms). */
  static NOW_PLAYING_DELAY = 300;
  /** The HEOS favorites come from the internet: how often and when (ms) they are read again if that fails at the start. */
  static readonly FAVORITES_RETRIES = 5;
  static FAVORITES_RETRY_DELAY = 60_000;

  private readonly platform: DenonAudioPlatform;
  private readonly accessory: PlatformAccessory;
  private readonly denonClient: IDenonClient;
  private readonly informationService: Service;
  private readonly tvService: Service;
  private readonly speakerService: Service;
  private readonly inputServices: Service[] = [];
  /** Switches in Apple Home for Quick Selects and HEOS favorites. */
  private readonly switches = new Map<SourceSwitch, Service>();
  /** The switch used last to start something, until something else is chosen. */
  private activeSwitch: ActiveSwitch | undefined;
  private readonly rawLog: Logger;
  private readonly log: Logger;

  private readonly name: string;
  private ip: string;
  /** The first read of the device description (never rejects). */
  private readonly metadataRead: Promise<void>;
  private readonly serialNumber: string;
  private readonly controlMode: DenonProtocol.ControlMode;
  private readonly volumeStepSize: number;
  private readonly volumeLimit: number | undefined;

  private readonly configuredInputs: InputConfig[];
  private powerOnFavorite = 0;
  private powerOnQuickSelect = 0;
  /** Debug log of this device (config option "debug"). */
  private readonly debugLog: boolean;
  private configuredInputsByIdentifier: Map<number, ConfiguredInput> = new Map();
  private configuredInputsByInputId: Map<string, ConfiguredInput> = new Map();
  private unknownInput: ConfiguredInput;

  private lastSetVolume: number | undefined;
  private targetMediaState: Playing | undefined;

  private volumeChangeOngoing = false;
  private pendingActive: { value: boolean; until: number } | undefined;
  private powerChangeInProgress = false;
  private powerChangeNumber = 0;
  /** The power change running in the background (for tests). */
  private powerChange: Promise<void> | undefined;
  private playingChangeOngoing = false;

  constructor(platform: DenonAudioPlatform, accessory: PlatformAccessory, config: DeviceConfig, log: Logger) {
    log.debug("Initializing DenonAudioAccessory...");

    this.platform = platform;
    this.accessory = accessory;
    this.rawLog = log;
    this.debugLog = config.debug === true;
    this.log = new CustomLogging.LoggerPrefixWrapper(this.rawLog, accessory.displayName, this.debugLog);
    if (this.debugLog) {
      this.log.info("Debug log is on for this device: commands and answers are written to the log. Switch it off in the settings when you are done.");
    }

    this.name = accessory.displayName;
    this.ip = config.ip;
    this.serialNumber = config.serialNumber;
    if (!(config.controlProtocol in DenonProtocol.CONTROL_MODE_BY_NAME)) {
      throw new Error(`Unknown control protocol '${config.controlProtocol}'. Expected one of: ${Object.keys(DenonProtocol.CONTROL_MODE_BY_NAME).join(", ")}`);
    }
    this.controlMode = DenonProtocol.CONTROL_MODE_BY_NAME[config.controlProtocol];

    if (config.volumeLimitEnabled) {
      const volumeLimit = config.volumeLimit ?? DenonAudioAccessory.DEFAULT_VOLUME_LIMIT;
      if (!Number.isInteger(volumeLimit) || volumeLimit < 0 || volumeLimit > 99) {
        throw new Error("Volume limit must be between 0 and 99");
      }
      this.volumeLimit = volumeLimit;
    }

    const volumeStepSize = config.volumeStepSize ?? DenonAudioAccessory.DEFAULT_VOLUME_STEP_SIZE;
    if (!Number.isInteger(volumeStepSize) || volumeStepSize < 1 || volumeStepSize > 10) {
      throw new Error("Volume step size must be between 1 and 10");
    }
    this.volumeStepSize = volumeStepSize;

    // the category only sets the icon in the Home app; the functions come from the Television service
    accessory.category =
      this.controlMode === DenonProtocol.ControlMode.HEOSCLI ? this.platform.api.hap.Categories.SPEAKER : this.platform.api.hap.Categories.AUDIO_RECEIVER;

    // add information service
    this.informationService = this.accessory.getService(this.platform.Service.AccessoryInformation)!;
    this.informationService.getCharacteristic(this.platform.Characteristic.Identify).onSet(this.setIdentify.bind(this));
    this.informationService.setCharacteristic(this.platform.Characteristic.Name, this.name);
    this.informationService.setCharacteristic(this.platform.Characteristic.SerialNumber, this.serialNumber);
    this.informationService.setCharacteristic(this.platform.Characteristic.Manufacturer, "unknown");
    this.informationService.setCharacteristic(this.platform.Characteristic.Model, "unknown");
    this.informationService.setCharacteristic(this.platform.Characteristic.FirmwareRevision, "unknown");
    this.metadataRead = this.fetchMetadataAios();

    // add tv service
    this.tvService = this.accessory.getService(`${this.name} TV`) || this.accessory.addService(this.platform.Service.Television, `${this.name} TV`);
    this.tvService.setCharacteristic(this.platform.Characteristic.ConfiguredName, this.name);
    this.tvService.setCharacteristic(this.platform.Characteristic.SleepDiscoveryMode, this.platform.Characteristic.SleepDiscoveryMode.ALWAYS_DISCOVERABLE);
    this.tvService.getCharacteristic(this.platform.Characteristic.Active).onGet(this.getActive.bind(this)).onSet(this.setActive.bind(this));
    this.tvService
      .getCharacteristic(this.platform.Characteristic.ActiveIdentifier)
      .onGet(this.getActiveIdentifier.bind(this))
      .onSet(this.setActiveIdentifier.bind(this));
    if (this.controlMode !== DenonProtocol.ControlMode.AVRCONTROL) {
      this.tvService.getCharacteristic(this.platform.Characteristic.CurrentMediaState).onGet(this.getCurrentMediaState.bind(this));
      this.tvService
        .getCharacteristic(this.platform.Characteristic.TargetMediaState)
        .onGet(this.getTargetMediaState.bind(this))
        .onSet(this.setTargetMediaState.bind(this));
    }
    this.tvService.getCharacteristic(this.platform.Characteristic.RemoteKey).onSet(this.setRemoteKey.bind(this));

    // add speaker service
    this.speakerService =
      this.accessory.getService(`${this.name} Speaker`) || this.accessory.addService(this.platform.Service.TelevisionSpeaker, `${this.name} Speaker`);
    this.speakerService.getCharacteristic(this.platform.Characteristic.Mute).onGet(this.getMute.bind(this)).onSet(this.setMute.bind(this));
    this.speakerService.getCharacteristic(this.platform.Characteristic.Volume).onGet(this.getVolume.bind(this)).onSet(this.setVolume.bind(this));
    this.speakerService.getCharacteristic(this.platform.Characteristic.VolumeSelector).onSet(this.setVolumeSelector.bind(this));
    this.speakerService.setCharacteristic(this.platform.Characteristic.VolumeControlType, this.platform.Characteristic.VolumeControlType.ABSOLUTE);
    this.speakerService.setCharacteristic(this.platform.Characteristic.Active, this.platform.Characteristic.Active.ACTIVE);
    // Link the speaker to the TV, so the Home app shows it as part of the TV instead of a separate tile.
    if (!this.tvService.linkedServices.includes(this.speakerService)) {
      this.tvService.addLinkedService(this.speakerService);
    }

    // choose appropriate client
    this.denonClient = new DenonProtocol.CLIENT_MAP[this.controlMode](
      this.serialNumber,
      this.name,
      this.ip,
      DenonAudioAccessory.API_CONNECT_TIMEOUT,
      DenonAudioAccessory.API_RESPONSE_TIMEOUT,
      this.log.debug.bind(this.log),
      this.callbackActive.bind(this),
      this.callbackMute.bind(this),
      this.callbackVolume.bind(this),
      this.callbackInput.bind(this),
    );

    const powerOnFavorite = config.powerOnFavorite ?? DenonAudioAccessory.DEFAULT_POWER_ON_FAVORITE;
    if (!Number.isInteger(powerOnFavorite) || powerOnFavorite < 0) {
      throw new Error("Power on favorite must be 0 (disabled) or the number of a HEOS favorite (1, 2, …)");
    }
    this.denonClient.setPowerOnFavorite?.(powerOnFavorite, (message) => this.log.info(message));
    this.powerOnFavorite = powerOnFavorite;
    const powerOnQuickSelect = config.powerOnQuickSelect ?? 0;
    if (!Number.isInteger(powerOnQuickSelect) || powerOnQuickSelect < 0 || powerOnQuickSelect > 6) {
      throw new Error("Power on Quick Select must be 0 (use the HEOS favorite) or a Quick Select slot from 1 to 6");
    }
    this.denonClient.setPowerOnQuickSelect?.(powerOnQuickSelect);
    this.powerOnQuickSelect = powerOnQuickSelect;

    this.addQuickSelectSwitches(config.quickSelectSwitches ?? []);
    this.addFavoriteSwitches(config.favoriteSwitches ?? []);

    // entries without input ID or name are ignored (the settings form can add an empty entry by itself)
    this.configuredInputs = (config.inputs ?? []).filter((input) => typeof input?.inputID === "string" && input.inputID.trim() && typeof input.name === "string" && input.name.trim());
    this.unknownInput = new ConfiguredInput("unknown", "Unknown Input", false, 0, false);

    this.log.info("Finished initializing accessory.");
  }

  /**
   * Creates the input services. Must be called (and awaited) before the accessory is published.
   *
   * Order: inputs from the configuration, inputs reported by the device (shown in the input list unless inputs are
   * configured), sources that are only displayed as current input (hidden), and "Unknown Input".
   * If the device can't list its inputs, all known inputs of the protocol are added (hidden) instead.
   */
  /**
   * Checks that what is started when switching on exists: the Quick Select slot (powerOnQuickSelect) on the device
   * or the HEOS favorite (powerOnFavorite) in the HEOS account.
   * Only for protocols that start a favorite (HEOS CLI); problems are logged as warnings, nothing is changed.
   */
  async checkPowerOnSource() {
    try {
      if (this.debugLog) {
        await this.logFavoritesAndQuickSelects();
      }
      await this.checkPowerOnFavoriteOrQuickSelect();
      await this.checkQuickSelectSwitches();
      await this.checkFavoriteSwitches();
    } finally {
      this.favoritesRead = undefined;
      this.quickSelectsRead = undefined;
    }
  }

  /** Favorites / Quick Select slots read once per check (the debug log and the check use the same answer). */
  private favoritesRead: Promise<string[]> | undefined;
  private quickSelectsRead: Promise<string[]> | undefined;

  private readFavorites(): Promise<string[]> {
    // the favorite switches need the stations: read once for both
    const read = async () =>
      this.watchesStations() ? (await this.readFavoriteStations()).map(({ name }, index) => name || `Favorite ${index + 1}`) : this.denonClient.getFavorites!();
    this.favoritesRead ??= this.withTimeout(read(), DenonAudioAccessory.INPUT_QUERY_TIMEOUT);
    return this.favoritesRead;
  }

  private readQuickSelects(): Promise<string[]> {
    this.quickSelectsRead ??= this.withTimeout(this.denonClient.getQuickSelects!(), DenonAudioAccessory.INPUT_QUERY_TIMEOUT);
    return this.quickSelectsRead;
  }

  private async checkPowerOnFavoriteOrQuickSelect() {
    if (!this.denonClient.setPowerOnFavorite) {
      return;
    }
    if (this.powerOnQuickSelect > 0) {
      await this.checkPowerOnQuickSelect();
      return;
    }
    if (!this.denonClient.getFavorites || this.powerOnFavorite === 0) {
      return;
    }
    let favorites: string[];
    try {
      favorites = await this.readFavorites();
    } catch (error) {
      this.log.debug(`Could not read the HEOS favorites (${error instanceof Error ? error.message : error}).`);
      return;
    }
    if (favorites.length === 0) {
      this.log.warn(
        `There are no HEOS favorites. Switching on without a source can't start favorite ${this.powerOnFavorite}: add a favorite in the HEOS app (Music → Favorites).`,
      );
    } else if (this.powerOnFavorite > favorites.length) {
      this.log.warn(
        `Power on favorite ${this.powerOnFavorite} doesn't exist: the HEOS app has ${favorites.length} favorite(s). Choose a number from 1 to ${favorites.length} in the settings (or 0 to disable it).`,
      );
    } else {
      this.log.debug(`Switching on without a source starts HEOS favorite ${this.powerOnFavorite}: ${favorites[this.powerOnFavorite - 1]}`);
    }
  }

  /** Debug log of a device: writes the HEOS favorites and Quick Select slots the device reports. */
  private async logFavoritesAndQuickSelects() {
    const describe = (names: string[]) => names.map((name, index) => `${index + 1}: ${name}`).join(", ") || "none";
    if (this.denonClient.getFavorites) {
      try {
        const favorites = await this.readFavorites();
        this.log.info(`HEOS favorites reported by the device: ${describe(favorites)}`);
      } catch (error) {
        this.log.info(`Could not read the HEOS favorites (${error instanceof Error ? error.message : error}).`);
      }
    }
    if (this.denonClient.getQuickSelects) {
      try {
        const slots = await this.readQuickSelects();
        this.log.info(`Quick Select slots reported by the device: ${describe(slots)}`);
      } catch (error) {
        this.log.info(`Could not read the Quick Select slots (${error instanceof Error ? error.message : error}).`);
      }
    }
  }

  private async checkQuickSelectSwitches() {
    const used = [...this.switches.keys()].flatMap(({ slot }) => slot ?? []);
    if (used.length === 0 || !this.denonClient.getQuickSelects) {
      return;
    }
    const count = await this.readQuickSelects().then((slots) => slots.length, () => undefined);
    const missing = used.filter((slot) => count !== undefined && slot > count);
    if (missing.length > 0) {
      this.log.warn(`Quick Select ${missing.join(", ")} has a switch in Apple Home, but the device only has ${count} slot(s). Switch it off on the tab "Switches" of the settings.`);
    }
  }

  /** Reads the favorites at the start, so that there is a list to use if the HEOS account doesn't answer later. */
  private async checkFavoriteSwitches(retries = DenonAudioAccessory.FAVORITES_RETRIES) {
    if (!this.watchesStations()) {
      return;
    }
    this.scheduleNowPlaying();
    let favorites: FavoriteStation[];
    try {
      const justRead = await this.favoritesRead?.then(() => true, () => false);
      favorites = justRead && this.favoriteStations ? this.favoriteStations.list : await this.withTimeout(this.readFavoriteStations(), DenonAudioAccessory.INPUT_QUERY_TIMEOUT);
    } catch (error) {
      const reason = error instanceof Error ? error.message : error;
      if (retries === DenonAudioAccessory.FAVORITES_RETRIES) {
        this.log.warn(
          `The HEOS favorites could not be read (${reason}). The device loads them from the HEOS account over the internet, and sometimes that fails. It also has to be signed in to the account in the HEOS app. Trying again every minute for a while.`,
        );
      } else {
        this.log.debug(`The HEOS favorites could still not be read (${reason}).`);
      }
      if (retries > 0) {
        setTimeout(() => void this.checkFavoriteSwitches(retries - 1), DenonAudioAccessory.FAVORITES_RETRY_DELAY).unref?.();
      }
      return;
    }
    if (retries < DenonAudioAccessory.FAVORITES_RETRIES) {
      this.log.info("The HEOS favorites could be read now.");
    }
    const missing = [...this.switches.keys()].filter(({ station }) => station && favoriteNumber(favorites, station) === 0);
    for (const { label } of missing) {
      this.log.warn(`${label} has a switch in Apple Home, but is no longer in your HEOS favorites. Add it again in the HEOS app, or remove the switch on the tab "Switches" of the settings.`);
    }
  }

  /** Checks that the Quick Select slot started when switching on exists on the device. */
  private async checkPowerOnQuickSelect() {
    if (!this.denonClient.getQuickSelects) {
      return;
    }
    let slots: string[];
    try {
      slots = await this.readQuickSelects();
    } catch (error) {
      this.log.debug(`Could not read the Quick Select slots (${error instanceof Error ? error.message : error}).`);
      return;
    }
    if (this.powerOnQuickSelect > slots.length) {
      this.log.warn(
        `Power on Quick Select ${this.powerOnQuickSelect} doesn't exist: the device has ${slots.length} Quick Select slot(s). Choose a slot from 1 to ${slots.length} in the settings (or 0 to start the HEOS favorite instead).`,
      );
    } else {
      this.log.debug(`Switching on without a source starts Quick Select ${this.powerOnQuickSelect}: ${slots[this.powerOnQuickSelect - 1]}`);
    }
  }

  /** Services of the device itself, not accessories of the bridge: they appear without pairing anything again. */
  private addQuickSelectSwitches(switches: QuickSelectSwitch[]) {
    if (switches.length === 0) {
      return;
    }
    if (!this.denonClient.startQuickSelect) {
      this.log.warn("Quick Select switches need the protocol HEOS CLI or Hybrid. They are left out for this device.");
      return;
    }
    const names = switches.map(({ slot, name }) => {
      const displayName = sanitizeAccessoryName(name, `${sanitizeAccessoryName(this.name, "HEOS")} ${slot}`);
      this.addSwitch({ key: `quickselect-${slot}`, label: `Quick Select ${slot}`, slot, start: () => this.denonClient.startQuickSelect!(slot) }, displayName);
      return `${slot}: ${displayName}`;
    });
    this.log.info(`Quick Select switches in Apple Home: ${names.join(", ")}`);
  }

  private addFavoriteSwitches(switches: FavoriteSwitch[]) {
    if (switches.length === 0) {
      return;
    }
    if (!this.denonClient.startFavorite) {
      this.log.warn("Favorite switches need the protocol HEOS CLI or Hybrid. They are left out for this device.");
      return;
    }
    const names = switches.map(({ station, name }) => {
      const displayName = sanitizeAccessoryName(name, sanitizeAccessoryName(`${station.name} ${this.name}`, "HEOS Favorite"));
      const label = `HEOS favorite "${station.name || displayName}"`;
      const item: SourceSwitch = {
        key: `favorite-${station.mid}`,
        label,
        station,
        // looked up each time: the order of the favorites can change in the HEOS app
        find: async () => favoriteNumber(await this.readFavoriteStations(true), station),
        start: (preset) => this.denonClient.startFavorite!(preset!, label),
      };
      this.addSwitch(item, displayName);
      return displayName;
    });
    this.log.info(`Favorite switches in Apple Home: ${names.join(", ")}`);
    this.denonClient.setPlaybackListener?.(() => this.scheduleNowPlaying());
  }

  private addSwitch(item: SourceSwitch, displayName: string) {
    const { Characteristic, Service } = this.platform;
    const service = this.accessory.addService(Service.Switch, displayName, item.key);
    // the Home app takes the name of a single service from ConfiguredName
    service.addOptionalCharacteristic(Characteristic.ConfiguredName);
    service.setCharacteristic(Characteristic.ConfiguredName, displayName);
    service
      .getCharacteristic(Characteristic.On)
      .onGet(() => this.getSwitchOn(item))
      .onSet((value) => this.setSwitchOn(item, value === true || value === 1));
    this.switches.set(item, service);
  }

  /**
   * A Quick Select switch is only on if it was started with the switch (what is on a slot can't be read). A favorite
   * switch follows its station, however it was started.
   */
  private isSwitchOn(item: SourceSwitch): boolean {
    const active = this.activeSwitch;
    if (active?.starting) {
      return active.key === item.key;
    }
    const started = active !== undefined && active.key === item.key && active.matches && active.playing;
    if (!item.station || !this.nowPlaying) {
      return started;
    }
    const switchedOff = this.pendingActive?.value === false && Date.now() < this.pendingActive.until;
    return !switchedOff && this.nowPlaying.playing && (started || isStation(item.station, this.nowPlaying));
  }

  private updateSwitches() {
    for (const [item, service] of this.switches) {
      service.updateCharacteristic(this.platform.Characteristic.On, this.isSwitchOn(item));
    }
  }

  private clearActiveSwitch() {
    this.activeSwitch = undefined;
    this.updateSwitches();
  }

  private getSwitchOn(item: SourceSwitch): boolean {
    if (this.unreachable) {
      throw new this.platform.api.hap.HapStatusError(this.platform.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    }
    if (item.station) {
      this.scheduleNowPlaying(); // e.g. changed while the connection was lost
    }
    return this.isSwitchOn(item);
  }

  /** On plays the Quick Select or favorite, off switches the device off. */
  private async setSwitchOn(item: SourceSwitch, on: boolean) {
    this.log.debug(`${item.label} switch set to ${on}`);
    if (on === this.isSwitchOn(item)) {
      // also: a scene that switches this one off while something else is chosen must not stop the music
      return;
    }
    if (!on) {
      await this.setActive(this.platform.Characteristic.Active.INACTIVE);
      this.tvService.updateCharacteristic(this.platform.Characteristic.Active, this.platform.Characteristic.Active.INACTIVE);
      return;
    }
    const active: ActiveSwitch = { key: item.key, starting: true, playing: true, matches: true };
    this.activeSwitch = active;
    // a moment later, otherwise the Home app would get the new state before the answer to its command
    setTimeout(() => this.updateSwitches(), 0);
    try {
      const preset = await this.findFavorite(item);
      if (active !== this.activeSwitch) {
        return;
      }
      await this.changePower(true, async () => {
        const started = await item.start(preset);
        if (active !== this.activeSwitch) {
          return;
        }
        if (!started) {
          this.clearActiveSwitch();
          // this power change is over: from now on the device itself tells whether it is on
          this.powerChangeNumber++;
          this.powerChangeInProgress = false;
          this.pendingActive = undefined;
          await this.showDevicePower();
          return;
        }
        if (this.watchesStations()) {
          this.nowPlaying = undefined; // from before the start
          await this.readNowPlaying();
          if (active !== this.activeSwitch) {
            return;
          }
          if (this.playsWrongStation(item)) {
            this.log.warn(`${item.label} has moved in the list of the HEOS favorites, so another station was started. Stopping it. Please try again.`);
            await this.setActive(this.platform.Characteristic.Active.INACTIVE);
            this.tvService.updateCharacteristic(this.platform.Characteristic.Active, this.platform.Characteristic.Active.INACTIVE);
            return;
          }
        }
        active.starting = false;
        this.updateSwitches();
        const timer = setTimeout(async () => {
          active.sourceKey = await this.denonClient.getSourceKey?.().catch(() => undefined);
        }, DenonAudioAccessory.QUICK_SELECT_SETTLE_TIME);
        timer.unref?.();
      });
      this.tvService.updateCharacteristic(this.platform.Characteristic.Active, this.platform.Characteristic.Active.ACTIVE);
    } catch (error) {
      if (active === this.activeSwitch) {
        this.clearActiveSwitch();
      }
      throw error;
    }
  }

  /** The HEOS favorites as read last; `outdated` if the device didn't answer since then. */
  private favoriteStations: { list: FavoriteStation[]; outdated: boolean } | undefined;

  /** Reads the HEOS favorites. With `orLast`, the list read last is used if the device doesn't answer. */
  private async readFavoriteStations(orLast = false): Promise<FavoriteStation[]> {
    try {
      this.favoriteStations = { list: await this.denonClient.getFavoriteStations!(), outdated: false };
    } catch (error) {
      if (!orLast || !this.favoriteStations) {
        throw error;
      }
      this.log.info(`The device didn't send its HEOS favorites (${error instanceof Error ? error.message : error}). Using the list read before.`);
      this.favoriteStations.outdated = true;
    }
    return this.favoriteStations.list;
  }

  /** The number came from an old list and the order of the favorites was changed since then: another station plays. */
  private playsWrongStation({ station }: SourceSwitch): boolean {
    const { nowPlaying, favoriteStations } = this;
    return Boolean(station && nowPlaying && favoriteStations?.outdated && isOtherStation(station, nowPlaying, favoriteStations.list));
  }

  /**
   * Looks up the number of the favorite. If it is gone, the switch reports an error instead of starting another station.
   * If the answer takes longer than HomeKit should wait, or fails, the start goes on with it in the background.
   */
  private async findFavorite(item: SourceSwitch): Promise<(() => Promise<number>) | undefined> {
    if (!item.find) {
      return undefined;
    }
    const lookup = item.find().then((number) => {
      if (number === 0) {
        throw new FavoriteMissingException(`${item.label} is no longer in your HEOS favorites. Add it again in the HEOS app, or remove the switch on the tab "Switches" of the settings.`);
      }
      return number;
    });
    const missing = await this.withTimeout(lookup, DenonAudioAccessory.CALLBACK_TIMEOUT).then(
      () => undefined,
      (error) => (error instanceof FavoriteMissingException ? error : undefined),
    );
    if (missing) {
      this.log.warn(missing.message);
      throw new this.platform.api.hap.HapStatusError(this.platform.api.hap.HAPStatus.RESOURCE_DOES_NOT_EXIST);
    }
    return () => lookup;
  }

  /** The source changed: the switch is only on while its Quick Select or favorite is played. */
  private async checkActiveSwitch() {
    const active = this.activeSwitch;
    if (!active?.sourceKey) {
      return;
    }
    const key = await this.denonClient.getSourceKey?.().catch(() => undefined);
    if (key !== undefined && active === this.activeSwitch) {
      active.matches = key === active.sourceKey;
      this.updateSwitches();
    }
  }

  /** What the device plays; only read if there are favorite switches. Undefined: not known. */
  private nowPlaying: NowPlaying | undefined;
  private nowPlayingTimer: NodeJS.Timeout | undefined;
  private nowPlayingRead = 0;

  private watchesStations(): boolean {
    return this.denonClient.getNowPlaying !== undefined && [...this.switches.keys()].some((item) => item.station);
  }

  /** The device reports several changes in a row: they are read once. */
  private scheduleNowPlaying() {
    if (this.nowPlayingTimer || !this.watchesStations()) {
      return;
    }
    this.nowPlayingTimer = setTimeout(() => {
      this.nowPlayingTimer = undefined;
      void this.readNowPlaying();
    }, DenonAudioAccessory.NOW_PLAYING_DELAY);
    this.nowPlayingTimer.unref?.();
  }

  private async readNowPlaying() {
    const read = ++this.nowPlayingRead;
    try {
      const nowPlaying = await this.denonClient.getNowPlaying!();
      if (read === this.nowPlayingRead) {
        this.nowPlaying = nowPlaying;
        this.updateSwitches();
      }
    } catch (error) {
      this.log.debug(`Could not read what is playing (${error instanceof Error ? error.message : error}).`);
    }
  }

  async setupInputs() {
    await this.readInputs();
    if (this.controlMode !== DenonProtocol.ControlMode.HEOSCLI) {
      // the model decides on the icon, which has to be set before the accessory is published
      await this.metadataRead;
    }
  }

  private async readInputs() {
    let deviceInputs: DefaultInput[] | undefined;
    try {
      deviceInputs = await this.withTimeout(this.denonClient.getInputSources(), DenonAudioAccessory.INPUT_QUERY_TIMEOUT);
    } catch (error) {
      this.log.info(`Could not read the inputs from the device (${error instanceof Error ? error.message : error}). Using the default input list.`);
    }

    const inputs: ConfiguredInput[] = [];
    const canonical = (inputID: string) => this.denonClient.canonicalInputID?.(inputID) ?? inputID;
    const isKnown = (inputID: string) => inputs.some((input) => canonical(input.inputID) === canonical(inputID));
    const add = (inputID: string, displayName: string, showInList: boolean, userDefined: boolean) => {
      if (isKnown(inputID)) {
        return;
      }
      inputs.push(new ConfiguredInput(inputID, sanitizeAccessoryName(displayName, inputID), showInList, inputs.length + 1, userDefined));
    };

    for (const input of this.configuredInputs) {
      if (isKnown(input.inputID)) {
        this.log.warn(`Duplicate input ID found in configuration: ${input.inputID}. Skipping this input.`);
        continue;
      }
      add(input.inputID, input.name, input.showInList ?? true, true);
    }

    if (deviceInputs) {
      this.inputsFromDevice = true;
      const showDeviceInputs = this.configuredInputs.length === 0;
      deviceInputs.forEach((input) => add(input.inputID, input.displayName, showDeviceInputs, false));
      this.denonClient.displayOnlyInputs.forEach((input) => add(input.inputID, input.displayName, false, false));
      this.log.info(`Inputs reported by the device: ${deviceInputs.map((input) => `${input.displayName} (${input.inputID})`).join(", ") || "none"}`);
    } else {
      this.denonClient.defaultInputs.forEach((input) => add(input.inputID, input.displayName, false, false));
      this.scheduleInputRetry(0);
    }

    this.unknownInput = new ConfiguredInput("unknown", "Unknown Input", false, inputs.length + 1, false);
    inputs.push(this.unknownInput);

    for (const input of inputs) {
      this.configuredInputsByInputId.set(input.inputID, input);
      this.configuredInputsByInputId.set(canonical(input.inputID), input);
      this.configuredInputsByIdentifier.set(input.identifier, input);

      const inputService =
        this.accessory.getService(`${this.name} Input ${input.inputID}`) ||
        this.accessory.addService(this.platform.Service.InputSource, `${this.name} Input ${input.inputID}`, input.inputID);
      inputService.setCharacteristic(this.platform.Characteristic.Identifier, input.identifier);
      inputService.setCharacteristic(this.platform.Characteristic.ConfiguredName, input.displayName);
      inputService.setCharacteristic(this.platform.Characteristic.InputSourceType, this.platform.Characteristic.InputSourceType.OTHER);
      inputService.setCharacteristic(this.platform.Characteristic.IsConfigured, this.platform.Characteristic.IsConfigured.CONFIGURED);
      inputService.setCharacteristic(
        this.platform.Characteristic.CurrentVisibilityState,
        input.showInList ? this.platform.Characteristic.CurrentVisibilityState.SHOWN : this.platform.Characteristic.CurrentVisibilityState.HIDDEN,
      );
      this.tvService.addLinkedService(inputService);
      this.inputServices.push(inputService);
    }

    const shown = inputs.filter((input) => input.showInList).map((input) => input.displayName);
    this.log.info(`Added ${inputs.length} input services (shown in the input list: ${shown.join(", ") || "none"}).`);
    // not awaited: must not delay publishing the accessory
    void this.checkPowerOnSource();
  }

  /** The device didn't answer (switched off at the mains, out of the network …): logged once, not at every query. */
  private unreachable = false;
  /** The inputs were read from the device (false: default list because the device wasn't reachable at startup). */
  private inputsFromDevice = false;
  private inputRefresh: Promise<void> | undefined;

  private static isConnectionError(error: unknown): boolean {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    return (
      error instanceof ConnectionTimeoutException ||
      code === "ECONNREFUSED" ||
      code === "EHOSTUNREACH" ||
      code === "ENETUNREACH" ||
      code === "EHOSTDOWN" ||
      code === "ECONNRESET"
    );
  }

  private refusalWindowOpen = false;
  private refusalsInWindow = 0;

  /**
   * Logs a failed command. A command the device refused (e.g. "Processing previous command" while it is busy) gets one
   * short warning with the reason the device gave; further refusals in the next seconds are summarized in one line.
   * Other errors are logged as errors, as before.
   */
  private logCommandError(action: string, error: unknown) {
    if (DenonAudioAccessory.isConnectionError(error)) {
      this.markUnreachable(error as Error, action);
      return;
    }
    if (error instanceof ResponseTimeoutException) {
      this.log.warn(`The device didn't answer in time while ${action} (${error.message.replace(/\.$/, "")}).`);
      return;
    }
    if (!(error instanceof CommandFailedException)) {
      this.log.error(`An error occurred while ${action}.`, error);
      return;
    }
    if (this.refusalWindowOpen) {
      this.refusalsInWindow++;
      this.log.debug(`The device refused ${action} (${error.reason}).`);
      return;
    }
    this.log.warn(`The device refused ${action} (${error.reason}).`);
    this.refusalWindowOpen = true;
    this.refusalsInWindow = 0;
    const timer = setTimeout(() => {
      this.refusalWindowOpen = false;
      if (this.refusalsInWindow > 0) {
        const count = this.refusalsInWindow;
        this.log.warn(`The device refused ${count} more command${count === 1 ? "" : "s"} right after that (details in the debug log).`);
      }
    }, DenonAudioAccessory.REFUSAL_SUMMARY_WINDOW);
    timer.unref?.();
  }

  private markUnreachable(error: Error, context: string) {
    if (!this.unreachable) {
      this.unreachable = true;
      this.log.warn(`The device is not reachable (${error.message}). Apple Home shows "No Response" until it is back; the plugin keeps trying.`);
    }
    this.log.debug(`Still not reachable: ${context}`, error.message);
  }

  private markReachable() {
    if (this.unreachable) {
      this.unreachable = false;
      this.log.info("The device is reachable again.");
    }
    if (!this.inputsFromDevice && this.inputServices.length > 0) {
      this.inputRefresh ??= this.refreshInputsFromDevice().finally(() => (this.inputRefresh = undefined));
    }
  }

  /** Reads the inputs again after a delay, until they could be read or all attempts are used. */
  private scheduleInputRetry(attempt: number) {
    const delay = DenonAudioAccessory.INPUT_RETRY_DELAYS[attempt];
    if (delay === undefined) {
      this.log.debug("Could not read the inputs after several attempts; they are read at the next query of the Home app.");
      return;
    }
    const timer = setTimeout(async () => {
      if (this.inputsFromDevice) {
        return;
      }
      this.inputRefresh ??= this.refreshInputsFromDevice().finally(() => (this.inputRefresh = undefined));
      await this.inputRefresh;
      if (!this.inputsFromDevice) {
        this.scheduleInputRetry(attempt + 1);
      }
    }, delay);
    timer.unref?.();
  }

  /**
   * The device wasn't reachable at startup, so the inputs came from the default list (all hidden). Once it answers,
   * its inputs are read and shown – only the existing input services are updated, nothing is added to the accessory.
   */
  private async refreshInputsFromDevice() {
    let deviceInputs: DefaultInput[] | undefined;
    try {
      deviceInputs = await this.withTimeout(this.denonClient.getInputSources(), DenonAudioAccessory.INPUT_QUERY_TIMEOUT);
    } catch (error) {
      this.log.debug(`Could not read the inputs yet (${error instanceof Error ? error.message : error}).`);
      return;
    }
    if (!deviceInputs) {
      return;
    }
    this.inputsFromDevice = true;
    const show = this.configuredInputs.length === 0;
    for (const deviceInput of deviceInputs) {
      const input = this.configuredInputsByInputId.get(deviceInput.inputID);
      const service = this.accessory.getService(`${this.name} Input ${deviceInput.inputID}`);
      if (!input || input.userDefined || !service) {
        continue;
      }
      input.displayName = sanitizeAccessoryName(deviceInput.displayName, deviceInput.inputID);
      input.showInList = show;
      service.updateCharacteristic(this.platform.Characteristic.ConfiguredName, input.displayName);
      service.updateCharacteristic(
        this.platform.Characteristic.CurrentVisibilityState,
        show ? this.platform.Characteristic.CurrentVisibilityState.SHOWN : this.platform.Characteristic.CurrentVisibilityState.HIDDEN,
      );
    }
    this.log.info(`Inputs reported by the device: ${deviceInputs.map((input) => `${input.displayName} (${input.inputID})`).join(", ") || "none"} (read later, they couldn't be read at startup).`);
  }

  private withTimeout<T>(promise: Promise<T>, timeout: number): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    return Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new PromiseTimeoutException(timeout)), timeout);
      }),
    ]).finally(() => clearTimeout(timer));
  }

  /** The device has a new IP address (found by the device discovery). */
  setAddress(ip: string) {
    this.ip = ip;
    this.denonClient.setHost(ip);
    void this.fetchMetadataAios();
  }

  /** Denon Home speakers (Home 150, 250, 350, 200, 400, 600 …), also if they support AVR Control; not the Home Amp. */
  static isSpeakerModel(model: string): boolean {
    return /\bHome \d{3}\b/i.test(model);
  }

  private async fetchMetadataAios() {
    try {
      const response = await fetch(`http://${this.ip}:60006/upnp/desc/aios_device/aios_device.xml`, {
        signal: AbortSignal.timeout(DenonAudioAccessory.API_CONNECT_TIMEOUT),
      });
      if (!response.ok) {
        response.body?.cancel().catch(() => {});
        this.log.debug(`Received a non-200 status code while fetching the device description (status code: ${response.status}).`);
        return;
      }

      const text = await response.text();
      const xmlDoc = new DOMParser({ onError: () => {} }).parseFromString(text, "text/xml");
      const rootDevice = xmlDoc.getElementsByTagName("device")[0];

      this.informationService.setCharacteristic(
        this.platform.Characteristic.Manufacturer,
        rootDevice?.getElementsByTagName("manufacturer")[0]?.textContent || "unknown",
      );
      const model = rootDevice?.getElementsByTagName("modelName")[0]?.textContent || "unknown";
      this.informationService.setCharacteristic(this.platform.Characteristic.Model, model);
      if (DenonAudioAccessory.isSpeakerModel(model)) {
        this.accessory.category = this.platform.api.hap.Categories.SPEAKER;
      }

      const subDevices = rootDevice?.getElementsByTagName("deviceList")[0]?.getElementsByTagName("device") ?? [];
      for (const d of subDevices) {
        const firmwareVersion = d.getElementsByTagName("firmware_version")[0]?.textContent;
        if (firmwareVersion) {
          this.informationService.setCharacteristic(this.platform.Characteristic.FirmwareRevision, firmwareVersion);
          break;
        }
      }
    } catch (error) {
      this.log.debug(`Could not fetch the device description:`, error);
    }
  }

  /**
   * Handle the "GET" requests from HomeKit
   * These are sent when HomeKit wants to know the current state of the accessory, for example, checking if a Light bulb is on.
   */
  async getActive(): Promise<CharacteristicValue> {
    if (this.pendingActive && Date.now() < this.pendingActive.until) {
      this.log.debug(`getActive. [recently set to ${this.pendingActive.value}]`);
      return this.pendingActive.value;
    }
    this.pendingActive = undefined;
    return this.queryDevice("getActive", "power status", (raceStatus) => this.denonClient.getPower(raceStatus));
  }

  async getActiveIdentifier(): Promise<CharacteristicValue> {
    const currentInput = await this.queryDevice("getActiveIdentifier", "current input", (raceStatus) => this.denonClient.getInput(raceStatus));
    return this.configuredInputsByInputId.get(currentInput)?.identifier ?? this.unknownInput.identifier;
  }

  private getPlaying(): Promise<Playing> {
    return this.queryDevice("getPlaying", "playing status", (raceStatus) => this.denonClient.getPlaying(raceStatus));
  }

  async getCurrentMediaState(): Promise<CharacteristicValue> {
    const playing = await this.getPlaying();
    switch (playing) {
      case Playing.PLAY:
        return this.platform.Characteristic.CurrentMediaState.PLAY;
      case Playing.PAUSE:
        return this.platform.Characteristic.CurrentMediaState.PAUSE;
      case Playing.STOP:
      case Playing.UNSUPPORTED:
        return this.platform.Characteristic.CurrentMediaState.STOP;
    }
  }

  async getTargetMediaState(): Promise<CharacteristicValue> {
    if (this.targetMediaState !== undefined) {
      this.log.debug(`getTargetMediaState. [retrieving from cache]`);
      return this.playingToTargetMediaState(this.targetMediaState);
    }
    return this.playingToTargetMediaState(await this.getPlaying());
  }

  private playingToTargetMediaState(playing: Playing): CharacteristicValue {
    switch (playing) {
      case Playing.PLAY:
        return this.platform.Characteristic.TargetMediaState.PLAY;
      case Playing.PAUSE:
        return this.platform.Characteristic.TargetMediaState.PAUSE;
      case Playing.STOP:
      case Playing.UNSUPPORTED:
        return this.platform.Characteristic.TargetMediaState.STOP;
    }
  }

  async getMute(): Promise<CharacteristicValue> {
    return this.queryDevice("getMute", "mute status", (raceStatus) => this.denonClient.getMute(raceStatus));
  }

  async getVolume(): Promise<CharacteristicValue> {
    const volume = await this.queryDevice("getVolume", "volume", (raceStatus) => this.denonClient.getVolume(raceStatus));
    return this.adjustBackFromVolumeLimit(volume);
  }

  /**
   * Runs a query against the device and races it against the HomeKit callback timeout.
   * If the device answers too late, the client pushes the value to HomeKit via the update callbacks instead.
   * Any failure is logged and reported to HomeKit as SERVICE_COMMUNICATION_FAILURE.
   */
  private async queryDevice<T>(operation: string, description: string, request: (raceStatus: RaceStatus) => Promise<T>): Promise<T> {
    const raceStatus = new RaceStatus();
    this.log.debug(`${operation}. [race id: ${raceStatus.raceId}]`);

    let timer: NodeJS.Timeout | undefined;
    const pending = request(raceStatus);
    try {
      const result = await Promise.race([
        pending,
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            raceStatus.setRaceOver();
            reject(new PromiseTimeoutException(DenonAudioAccessory.CALLBACK_TIMEOUT));
          }, DenonAudioAccessory.CALLBACK_TIMEOUT);
        }),
      ]);
      this.markReachable();
      return result;
    } catch (error) {
      if (DenonAudioAccessory.isConnectionError(error)) {
        this.markUnreachable(error as Error, `${operation}() [race id: ${raceStatus.raceId}]`);
      } else if (error instanceof PromiseTimeoutException) {
        this.log.debug(`Lost its promise race for ${operation}(). [race id: ${raceStatus.raceId}]`);
        // HomeKit has given up, but the result still tells whether the device is reachable (e.g. the connection
        // attempt fails a few seconds later): so the next switch in the Home app already shows "No Response"
        pending.then(
          () => this.markReachable(),
          (lateError) => {
            if (DenonAudioAccessory.isConnectionError(lateError)) {
              this.markUnreachable(lateError as Error, `${operation}() after HomeKit gave up [race id: ${raceStatus.raceId}]`);
            }
          },
        );
      } else if (error instanceof ResponseTimeoutException) {
        this.log.debug(`Response timed out for ${operation}(). [race id: ${raceStatus.raceId}]`, error);
      } else {
        this.log.debug(`${operation}() failed. [race id: ${raceStatus.raceId}]`);
        this.logCommandError(`getting ${description}`, error);
      }
      throw new this.platform.api.hap.HapStatusError(this.platform.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    } finally {
      clearTimeout(timer);
    }
  }

  /*
   * Handle "SET" requests from HomeKit
   * These are sent when the user changes the state of an accessory, for example, turning on a Light bulb.
   */
  setIdentify(value: CharacteristicValue) {
    this.log.info("Triggered SET Identify:", value);
  }

  async setActive(newValue: CharacteristicValue) {
    this.log.debug(`setActive set to ${newValue}`);
    const active = newValue === this.platform.Characteristic.Active.ACTIVE;
    if (active && !this.unreachable && this.powerChangeInProgress && this.pendingActive?.value === true) {
      this.log.debug("Already switching on.");
      return;
    }
    if (!active) {
      this.clearActiveSwitch();
    }
    await this.changePower(active, () => this.denonClient.setPower(active));
  }

  /** Switches the device on or off with the given command. */
  private async changePower(active: boolean, command: () => Promise<unknown>) {
    if (this.unreachable) {
      // The device is known to be unreachable (e.g. switched off at the mains): try it, but answer HomeKit with the
      // result, so the Home app shows "No Response" instead of simply taking over the new state.
      await this.changePowerWhileUnreachable(active, command);
      return;
    }
    const change = ++this.powerChangeNumber;
    // Report the requested state right away: switching on can take a few seconds (e.g. when the power on favorite is
    // started), and the device reports intermediate states during that time.
    this.pendingActive = { value: active, until: Number.POSITIVE_INFINITY };
    this.powerChangeInProgress = true;
    // HomeKit gets the answer immediately; switching continues in the background. Otherwise HomeKit / the Homebridge UI
    // would show the old state until switching on has finished (which can take several seconds).
    this.powerChange = command()
      .then(() => {
        if (change !== this.powerChangeNumber) {
          return; // switched again in the meantime
        }
        this.pendingActive = { value: active, until: Date.now() + DenonAudioAccessory.POWER_STATE_SETTLE_TIME };
        this.markReachable();
      })
      .catch(async (error) => {
        this.logCommandError("setting power status", error);
        if (change !== this.powerChangeNumber) {
          return;
        }
        this.clearActiveSwitch();
        this.pendingActive = undefined;
        await this.showDevicePower();
      })
      .finally(() => {
        if (change === this.powerChangeNumber) {
          this.powerChangeInProgress = false;
        }
      });
  }

  /**
   * Shows the real state again – if the device can't tell it either (unreachable), don't guess the old state:
   * that made the tile jump back to "On" while the device was switched off at the mains.
   */
  private async showDevicePower() {
    const deviceState = await this.denonClient.getPower().catch(() => undefined);
    if (deviceState === undefined) {
      this.tvService.updateCharacteristic(
        this.platform.Characteristic.Active,
        new this.platform.api.hap.HapStatusError(this.platform.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE),
      );
    } else {
      this.tvService.updateCharacteristic(this.platform.Characteristic.Active, deviceState);
    }
  }

  private async changePowerWhileUnreachable(active: boolean, command: () => Promise<unknown>) {
    try {
      await this.withTimeout(command(), DenonAudioAccessory.CALLBACK_TIMEOUT);
    } catch (error) {
      if (error instanceof PromiseTimeoutException) {
        this.log.debug("Switching while the device is not reachable: no answer in time.");
      } else {
        this.logCommandError("setting power status", error);
      }
      throw new this.platform.api.hap.HapStatusError(this.platform.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    }
    this.pendingActive = { value: active, until: Date.now() + DenonAudioAccessory.POWER_STATE_SETTLE_TIME };
    this.markReachable();
  }

  async setActiveIdentifier(newValue: CharacteristicValue) {
    this.log.debug(`setActiveIdentifier set to ${newValue}`);

    if (!this.configuredInputsByIdentifier.has(newValue as number)) {
      this.log.error(`An error occurred while setting input. Input identifier ${newValue} is not configured.`);
      throw new this.platform.api.hap.HapStatusError(this.platform.api.hap.HAPStatus.NOT_ALLOWED_IN_CURRENT_STATE);
    }

    this.clearActiveSwitch();
    try {
      await this.denonClient.setInput(this.configuredInputsByIdentifier.get(newValue as number)!.inputID);
    } catch (error) {
      this.logCommandError("setting input", error);
      throw new this.platform.api.hap.HapStatusError(this.platform.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    }
  }

  async setRemoteKey(remoteKey: CharacteristicValue) {
    switch (remoteKey) {
      case this.platform.Characteristic.RemoteKey.REWIND: {
        // unsupported in iOS
        break;
      }
      case this.platform.Characteristic.RemoteKey.FAST_FORWARD: {
        // unsupported in iOS
        break;
      }
      case this.platform.Characteristic.RemoteKey.NEXT_TRACK: {
        // unsupported in iOS
        await this.setPlayNext();
        break;
      }
      case this.platform.Characteristic.RemoteKey.PREVIOUS_TRACK: {
        // unsupported in iOS
        await this.setPlayPrevious();
        break;
      }
      case this.platform.Characteristic.RemoteKey.ARROW_UP: {
        break;
      }
      case this.platform.Characteristic.RemoteKey.ARROW_DOWN: {
        break;
      }
      case this.platform.Characteristic.RemoteKey.ARROW_LEFT: {
        await this.setPlayPrevious();
        break;
      }
      case this.platform.Characteristic.RemoteKey.ARROW_RIGHT: {
        await this.setPlayNext();
        break;
      }
      case this.platform.Characteristic.RemoteKey.SELECT: {
        await this.setPlayPauseToggle();
        break;
      }
      case this.platform.Characteristic.RemoteKey.BACK: {
        // unsupported in iOS
        break;
      }
      case this.platform.Characteristic.RemoteKey.EXIT: {
        // unsupported in iOS
        break;
      }
      case this.platform.Characteristic.RemoteKey.PLAY_PAUSE: {
        await this.setPlayPauseToggle();
        break;
      }
      case this.platform.Characteristic.RemoteKey.INFORMATION: {
        break;
      }
    }
  }

  async setTargetMediaState(newValue: CharacteristicValue) {
    this.log.debug(`setTargetMediaState set to ${newValue}`);

    let target: Playing;
    switch (newValue) {
      case this.platform.Characteristic.TargetMediaState.PLAY:
        target = Playing.PLAY;
        break;
      case this.platform.Characteristic.TargetMediaState.PAUSE:
        target = Playing.PAUSE;
        break;
      case this.platform.Characteristic.TargetMediaState.STOP:
        target = Playing.STOP;
        break;
      default:
        this.log.warn(`Unexpected target media state: ${newValue}`);
        throw new this.platform.api.hap.HapStatusError(this.platform.api.hap.HAPStatus.INVALID_VALUE_IN_REQUEST);
    }

    if (this.playingChangeOngoing) {
      this.log.debug(`setTargetMediaState was called while another play state change is still ongoing. Ignoring this call.`);
      return;
    }

    try {
      this.playingChangeOngoing = true;
      this.targetMediaState = target;
      await this.denonClient.setPlaying(target);
    } catch (error) {
      this.logCommandError("setting the play state", error);
      throw new this.platform.api.hap.HapStatusError(this.platform.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    } finally {
      this.targetMediaState = undefined;
      this.playingChangeOngoing = false;
    }
  }

  async setPlayPauseToggle() {
    this.log.debug(`setPlayPauseToggle`);
    if (this.playingChangeOngoing) {
      this.log.debug(`setPlayPauseToggle was called while another play state change is still ongoing. Ignoring this call.`);
      return;
    }

    try {
      this.playingChangeOngoing = true;
      const currentPlaying = await this.getPlaying();
      switch (currentPlaying) {
        case Playing.PLAY:
          this.targetMediaState = Playing.PAUSE;
          break;
        case Playing.PAUSE:
        case Playing.STOP:
          this.targetMediaState = Playing.PLAY;
          break;
        case Playing.UNSUPPORTED:
          return;
      }
      await this.denonClient.setPlaying(this.targetMediaState);
    } catch (error) {
      this.logCommandError("toggling play/pause", error);
      throw new this.platform.api.hap.HapStatusError(this.platform.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    } finally {
      this.targetMediaState = undefined;
      this.playingChangeOngoing = false;
    }
  }

  async setPlayNext() {
    this.log.debug(`setPlayNext`);
    try {
      await this.denonClient.setPlayNext();
    } catch (error) {
      if (error instanceof CommandFailedException) {
        // the device refuses skipping for sources without tracks (radio stations, inputs) - not an error of the plugin
        this.log.info(`The current source doesn't support skipping to the next track (e.g. a radio station or an input).`);
        return;
      }
      this.logCommandError("setting play next", error);
      throw new this.platform.api.hap.HapStatusError(this.platform.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    }
  }

  async setPlayPrevious() {
    this.log.debug(`setPlayPrevious`);
    try {
      await this.denonClient.setPlayPrevious();
    } catch (error) {
      if (error instanceof CommandFailedException) {
        // the device refuses skipping for sources without tracks (radio stations, inputs) - not an error of the plugin
        this.log.info(`The current source doesn't support skipping to the previous track (e.g. a radio station or an input).`);
        return;
      }
      this.logCommandError("setting play previous", error);
      throw new this.platform.api.hap.HapStatusError(this.platform.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    }
  }

  async setMute(newValue: CharacteristicValue) {
    this.log.debug(`setMute set to ${newValue}`);
    try {
      await this.denonClient.setMute(newValue as boolean);
    } catch (error) {
      this.logCommandError("setting mute status", error);
      throw new this.platform.api.hap.HapStatusError(this.platform.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    }
  }

  async setVolume(newValue: CharacteristicValue) {
    this.log.debug(`setVolume set to ${newValue}`);
    if (this.volumeChangeOngoing) {
      this.log.debug(`setVolume was called while another volume change is still ongoing. Ignoring this call.`);
      return;
    }

    try {
      this.volumeChangeOngoing = true;
      this.lastSetVolume = newValue as number;
      await this.denonClient.setVolume(toDeviceVolume(newValue as number, this.volumeLimit));
    } catch (error) {
      this.logCommandError("setting volume", error);
      throw new this.platform.api.hap.HapStatusError(this.platform.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    } finally {
      this.volumeChangeOngoing = false;
    }
  }

  async setVolumeSelector(direction: CharacteristicValue) {
    if (this.volumeChangeOngoing) {
      this.log.debug(`setVolumeSelector was called while another volume change is still ongoing. Ignoring this call.`);
      return;
    }

    try {
      this.volumeChangeOngoing = true;
      this.log.debug(`setVolumeSelector set to ${direction}`);
      if (direction === this.platform.Characteristic.VolumeSelector.INCREMENT) {
        if (this.volumeLimit !== undefined) {
          const headroom = this.volumeLimit - (await this.denonClient.getVolume());
          if (headroom > 0) {
            await this.denonClient.setVolumeUp(Math.min(headroom, this.volumeStepSize));
          }
          // otherwise: volume limit reached, do nothing
        } else {
          await this.denonClient.setVolumeUp(this.volumeStepSize);
        }
      } else if (direction === this.platform.Characteristic.VolumeSelector.DECREMENT) {
        await this.denonClient.setVolumeDown(this.volumeStepSize);
      }
    } catch (error) {
      this.logCommandError("changing the volume", error);
      throw new this.platform.api.hap.HapStatusError(this.platform.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    } finally {
      this.volumeChangeOngoing = false;
    }
  }

  /*
   * Handles characteristic updates from the API
   */
  private callbackActive(active: boolean) {
    if (this.powerChangeInProgress && this.pendingActive && this.pendingActive.value !== active) {
      this.log.debug(`Ignoring intermediate power state ${active} while switching.`);
      return;
    }
    if (this.pendingActive && this.pendingActive.value !== active) {
      // changed on the device (e.g. in the HEOS app) - the device state wins
      this.pendingActive = undefined;
    }
    this.tvService.updateCharacteristic(this.platform.Characteristic.Active, active);
    if (this.activeSwitch && !this.activeSwitch.starting) {
      // stopped and continued on the device: the switch follows
      this.activeSwitch.playing = active;
      this.updateSwitches();
    }
    this.scheduleNowPlaying();
  }

  private callbackMute(mute: boolean) {
    this.speakerService.updateCharacteristic(this.platform.Characteristic.Mute, mute);
  }

  private callbackVolume(volume: number) {
    this.speakerService.updateCharacteristic(this.platform.Characteristic.Volume, this.adjustBackFromVolumeLimit(volume));
  }

  private callbackInput(inputID: string) {
    const inputIdentifier = this.configuredInputsByInputId.get(inputID)?.identifier || this.unknownInput.identifier;
    this.tvService.updateCharacteristic(this.platform.Characteristic.ActiveIdentifier, inputIdentifier);
    void this.checkActiveSwitch();
    this.scheduleNowPlaying();
  }

  /*
   * Volume Limit Helpers
   */
  private adjustBackFromVolumeLimit(volume: number) {
    return fromDeviceVolume(volume, this.volumeLimit, this.lastSetVolume);
  }
}

class FavoriteMissingException extends Error {}

/** A switch in Apple Home that plays a Quick Select or a HEOS favorite. */
interface SourceSwitch {
  /** Also the subtype of the service: must stay the same, otherwise Apple Home takes it for a new switch. */
  key: string;
  /** For the log. */
  label: string;
  slot?: number;
  station?: FavoriteStation;
  /** Looks up the number of the favorite, 0 if there is none. */
  find?: () => Promise<number>;
  start: (preset?: () => Promise<number>) => Promise<boolean>;
}

interface ActiveSwitch {
  key: string;
  /** The device is still loading it. */
  starting: boolean;
  playing: boolean;
  /** Whether the device still plays the source that was started. */
  matches: boolean;
  sourceKey?: string;
}

class ConfiguredInput {
  inputID: string;
  displayName: string;
  showInList: boolean;
  identifier: number;
  userDefined: boolean;

  constructor(inputID: string, displayName: string, showInList: boolean, identifier: number, userDefined: boolean) {
    this.inputID = inputID;
    this.displayName = displayName;
    this.showInList = showInList;
    this.identifier = identifier;
    this.userDefined = userDefined;
  }
}

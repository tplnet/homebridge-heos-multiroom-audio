import {
  DefaultInput,
  IDenonClient,
  Playing,
  RaceStatus,
} from "./denonClient.js";
import { DenonClientAvrControl } from "./denonClientAvrControl.js";
import { DenonClientHeosCli } from "./denonClientHeosCli.js";
import { ControlMode } from "./controlMode.js";
import type { FavoriteStation, NowPlaying } from "./favorites.js";

/** Protection against waking up right after switching off, see DenonClientHybrid.WAKE_UP_WINDOW. */
interface WakeUpGuard {
  until: number;
  repeats: number;
  /** repeatStandby() is running; it handles further wake-ups. */
  repeating: boolean;
  wokenUp: boolean;
}

/** A Quick Select slot or favorite that is being started. */
interface StartingSource {
  /** Can also choose an input of the receiver (Quick Select). */
  canBeInput: boolean;
  /** Whether the receiver switched to an input that isn't HEOS music. */
  switchedToInput: boolean;
  /** The device is still waking up: it reports the input it had before. */
  waking: boolean;
  inputBefore?: string;
}

export class DenonClientHybrid implements IDenonClient {
  public readonly controlMode = ControlMode.HYBRID;
  public readonly serialNumber: string;
  public readonly name: string;
  public readonly defaultInputs = DenonClientHeosCli.DEFAULT_INPUT_SOURCES;
  public readonly displayOnlyInputs =
    DenonClientHeosCli.DISPLAY_ONLY_INPUT_SOURCES;

  private readonly clientAvrControl;
  private readonly clientHeosCli;
  private readonly debugLog: (message: string, ...parameters: any[]) => void;
  private readonly inputUpdateCallback?: (input: string) => void;
  private readonly powerUpdateCallback?: (power: boolean) => void;
  /** HEOS input ids of the device (from getInputSources), used to map AVR Control input codes. */
  private knownInputIds: string[] = [];

  /**
   * AVR Control input codes (SI…) whose HEOS input id differs from the lower-case code.
   * Several candidates: the first one the device offers is used.
   */
  private static readonly AVR_TO_HEOS_INPUTS: Record<string, string[]> = {
    BD: ["bluray"],
    "CBL/SAT": ["cable_sat"],
    "SAT/CBL": ["cable_sat"],
    SAT: ["cable_sat"],
    MPLAY: ["mediaplayer"],
    TV: ["tvaudio", "tv"],
    GAME: ["game"],
    GAME1: ["game", "game1"],
    GAME2: ["game2"],
    "8K": ["aux_8k"],
    PHONO: ["phono"],
    CD: ["cd"],
    DVD: ["dvd"],
    TUNER: ["tuner"],
    HDRADIO: ["hdradio"],
  };

  /** AVR Control input codes of HEOS music sources (streaming, Bluetooth, USB …): HEOS knows the actual source. */
  private static readonly AVR_STREAMING_INPUTS = [
    "NET",
    "BT",
    "USB",
    "USB/IPOD",
    "USB DIRECT",
    "NET/USB",
    "IPOD",
    "IPD",
    "SERVER",
    "IRADIO",
    "IRP",
    "FAVORITES",
    "SPOTIFY",
    "AIRPLAY",
    "FVP",
    "MXPORT",
  ];

  /**
   * HEOS input id candidates for an input code reported by AVR Control (e.g. "AUX1" → ["aux1"]).
   * Returns an empty array for HEOS music sources, which are taken from HEOS instead.
   */
  public static heosInputCandidates(avrInput: string): string[] {
    const code = avrInput.trim().toUpperCase();
    if (DenonClientHybrid.AVR_STREAMING_INPUTS.includes(code)) {
      return [];
    }
    return DenonClientHybrid.AVR_TO_HEOS_INPUTS[code] ?? [code.toLowerCase()];
  }

  /**
   * HEOS input id for an input code reported by AVR Control, or undefined if HEOS has to be asked.
   * Prefers a candidate the device actually offers; without a known input list the first candidate is used.
   */
  public static heosInputFromAvrInput(
    avrInput: string,
    knownInputIds: string[],
  ): string | undefined {
    const candidates = DenonClientHybrid.heosInputCandidates(avrInput);
    if (knownInputIds.length === 0) {
      return candidates[0];
    }
    return candidates.find((candidate) => knownInputIds.includes(candidate));
  }

  constructor(
    serialNumber: string,
    name: string,
    host: string,
    connect_timeout: number,
    response_timeout: number,
    debugLogCallback?: (message: string, ...parameters: any[]) => void,
    powerUpdateCallback?: (power: boolean) => void,
    muteUpdateCallback?: (mute: boolean) => void,
    volumeUpdateCallback?: (volume: number) => void,
    inputUpdateCallback?: (input: string) => void,
  ) {
    this.debugLog = debugLogCallback ?? (() => {});
    this.inputUpdateCallback = inputUpdateCallback;
    this.powerUpdateCallback = powerUpdateCallback;
    // HEOS doesn't report an input changed at the receiver itself, AVR Control does ("SI…").
    this.clientAvrControl = new DenonClientAvrControl(
      serialNumber,
      name,
      host,
      connect_timeout,
      response_timeout,
      debugLogCallback,
      (power) => this.onPowerChanged(power),
      undefined,
      undefined,
      inputUpdateCallback
        ? (avrInput) => this.onAvrInputChanged(avrInput)
        : undefined,
    );
    this.clientHeosCli = new DenonClientHeosCli(
      serialNumber,
      name,
      host,
      connect_timeout,
      response_timeout,
      debugLogCallback,
      undefined,
      muteUpdateCallback,
      volumeUpdateCallback,
      inputUpdateCallback,
    );
    this.serialNumber = serialNumber;
    this.name = name;
  }

  public isConnected(): boolean {
    return (
      this.clientAvrControl.isConnected() || this.clientHeosCli.isConnected()
    );
  }

  public setHost(host: string): void {
    this.clientAvrControl.setHost(host);
    this.clientHeosCli.setHost(host);
  }

  public getPower(): Promise<boolean> {
    return this.clientAvrControl.getPower();
  }

  /** Time HEOS gets after the device was switched on before playback is resumed (overridable for tests). */
  private resumeDelayMs = 1500;
  /** Number of the current attempt to resume the music after switching on; a higher number cancels the ones before. */
  private resumeRun = 0;

  /** True while the device is being switched on, until the music plays or nothing more is started. */
  private switchingOn = false;

  /**
   * A device that was switched off while it was still starting the music can be woken up again by that start (seen on
   * a Denon Home Amp: PWSTANDBY, directly followed by PWON). For a moment after switching off, such a wake-up is
   * therefore answered with another standby. The time is too short for somebody switching it on again on purpose.
   */
  private static readonly WAKE_UP_WINDOW = 3000;
  private static readonly MAX_REPEATED_STANDBY = 3;
  /** Pause after the wake-up, before the playback is stopped. */
  private repeatedStopDelayMs = 1000;
  /** Pause after that: the device ignores a standby command shortly after waking up (1 s too early, 6 s fine). */
  private repeatedStandbyDelayMs = 4000;
  private wakeUpGuard: WakeUpGuard | undefined;

  private cancelResume() {
    this.resumeRun++;
    this.clientHeosCli.cancelResume();
  }

  private onPowerChanged(power: boolean) {
    const guard = this.wakeUpGuard;
    if (power && guard?.repeating) {
      guard.wokenUp = true; // handled by repeatStandby()
      return;
    }
    if (power && guard && Date.now() < guard.until) {
      void this.repeatStandby(guard);
      return;
    }
    if (!power) {
      this.cancelResume(); // switched off at the device
    }
    this.powerUpdateCallback?.(power);
  }

  private async repeatStandby(guard: WakeUpGuard) {
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const reason = (error: unknown) => (error instanceof Error ? error.message : error);
    guard.repeating = true;
    this.debugLog("The start of the music woke the device up after it was switched off. Switching it off again.");
    while (guard.repeats < DenonClientHybrid.MAX_REPEATED_STANDBY) {
      guard.repeats++;
      await wait(this.repeatedStopDelayMs);
      if (guard !== this.wakeUpGuard) {
        return; // switched on or off again in the meantime
      }
      await this.clientHeosCli.setPlaying(Playing.STOP).catch((error) => this.debugLog("Could not stop the playback:", reason(error)));
      await wait(this.repeatedStandbyDelayMs);
      if (guard !== this.wakeUpGuard) {
        return;
      }
      guard.wokenUp = false;
      try {
        await this.clientAvrControl.setPower(false);
      } catch (error) {
        this.debugLog("Could not switch the device off again:", reason(error));
        continue;
      }
      if (guard !== this.wakeUpGuard) {
        return;
      }
      if (!guard.wokenUp) {
        guard.repeating = false;
        guard.until = Date.now() + DenonClientHybrid.WAKE_UP_WINDOW;
        return;
      }
    }
    if (guard === this.wakeUpGuard) {
      this.wakeUpGuard = undefined;
      this.powerUpdateCallback?.(true); // give up and show the real state
    }
  }

  public async setPower(power: boolean): Promise<boolean> {
    const guarded = this.wakeUpGuard !== undefined && (this.wakeUpGuard.repeating || Date.now() < this.wakeUpGuard.until);
    this.wakeUpGuard =
      !power && (this.switchingOn || guarded)
        ? { until: Date.now() + DenonClientHybrid.WAKE_UP_WINDOW, repeats: 0, repeating: false, wokenUp: false }
        : undefined;
    this.cancelResume();
    const run = this.resumeRun;
    this.switchingOn = power;
    try {
      return await this.switchPower(power, run);
    } finally {
      if (run === this.resumeRun) {
        this.switchingOn = false;
      }
    }
  }

  private async switchPower(power: boolean, run: number): Promise<boolean> {
    // The last source is read before switching on. AVR Control knows the receiver's real input (HEOS doesn't notice
    // an input changed on the receiver or with its remote); HEOS is only the fallback (right after waking up, a
    // receiver reports no source there for a while).
    const avrInput = power ? await this.readAvrInput() : undefined;
    const inputBefore = power && avrInput === undefined ? await this.readInput() : undefined;
    const result = await this.clientAvrControl.setPower(power);
    if (power) {
      if (avrInput !== undefined) {
        if (DenonClientHybrid.isHeosMusicSource(avrInput)) {
          await this.resumeHeosPlayback(run);
        } else {
          this.debugLog(`Switched on, the receiver's input is ${avrInput}: not resuming playback.`);
        }
      } else {
        await this.resumeAfterPowerOn(inputBefore, run);
      }
    }
    return result;
  }

  /** True if the AVR Control input code is a HEOS music source (network, Bluetooth, USB …), not an input like AUX1 or BD. */
  public static isHeosMusicSource(avrInput: string): boolean {
    return DenonClientHybrid.AVR_STREAMING_INPUTS.includes(avrInput.trim().toUpperCase());
  }

  private async readAvrInput(): Promise<string | undefined> {
    try {
      const input = await this.clientAvrControl.getInput();
      return typeof input === "string" && input.trim() !== "" ? input.trim() : undefined;
    } catch (error) {
      this.debugLog("Could not read the receiver's input via AVR Control:", error instanceof Error ? error.message : error);
      return undefined;
    }
  }

  private async resumeHeosPlayback(run: number) {
    try {
      await new Promise((resolve) => setTimeout(resolve, this.resumeDelayMs));
      if (run !== this.resumeRun) {
        return;
      }
      await this.clientHeosCli.resumePlayback();
    } catch (error) {
      this.debugLog("Could not resume playback after switching on:", error instanceof Error ? error.message : error);
    }
  }

  private async readInput(): Promise<string | undefined> {
    try {
      return await this.clientHeosCli.getInput();
    } catch (error) {
      this.debugLog("Could not read the current source:", error instanceof Error ? error.message : error);
      return undefined;
    }
  }

  /**
   * Like HEOS CLI, switching on continues the music, or starts the power on favorite / Quick Select slot if there
   * is nothing to resume. Not if an input (TV, HDMI, optical …) was the last source: then the device is only switched on.
   */
  private async resumeAfterPowerOn(inputBefore: string | undefined, run: number) {
    try {
      if (inputBefore !== undefined && this.isPhysicalInput(inputBefore)) {
        this.debugLog(`Switched on, the last source is the input ${inputBefore}: not resuming playback.`);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, this.resumeDelayMs));
      const input = await this.readInput();
      if (input !== undefined && this.isPhysicalInput(input)) {
        this.debugLog(`Switched on, the current source is the input ${input}: not resuming playback.`);
        return;
      }
      if (run !== this.resumeRun) {
        return;
      }
      await this.clientHeosCli.resumePlayback();
    } catch (error) {
      // the device is on anyway, only the music didn't continue
      this.debugLog("Could not resume playback after switching on:", error instanceof Error ? error.message : error);
    }
  }

  private isPhysicalInput(inputID: string): boolean {
    return (
      this.knownInputIds.includes(inputID) ||
      inputID === "cd" ||
      DenonClientHeosCli.INPUT_SOURCES.some((input) => input.inputID === inputID)
    );
  }

  public setPowerOnFavorite(preset: number, infoLog?: (message: string) => void) {
    this.clientHeosCli.setPowerOnFavorite(preset, infoLog);
  }

  public setPowerOnQuickSelect(slot: number) {
    this.clientHeosCli.setPowerOnQuickSelect(slot);
  }

  public getFavorites(): Promise<string[]> {
    return this.clientHeosCli.getFavorites();
  }

  public getQuickSelects(): Promise<string[]> {
    return this.clientHeosCli.getQuickSelects();
  }

  public getFavoriteStations(): Promise<FavoriteStation[]> {
    return this.clientHeosCli.getFavoriteStations();
  }

  public setPlaybackListener(listener: () => void) {
    this.clientHeosCli.setPlaybackListener(listener);
  }

  /** While a Quick Select slot or a favorite is being started. */
  private starting: StartingSource | undefined;

  /**
   * On AV receivers a slot ("Smart Select") can also hold an input like Apple TV: then there is no music to wait for.
   */
  public startQuickSelect(slot: number): Promise<boolean> {
    return this.startSource(true, () => this.clientHeosCli.startQuickSelect(slot));
  }

  public startFavorite(preset: () => Promise<number>, label: string): Promise<boolean> {
    return this.startSource(false, () => this.clientHeosCli.startFavorite(preset, label));
  }

  private async startSource(canBeInput: boolean, start: () => Promise<boolean>): Promise<boolean> {
    this.wakeUpGuard = undefined;
    this.cancelResume();
    const run = this.resumeRun;
    this.switchingOn = true;
    const starting: StartingSource = { canBeInput, switchedToInput: false, waking: true };
    this.starting = starting;
    try {
      if (!(await this.clientAvrControl.getPower())) {
        starting.inputBefore = await this.readAvrInput();
        await this.clientAvrControl.setPower(true);
        await new Promise((resolve) => setTimeout(resolve, this.resumeDelayMs));
      }
      if (run !== this.resumeRun) {
        return false;
      }
      starting.waking = false;
      const playing = await start();
      return run === this.resumeRun && (playing || starting.switchedToInput);
    } finally {
      if (this.starting === starting) {
        this.starting = undefined;
      }
      if (run === this.resumeRun) {
        this.switchingOn = false;
      }
    }
  }

  public async getNowPlaying(): Promise<NowPlaying> {
    const avrInput = await this.readAvrInput();
    if (avrInput !== undefined && !DenonClientHybrid.isHeosMusicSource(avrInput)) {
      return { playing: false, ids: [] };
    }
    return this.clientHeosCli.getNowPlaying();
  }

  public async getSourceKey(): Promise<string | undefined> {
    const avrInput = await this.readAvrInput();
    if (avrInput !== undefined && !DenonClientHybrid.isHeosMusicSource(avrInput)) {
      return `input:${avrInput}`;
    }
    return this.clientHeosCli.getSourceKey();
  }

  public getPlaying(raceStatus: RaceStatus): Promise<Playing> {
    return this.clientHeosCli.getPlaying(raceStatus);
  }

  public setPlaying(playing: Playing): Promise<Playing> {
    return this.clientHeosCli.setPlaying(playing);
  }

  public async setPlayNext(): Promise<void> {
    return this.clientHeosCli.setPlayNext();
  }

  public async setPlayPrevious(): Promise<void> {
    return this.clientHeosCli.setPlayPrevious();
  }

  public getMute(raceStatus?: RaceStatus): Promise<boolean> {
    return this.clientHeosCli.getMute(raceStatus);
  }

  public setMute(mute: boolean): Promise<boolean> {
    return this.clientHeosCli.setMute(mute);
  }

  public getVolume(raceStatus?: RaceStatus): Promise<number> {
    return this.clientHeosCli.getVolume(raceStatus);
  }

  public setVolume(volume: number): Promise<number> {
    return this.clientHeosCli.setVolume(volume);
  }

  public setVolumeUp(volumeIncrement: number): Promise<void> {
    return this.clientHeosCli.setVolumeUp(volumeIncrement);
  }

  public setVolumeDown(volumeDecrement: number): Promise<void> {
    return this.clientHeosCli.setVolumeDown(volumeDecrement);
  }

  /**
   * The receiver's own input comes from AVR Control: HEOS doesn't notice an input changed on the receiver or with
   * its remote and keeps reporting its last music source (e.g. TuneIn while the receiver is on Apple TV).
   * Only for HEOS music (NET, Bluetooth …), or if AVR Control doesn't answer, HEOS is asked for the exact source.
   */
  public async getInput(raceStatus?: RaceStatus): Promise<string> {
    const avrInput = await this.readAvrInput();
    if (avrInput !== undefined && !DenonClientHybrid.isHeosMusicSource(avrInput)) {
      const inputID = DenonClientHybrid.heosInputFromAvrInput(avrInput, this.knownInputIds);
      if (inputID) {
        return inputID;
      }
    }
    return this.clientHeosCli.getInput(raceStatus);
  }

  public async setInput(inputID: string): Promise<string> {
    this.cancelResume();
    return this.clientHeosCli.setInput(inputID);
  }

  public async getInputSources(): Promise<DefaultInput[] | undefined> {
    const inputs = await this.clientHeosCli.getInputSources();
    this.knownInputIds = inputs.map((input) => input.inputID);
    return inputs;
  }

  private onAvrInputChanged(avrInput: string) {
    if (!DenonClientHybrid.isHeosMusicSource(avrInput)) {
      const starting = this.starting;
      if (starting?.waking || (starting && !starting.canBeInput && starting.inputBefore === avrInput.trim())) {
        this.debugLog(`Input reported while waking up: ${avrInput}`);
      } else if (starting?.canBeInput) {
        starting.switchedToInput = true;
        this.clientHeosCli.cancelResume(); // the slot holds this input: no music to wait for
      } else {
        this.cancelResume(); // another input was chosen: don't switch back to music
      }
    }
    const inputID = DenonClientHybrid.heosInputFromAvrInput(
      avrInput,
      this.knownInputIds,
    );
    if (inputID) {
      this.debugLog(`Input changed on the receiver: ${avrInput} → ${inputID}`);
      this.inputUpdateCallback?.(inputID);
      return;
    }
    // a HEOS music source or an input HEOS doesn't offer: ask HEOS for the current source
    this.clientHeosCli
      .getInput()
      .then((heosInput) => {
        this.debugLog(
          `Input changed on the receiver: ${avrInput} → ${heosInput} (from HEOS)`,
        );
        this.inputUpdateCallback?.(heosInput);
      })
      .catch((error) =>
        this.debugLog(
          `Could not read the current input after the receiver reported ${avrInput}:`,
          error instanceof Error ? error.message : error,
        ),
      );
  }
}

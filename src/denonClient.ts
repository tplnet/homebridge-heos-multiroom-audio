import type { FavoriteStation, NowPlaying } from "./favorites.js";
import { Mutex } from "async-mutex";
import * as net from "net";
import { StringDecoder } from "node:string_decoder";

interface IDenonClientConnectionParams {
  readonly host: string;
  readonly port: number;
  readonly connect_timeout: number;
  readonly response_timeout: number;
  readonly command_prefix: string | undefined;
  readonly command_separator: string;
  readonly response_separator: string;
  readonly all_responses_to_generic: boolean;
}

export interface CommandSpec {
  readonly COMMAND: string;
  readonly PARAMS?: string;
  readonly EXP_RES?: RegExp;
  /** Response timeout for this command (ms); defaults to the client's response timeout. */
  readonly TIMEOUT?: number;
}

export interface ValueMapping<T> {
  readonly VALUE: string;
  readonly MAP: T;
}

export type ValueMap<T> = Readonly<Record<string, ValueMapping<T>>>;

export interface ProtocolCommand<T = unknown> {
  readonly GET?: CommandSpec;
  readonly SET?: CommandSpec;
  readonly EVENT?: CommandSpec;
  readonly VALUES?: ValueMap<T>;
}

export type DebugLogCallback = (message: string, ...parameters: any[]) => void;

export interface IDenonClient {
  readonly serialNumber: string;
  readonly name: string;
  readonly defaultInputs: DefaultInput[];

  isConnected(): boolean;
  /** Uses another IP address from now on (the address of the device has changed). */
  setHost(host: string): void;
  getPower(raceStatus?: RaceStatus): Promise<boolean>;
  setPower(power: boolean): Promise<boolean>;
  getPlaying(raceStatus?: RaceStatus): Promise<Playing>;
  setPlaying(playing: Playing): Promise<Playing>;
  setPlayNext(): Promise<void>;
  setPlayPrevious(): Promise<void>;
  getMute(raceStatus?: RaceStatus): Promise<boolean>;
  setMute(mute: boolean): Promise<boolean>;
  getVolume(raceStatus?: RaceStatus): Promise<number>;
  setVolume(volume: number): Promise<number>;
  setVolumeUp(volumeIncrement: number): Promise<void>;
  setVolumeDown(volumeDecrement: number): Promise<void>;
  getInput(raceStatus?: RaceStatus): Promise<string>;
  setInput(inputID: string): Promise<string>;
  /** The id the device reports for an input that can be configured with another id, too. */
  canonicalInputID?(inputID: string): string;
  /**
   * Reads the physical inputs of the device.
   * @returns undefined if the protocol can't list the inputs
   */
  getInputSources(): Promise<DefaultInput[] | undefined>;
  /**
   * Inputs that are only used to show the current source (e.g. streaming services), if the inputs could be read from the device.
   */
  readonly displayOnlyInputs: DefaultInput[];
  /**
   * HEOS favorite that is started when switching on a HEOS CLI device that has nothing to resume (0 = disabled).
   * Not used by protocols with a real power state.
   */
  setPowerOnFavorite?(preset: number, infoLog?: (message: string) => void): void;
  /**
   * Names of the HEOS favorites of the HEOS account, in the order of the favorite numbers (1, 2, …).
   */
  getFavorites?(): Promise<string[]>;
  /**
   * Quick Select slot that is started instead of the HEOS favorite when switching on finds nothing to resume (0 = favorite).
   */
  setPowerOnQuickSelect?(slot: number): void;
  /**
   * Names of the Quick Select slots of the device, in the order of the slot numbers (1, 2, …).
   */
  getQuickSelects?(): Promise<string[]>;
  /**
   * Plays a Quick Select slot; a device in standby is switched on for it.
   * @returns false if it didn't start, or if another command came in between
   */
  startQuickSelect?(slot: number): Promise<boolean>;
  /** The HEOS favorites with their stations, in the order of the favorite numbers. */
  getFavoriteStations?(): Promise<FavoriteStation[]>;
  /**
   * Plays a HEOS favorite by its number; a device in standby is switched on for it.
   * @returns false if it didn't start, or if another command came in between
   */
  startFavorite?(preset: () => Promise<number>, label: string): Promise<boolean>;
  /** What the device is playing (not playing: also if a receiver is on another input). */
  getNowPlaying?(): Promise<NowPlaying>;
  /** Called when the playback or what is played changes; the new state has to be read. */
  setPlaybackListener?(listener: () => void): void;
  /**
   * Identifies what the device is playing: a radio station by itself, music services (e.g. Spotify) only by the service,
   * because their titles change all the time. Undefined if there is nothing to tell.
   */
  getSourceKey?(): Promise<string | undefined>;
}

export abstract class DenonClient implements IDenonClient {
  /**
   * TCP keepalive: after this idle time (ms) the operating system checks whether the device is still there, so a
   * connection that died without being closed (power cut, Wi-Fi gone) is noticed and opened again.
   */
  static readonly KEEPALIVE_DELAY = 30_000;

  /**
   * After a failed connection attempt, commands fail at once with the same error for this time (ms) instead of each
   * waiting for its own attempt (several queued requests of the Home app would otherwise take 5 seconds each).
   */
  static RECONNECT_PAUSE = 5_000;

  private lastConnectFailure: { error: unknown; at: number } | undefined;

  public readonly serialNumber: string;
  public readonly name: string;
  public params: IDenonClientConnectionParams;
  public readonly defaultInputs: DefaultInput[];
  private socket: net.Socket | undefined;
  private sendMutex;
  private pendingData: string;
  /** Keeps the bytes of a character (e.g. an umlaut) that is split between two packets. */
  private decoder: StringDecoder;
  /** Counts the data events from the device (to see whether anything came back while a command was waiting). */
  private dataReceived = 0;
  protected responseCallback: ResponseCallback | undefined;

  protected debugLogCallback;
  protected powerUpdateCallback;
  protected muteUpdateCallback;
  protected volumeUpdateCallback;
  protected inputUpdateCallback;

  constructor(
    serialNumber: string,
    name: string,
    params: IDenonClientConnectionParams,
    defaultInputs: DefaultInput[] = [],
    debugLogCallback?: (message: string, ...parameters: any[]) => void,
    powerUpdateCallback?: (power: boolean) => void,
    muteUpdateCallback?: (mute: boolean) => void,
    volumeUpdateCallback?: (volume: number) => void,
    inputUpdateCallback?: (input: string) => void,
  ) {
    this.serialNumber = serialNumber;
    this.name = name;
    this.params = params;
    this.defaultInputs = defaultInputs;

    this.socket = undefined;
    this.sendMutex = new Mutex();
    this.pendingData = "";
    this.decoder = new StringDecoder("utf8");
    this.responseCallback = undefined;

    this.debugLogCallback = debugLogCallback;
    this.powerUpdateCallback = powerUpdateCallback;
    this.muteUpdateCallback = muteUpdateCallback;
    this.volumeUpdateCallback = volumeUpdateCallback;
    this.inputUpdateCallback = inputUpdateCallback;
  }

  protected async connect(): Promise<void> {
    const release = await this.sendMutex.acquire();
    try {
      await this.ensureConnected();
    } finally {
      release();
    }
  }

  /** Connects if needed; must be called while holding the send mutex. */
  private async ensureConnected(): Promise<void> {
    if (this.isConnected()) {
      return;
    }
    const failure = this.lastConnectFailure;
    if (failure && Date.now() - failure.at < DenonClient.RECONNECT_PAUSE) {
      this.debugLog("Not connecting again yet: the last attempt failed just now.");
      throw failure.error;
    }
    const host = this.params.host;
    try {
      await this.connectUnchecked();
      this.lastConnectFailure = undefined;
    } catch (error) {
      if (host === this.params.host) {
        this.lastConnectFailure = { error, at: Date.now() };
        throw error;
      }
    }
    if (host !== this.params.host) {
      // the address changed during the attempt
      if (this.socket) {
        this.dropConnection(this.socket);
      }
      await this.ensureConnected();
    }
  }

  /** Uses another IP address from now on: closes the connection to the old one and connects again. */
  public setHost(host: string): void {
    if (host === this.params.host) {
      return;
    }
    this.params = { ...this.params, host };
    this.lastConnectFailure = undefined;
    if (this.socket) {
      this.dropConnection(this.socket, new Error("The IP address of the device has changed."));
    }
    // connect right away, so that changes on the device are reported again
    this.connect().catch((error) => this.debugLog("Could not connect to the new address:", error instanceof Error ? error.message : error));
  }

  protected async connectUnchecked(): Promise<void> {
    this.debugLog("Establishing new connection...");
    this.pendingData = "";
    this.decoder = new StringDecoder("utf8");
    this.responseCallback = undefined;

    let newSocket: net.Socket | undefined;
    try {
      newSocket = await new Promise<net.Socket>((resolve, reject) => {
        const socket = net.createConnection({
          host: this.params.host,
          port: this.params.port,
          timeout: 0, // no client-side idle timeout
        });

        // No reply at all (device off, SYN dropped) -> this is what fires.
        const connectTimer = setTimeout(() => {
          cleanup();
          socket.destroy();
          reject(new ConnectionTimeoutException(this.params));
        }, this.params.connect_timeout);

        const cleanup = () => {
          clearTimeout(connectTimer);
          socket.removeListener("connect", onConnect);
          socket.removeListener("error", onError);
        };

        const onConnect = () => {
          cleanup();
          this.debugLog("New connection established.");
          resolve(socket);
        };

        const onError = (error: NodeJS.ErrnoException) => {
          cleanup();
          socket.destroy();
          // Host/network unreachable == device is off. Fold into the same exception.
          if (error.code === "EHOSTUNREACH" || error.code === "ENETUNREACH" || error.code === "ETIMEDOUT" || error.code === "ECONNREFUSED") {
            this.debugLog(`Device unreachable (${error.code}).`);
            reject(new ConnectionTimeoutException(this.params));
          } else {
            reject(error);
          }
        };

        socket.once("connect", onConnect);
        socket.once("error", onError);
      });

      // Long-lived handlers, only after we truly have a connection.
      newSocket.setKeepAlive(true, DenonClient.KEEPALIVE_DELAY);
      newSocket.on("timeout", () => {
        // client-side idle timeout, not a response timeout.
        this.debugLog("Connection timed out (client-side, idle).");
        this.dropConnection(newSocket!, new Error("Connection timed out while waiting for a response."));
      });
      newSocket.on("close", () => {
        this.debugLog("Connection has closed.");
        if (this.socket === newSocket) {
          this.socket = undefined;
          this.rejectPendingResponse(new Error("Connection closed while waiting for a response."));
        }
      });
      newSocket.on("error", (error) => {
        this.debugLog("Socket error after connect:", error.message);
        this.dropConnection(newSocket!, error);
      });
      newSocket.on("data", (data) => this.dataHandler(data));

      this.socket = newSocket;
      await this.subscribeToChangeEvents();
    } catch (error) {
      if (newSocket && !newSocket.destroyed) {
        this.debugLog("Destroying socket.");
        newSocket.destroy();
      }
      this.debugLog("Catching and throwing:", error instanceof Error ? error.message : error);
      throw error;
    }
  }

  protected abstract subscribeToChangeEvents(): Promise<void>;

  protected async sendCommand(
    command: ProtocolCommand,
    commandMode: CommandMode,
    { pid, value, passPayload = false }: { value?: string; pid?: number; passPayload?: boolean },
  ): Promise<string> {
    const specCommand = commandMode === CommandMode.GET ? command.GET : command.SET;
    if (!specCommand) {
      throw new Error(`Command does not support mode ${CommandMode[commandMode]}.`);
    }

    let commandStr = specCommand.COMMAND + (specCommand.PARAMS ?? "");
    if (pid !== undefined) {
      commandStr = commandStr.replace("[PID]", () => pid.toString());
    }
    if (value !== undefined) {
      commandStr = commandStr.replace("[VALUE]", () => value);
    }

    if (!specCommand.EXP_RES) {
      return await this.send(commandStr, specCommand.COMMAND, undefined, passPayload);
    }

    const response = await this.send(commandStr, specCommand.COMMAND, specCommand.EXP_RES, passPayload, specCommand.TIMEOUT);
    if (command.VALUES) {
      // validates the response against the known values
      mapResponse(command.VALUES, response, `response for command ${commandStr}`);
    }
    return response;
  }

  protected async send(command: string, rawCommand?: string, expectedResponse?: RegExp, passPayload: boolean = false, timeout?: number): Promise<string> {
    const release = await this.sendMutex.acquire();
    try {
      await this.ensureConnected();
      return await this.sendUnchecked(command, rawCommand, expectedResponse, passPayload, timeout);
    } finally {
      release();
    }
  }

  protected async sendUnchecked(
    command: string,
    rawCommand?: string,
    expectedResponse?: RegExp,
    passPayload: boolean = false,
    timeout: number = this.params.response_timeout,
  ): Promise<string> {
    const fullCommand = this.params.command_prefix ? this.params.command_prefix + command : command;
    this.debugLog("Sending command:", fullCommand);
    const socket = this.socket;
    if (!socket) {
      throw new Error(`Cannot send command '${fullCommand}': not connected.`);
    }

    if (!expectedResponse) {
      socket.write(fullCommand + this.params.command_separator);
      return "";
    }

    let timer: NodeJS.Timeout | undefined;
    const dataBefore = this.dataReceived;
    return new Promise<string>((resolve, reject) => {
      this.responseCallback = new ResponseCallback(resolve, reject, rawCommand ?? command, expectedResponse, passPayload);
      timer = setTimeout(() => {
        reject(new ResponseTimeoutException(fullCommand, timeout));
        if (this.dataReceived === dataBefore) {
          // Nothing at all came back: the connection is probably dead without having been closed. Open a new one next time.
          this.debugLog("No data from the device while waiting for the response; the connection is opened again for the next command.");
          this.dropConnection(socket);
        }
      }, timeout);
      socket.write(fullCommand + this.params.command_separator);
    }).finally(() => {
      clearTimeout(timer);
      this.responseCallback = undefined;
    });
  }

  /**
   * Closes the given connection if it is still the current one; a command waiting for a response fails with the error.
   */
  protected dropConnection(socket: net.Socket, error?: Error) {
    if (this.socket === socket) {
      this.socket = undefined;
      if (error) {
        this.rejectPendingResponse(error);
      }
    }
    socket.destroy();
  }

  /**
   * Rejects the currently pending command (if any) with the given error.
   */
  protected rejectPendingResponse(error: Error) {
    const pending = this.responseCallback;
    this.responseCallback = undefined;
    pending?.reject(error);
  }

  private dataHandler(incomingData: Buffer | string) {
    // Socket 'data' events are delivered sequentially on the event loop, so no locking is required here.
    this.dataReceived++;
    const currentData = this.pendingData + (typeof incomingData === "string" ? incomingData : this.decoder.write(incomingData));
    const chunks = currentData.split(this.params.response_separator);
    this.pendingData = chunks.pop() ?? "";

    for (const chunk of chunks) {
      try {
        this.responseRouter(chunk);
      } catch (error) {
        // Never let a malformed or unexpected message escape from the socket event handler,
        // as this would surface as an uncaught exception and take down the whole Homebridge process.
        this.debugLog("Error while processing incoming data:", error instanceof Error ? error.message : error);
      }
    }
  }

  protected abstract responseRouter(response: string): void;

  protected debugLog(message: string, ...parameters: any[]) {
    if (this.debugLogCallback) {
      this.debugLogCallback(message, ...parameters);
    }
  }

  public isConnected(): boolean {
    return this.socket !== undefined;
  }

  public abstract getPower(raceStatus?: RaceStatus): Promise<boolean>;

  public abstract setPower(power: boolean): Promise<boolean>;

  public abstract getPlaying(raceStatus?: RaceStatus): Promise<Playing>;

  public abstract setPlaying(playing: Playing): Promise<Playing>;

  public abstract setPlayNext(): Promise<void>;

  public abstract setPlayPrevious(): Promise<void>;

  public abstract getMute(raceStatus?: RaceStatus): Promise<boolean>;

  public abstract setMute(mute: boolean): Promise<boolean>;

  public abstract getVolume(raceStatus?: RaceStatus): Promise<number>;

  public abstract setVolume(volume: number): Promise<number>;

  public abstract setVolumeUp(volumeIncrement: number): Promise<void>;

  public abstract setVolumeDown(volumeDecrement: number): Promise<void>;

  public abstract getInput(raceStatus?: RaceStatus): Promise<string>;

  public abstract setInput(inputID: string): Promise<string>;

  public readonly displayOnlyInputs: DefaultInput[] = [];

  public async getInputSources(): Promise<DefaultInput[] | undefined> {
    return undefined;
  }
}

export enum CommandMode {
  GET,
  SET,
}

class ResponseCallback {
  public readonly callback: (response: string) => void;
  public readonly reject: (error: Error) => void;
  public readonly command: string;
  public readonly expectedResponse: RegExp;
  public readonly passPayload: boolean;

  constructor(callback: (response: string) => void, reject: (error: Error) => void, command: string, expectedResponse: RegExp, passPayload = false) {
    this.callback = callback;
    this.reject = reject;
    this.command = command;
    this.expectedResponse = expectedResponse;
    this.passPayload = passPayload;
  }
}

export class RaceStatus {
  private static readonly ID_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

  private running = true;
  public readonly raceId = RaceStatus.ID_CHARS[Math.floor(Math.random() * 36)] + RaceStatus.ID_CHARS[Math.floor(Math.random() * 36)];

  public isRunning(): boolean {
    return this.running;
  }

  public setRaceOver() {
    this.running = false;
  }
}

export class DefaultInput {
  public readonly inputID: string;
  public readonly displayName: string;

  constructor(inputID: string, displayName: string) {
    this.inputID = inputID;
    this.displayName = displayName;
  }
}

export enum Playing {
  PLAY,
  PAUSE,
  STOP,
  UNSUPPORTED,
}

export const isPlaying: Record<Playing, boolean> = {
  [Playing.PLAY]: true,
  [Playing.PAUSE]: false,
  [Playing.STOP]: false,
  [Playing.UNSUPPORTED]: false,
};

export function findMapByValue<T>(values: ValueMap<T>, value: string): T | undefined {
  return Object.values(values).find((entry) => entry.VALUE === value)?.MAP;
}

export function findValueByMap<T>(values: ValueMap<T>, mapValue: T): string | undefined {
  return Object.values(values).find((entry) => entry.MAP === mapValue)?.VALUE;
}

/**
 * Maps a raw protocol value to its internal representation.
 * @throws InvalidResponseException if the value is unknown.
 */
export function mapResponse<T>(values: ValueMap<T>, value: string, description: string): T {
  const mapped = findMapByValue(values, value);
  if (mapped === undefined) {
    throw new InvalidResponseException(
      `Unexpected ${description}`,
      Object.values(values).map((entry) => entry.VALUE),
      value,
    );
  }
  return mapped;
}

export class ConnectionTimeoutException extends Error {
  constructor(params: IDenonClientConnectionParams) {
    super(`connection to ${params.host}:${params.port} timed out after ${params.connect_timeout}ms.`); // Pass the message to the parent Error class
    this.name = "ConnectionTimeoutException"; // Set the error name

    // Ensure the prototype chain is correctly set for instanceof checks
    Object.setPrototypeOf(this, ConnectionTimeoutException.prototype);
  }
}

export class ResponseTimeoutException extends Error {
  constructor(command: string, timeout: number) {
    super(`response for command '${command}' timed out after ${timeout}ms.`); // Pass the message to the parent Error class
    this.name = "ResponseTimeoutException"; // Set the error name

    // Ensure the prototype chain is correctly set for instanceof checks
    Object.setPrototypeOf(this, ResponseTimeoutException.prototype);
  }
}

export class CommandFailedException extends Error {
  /** Error id reported by the device (HEOS CLI: eid), if any. */
  public readonly errorId?: number;
  /** Error text reported by the device (HEOS CLI: text), if any. */
  public readonly errorText?: string;

  constructor(command: string, errorId?: number, errorText?: string) {
    const details = CommandFailedException.formatReason(errorId, errorText);
    super(`Execution of command "${command}" has failed on the server side${details ? ` (${details})` : ""}.`); // Pass the message to the parent Error class
    this.name = "CommandFailedException"; // Set the error name
    this.errorId = errorId;
    this.errorText = errorText;

    // Ensure the prototype chain is correctly set for instanceof checks
    Object.setPrototypeOf(this, CommandFailedException.prototype);
  }

  /** Short reason for the log, e.g. "eid=13: Processing previous command". */
  get reason(): string {
    return CommandFailedException.formatReason(this.errorId, this.errorText) || "no reason given by the device";
  }

  private static formatReason(errorId?: number, errorText?: string): string {
    return [errorId !== undefined ? `eid=${errorId}` : undefined, errorText].filter(Boolean).join(": ");
  }
}

export class InvalidResponseException extends Error {
  public expectedResponses?: string[];
  public actualResponse?: string;

  constructor(message: string, expectedResponses?: string[], actualResponse?: string) {
    super(InvalidResponseException.buildFullMessage(message, expectedResponses, actualResponse)); // Pass the message to the parent Error class
    this.name = "InvalidResponseException"; // Set the error name
    this.expectedResponses = expectedResponses;
    this.actualResponse = actualResponse;

    // Ensure the prototype chain is correctly set for instanceof checks
    Object.setPrototypeOf(this, InvalidResponseException.prototype);
  }

  private static buildFullMessage(message: string, expectedResponses?: string[], actualResponse?: string): string {
    let fullMessage = message;
    if (expectedResponses) {
      if (actualResponse) {
        fullMessage += ` (Actual response: ${JSON.stringify(actualResponse)}; Expected responses: ${expectedResponses.join(" | ")})`;
      } else {
        fullMessage += ` (Expected response: ${expectedResponses.join(" | ")})`;
      }
    } else if (actualResponse) {
      fullMessage += ` (Actual response: ${actualResponse})`;
    }
    return fullMessage;
  }
}

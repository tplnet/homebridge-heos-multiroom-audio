import {
  CommandFailedException,
  CommandMode,
  ConnectionTimeoutException,
  DefaultInput,
  DenonClient,
  findValueByMap,
  InvalidResponseException,
  isPlaying,
  mapResponse,
  Playing,
  ProtocolCommand,
  RaceStatus,
} from "./denonClient.js";
import { ControlMode } from "./controlMode.js";
import { isTuneInId, readAllFavorites, type FavoriteStation, type NowPlaying } from "./favorites.js";

interface HeosResponse {
  heos: {
    command: string;
    result?: string;
    success?: string;
    message?: string;
  };
  payload?: unknown;
}

type PlaybackResult = "playing" | "notStarted" | "noReaction" | "cancelled";

/** Play state and number of playback events before a command. */
interface PlaybackSnapshot {
  state?: string;
  events: number;
}

/** Answer to player/get_now_playing_media (the fields used here). */
interface NowPlayingMedia {
  /** Music service, e.g. 3 = TuneIn, 4 = Spotify. */
  sid?: number | string;
  type?: string;
  mid?: string;
  station?: string;
  song?: string;
  artist?: string;
  album?: string;
  /** TuneIn id of a radio station, e.g. "s12345". */
  album_id?: string;
}

export class DenonClientHeosCli extends DenonClient {
  public readonly controlMode = ControlMode.HEOSCLI;

  protected static readonly PROTOCOL = {
    GLOBAL_CHANGE_EVENT_REGEX: /^event\/(\w+)$/,
    // player ids can be negative (e.g. pid=-1234567890)
    PID_REGEX: /(?:^|&)pid=(-?\d+)/,
    EVENT_SUB: {
      SET: {
        COMMAND: "system/register_for_change_events",
        PARAMS: "?enable=[VALUE]",
        EXP_RES: /enable=(\w+)/,
      },
      VALUES: {
        ON: {
          VALUE: "on",
          MAP: true,
        },
        OFF: {
          VALUE: "off",
          MAP: false,
        },
      },
    },
    PLAYERS: {
      GET: {
        COMMAND: "player/get_players",
        PARAMS: "",
        EXP_RES: /^$/,
      },
    },
    PLAY_STATE: {
      GET: {
        COMMAND: "player/get_play_state",
        PARAMS: "?pid=[PID]",
        EXP_RES: /state=(\w+)/,
      },
      SET: {
        COMMAND: "player/set_play_state",
        PARAMS: "?pid=[PID]&state=[VALUE]",
        EXP_RES: /state=(\w+)/,
      },
      EVENT: {
        COMMAND: "event/player_state_changed",
        EXP_RES: /state=(\w+)/,
      },
      VALUES: {
        PLAY: {
          VALUE: "play",
          MAP: Playing.PLAY,
        },
        PAUSE: {
          VALUE: "pause",
          MAP: Playing.PAUSE,
        },
        STOP: {
          VALUE: "stop",
          MAP: Playing.STOP,
        },
        // Not part of the HEOS CLI specification, but sent by HEOS devices without an active source
        // (e.g. a Denon Home 150 after startup). Must come after STOP, so STOP is still sent as "stop".
        UNKNOWN: {
          VALUE: "unknown",
          MAP: Playing.STOP,
        },
      },
    },
    PLAY_PRESET: {
      // plays a HEOS favorite (preset position starting at 1)
      SET: {
        COMMAND: "browse/play_preset",
        PARAMS: "?pid=[PID]&preset=[VALUE]",
        EXP_RES: /preset=(\d+)/,
        TIMEOUT: 6000,
      },
    },
    PLAY_URL: {
      // plays a stream by its address; it is sent unchanged and has to be the last parameter (HEOS CLI specification)
      SET: {
        COMMAND: "browse/play_stream",
        PARAMS: "?pid=[PID]&url=[VALUE]",
        EXP_RES: /.*/,
        TIMEOUT: 6000,
      },
    },
    PLAY_QUICKSELECT: {
      // plays a Quick Select slot stored on the device (1-6, depending on the model)
      SET: {
        COMMAND: "player/play_quickselect",
        PARAMS: "?pid=[PID]&id=[VALUE]",
        EXP_RES: /id=(\d+)/,
        TIMEOUT: 6000,
      },
    },
    QUICKSELECTS: {
      // Quick Select slots of the device with their names
      GET: {
        COMMAND: "player/get_quickselects",
        PARAMS: "?pid=[PID]",
        EXP_RES: /pid=(-?\d+)/,
        TIMEOUT: 6000,
      },
    },
    PLAY_NEXT: {
      SET: {
        COMMAND: "player/play_next",
        PARAMS: "?pid=[PID]",
        EXP_RES: /.*/,
      },
    },
    PLAY_PREVIOUS: {
      SET: {
        COMMAND: "player/play_previous",
        PARAMS: "?pid=[PID]",
        EXP_RES: /.*/,
      },
    },
    MUTE: {
      GET: {
        COMMAND: "player/get_mute",
        PARAMS: "?pid=[PID]",
        EXP_RES: /state=(\w+)/,
      },
      SET: {
        COMMAND: "player/set_mute",
        PARAMS: "?pid=[PID]&state=[VALUE]",
        EXP_RES: /state=(\w+)/,
      },
      EVENT: {
        COMMAND: "event/player_volume_changed",
        EXP_RES: /mute=(\w+)/,
      },
      VALUES: {
        ON: {
          VALUE: "on",
          MAP: true,
        },
        OFF: {
          VALUE: "off",
          MAP: false,
        },
      },
    },
    VOLUME: {
      GET: {
        COMMAND: "player/get_volume",
        PARAMS: "?pid=[PID]",
        EXP_RES: /level=(\d+)/,
      },
      SET: {
        COMMAND: "player/set_volume",
        PARAMS: "?pid=[PID]&level=[VALUE]",
        EXP_RES: /level=(\d+)/,
      },
      EVENT: {
        COMMAND: "event/player_volume_changed",
        EXP_RES: /level=(\d+)/,
      },
    },
    VOLUME_UP: {
      SET: {
        COMMAND: "player/volume_up",
        PARAMS: "?pid=[PID]&step=[VALUE]",
        EXP_RES: /step=(\d+)/,
      },
    },
    VOLUME_DOWN: {
      SET: {
        COMMAND: "player/volume_down",
        PARAMS: "?pid=[PID]&step=[VALUE]",
        EXP_RES: /step=(\d+)/,
      },
    },
    FAVORITES: {
      // HEOS favorites of the signed-in HEOS account (source id 1028), in the order of the preset numbers
      GET: {
        COMMAND: "browse/browse",
        PARAMS: "?sid=1028",
        EXP_RES: /returned=(\d+)/,
        TIMEOUT: 6000,
      },
    },
    ACCOUNT: {
      // whether the device is signed in to a HEOS account; the answer also holds the user name (masked in the debug log)
      GET: {
        COMMAND: "system/check_account",
        EXP_RES: /^(signed_in|signed_out)/,
      },
    },
    MORE_FAVORITES: {
      // further favorites if there are more than fit into one answer ("50,99")
      GET: {
        COMMAND: "browse/browse",
        PARAMS: "?sid=1028&range=[VALUE]",
        EXP_RES: /returned=(\d+)/,
        TIMEOUT: 6000,
      },
    },
    INPUT_SOURCES: {
      // inputs of this player: the AUX input source (sid=1027) contains one entry per player, with sid = pid
      GET: {
        COMMAND: "browse/browse",
        PARAMS: "?sid=[PID]",
        EXP_RES: /returned=(\d+)/,
        // the device first answers "command under process", the result may take a few seconds
        TIMEOUT: 6000,
      },
    },
    INPUT: {
      GET: {
        COMMAND: "player/get_now_playing_media",
        PARAMS: "?pid=[PID]",
        EXP_RES: /.*/,
      },
      SET: {
        COMMAND: "browse/play_input",
        PARAMS: "?pid=[PID]&input=inputs/[VALUE]",
        EXP_RES: /input=inputs\/(\w+)/,
      },
      EVENT: {
        COMMAND: "event/player_now_playing_changed",
        EXP_RES: /.*/,
      }, // TODO implement change event
    },
  };

  public static readonly HEOS_SOURCES = {
    1: new DefaultInput("pandora", "Pandora"),
    3: new DefaultInput("tunein", "TuneIn"),
    4: new DefaultInput("spotify", "Spotify"),
    5: new DefaultInput("deezer", "Deezer"),
    6: new DefaultInput("napster", "Napster"),
    7: new DefaultInput("iheartradio", "iHeartRadio"),
    8: new DefaultInput("siriusxm", "SiriusXM"),
    9: new DefaultInput("soundcloud", "SoundCloud"),
    10: new DefaultInput("tidal", "Tidal"),
    13: new DefaultInput("amazonmusic", "Amazon Music"),
    18: new DefaultInput("qqmusic", "QQ Music"),
    30: new DefaultInput("qobuz", "qobuz"),
    1024: new DefaultInput("local", "Local Network"),
    1025: new DefaultInput("heos_playlists", "HEOS Playlists"),
    1026: new DefaultInput("heos_history", "HEOS History"),
    1027: new DefaultInput("heos_auxinputs", "AUX Inputs"),
    1028: new DefaultInput("heos_favorites", "HEOS Favorites"),
  } as const;

  public static readonly INPUT_SOURCES = [
    new DefaultInput("aux_in_1", "AUX In 1"),
    new DefaultInput("aux_in_2", "AUX In 2"),
    new DefaultInput("aux_in_3", "AUX In 3"),
    new DefaultInput("aux_in_4", "AUX In 4"),
    new DefaultInput("aux_single", "AUX Single"),
    new DefaultInput("aux1", "AUX 1"),
    new DefaultInput("aux2", "AUX 2"),
    new DefaultInput("aux3", "AUX 3"),
    new DefaultInput("aux4", "AUX 4"),
    new DefaultInput("aux5", "AUX 5"),
    new DefaultInput("aux6", "AUX 6"),
    new DefaultInput("aux7", "AUX 7"),
    new DefaultInput("aux_8k", "AUX 8K"),
    new DefaultInput("line_in_1", "Line In 1"),
    new DefaultInput("line_in_2", "Line In 2"),
    new DefaultInput("line_in_3", "Line In 3"),
    new DefaultInput("line_in_4", "Line In 4"),
    new DefaultInput("coax_in_1", "Coax In 1"),
    new DefaultInput("coax_in_2", "Coax In 2"),
    new DefaultInput("optical_in_1", "Optical In 1"),
    new DefaultInput("optical_in_2", "Optical In 2"),
    new DefaultInput("optical_in_3", "Optical In 3"),
    new DefaultInput("hdmi_in_1", "HDMI In 1"),
    new DefaultInput("hdmi_in_2", "HDMI In 2"),
    new DefaultInput("hdmi_in_3", "HDMI In 3"),
    new DefaultInput("hdmi_in_4", "HDMI In 4"),
    new DefaultInput("hdmi_arc_1", "HDMI ARC 1"),
    new DefaultInput("cable_sat", "Cable/SAT"),
    new DefaultInput("dvd", "DVD"),
    new DefaultInput("bluray", "Blu-ray"),
    new DefaultInput("game", "Game"),
    new DefaultInput("game2", "Game 2"),
    new DefaultInput("mediaplayer", "Media Player"),
    new DefaultInput("cd", "CD"),
    new DefaultInput("tuner", "Tuner"),
    new DefaultInput("hdradio", "HD Radio"),
    new DefaultInput("tvaudio", "TV Audio"),
    new DefaultInput("phono", "Phono"),
    new DefaultInput("usbdac", "USB DAC"),
    new DefaultInput("analog_in_1", "Analog In 1"),
    new DefaultInput("analog_in_2", "Analog In 2"),
    new DefaultInput("recorder_in_1", "Recorder In 1"),
    new DefaultInput("tv", "TV"),
  ];

  /**
   * Music sources that can't be selected as input, but are shown as current input while playing.
   */
  public static readonly DISPLAY_ONLY_INPUT_SOURCES = [
    ...Object.values(DenonClientHeosCli.HEOS_SOURCES),
    new DefaultInput("airplay", "AirPlay"),
    // stations added by their stream address: they belong to no HEOS source (sid 0)
    new DefaultInput("internet_radio", "Internet Radio"),
  ];

  /**
   * Fallback if the inputs can't be read from the device: all known physical inputs.
   */
  public static readonly DEFAULT_INPUT_SOURCES = [...DenonClientHeosCli.DISPLAY_ONLY_INPUT_SOURCES, ...DenonClientHeosCli.INPUT_SOURCES];

  public readonly displayOnlyInputs = DenonClientHeosCli.DISPLAY_ONLY_INPUT_SOURCES;

  private player_id: number | undefined;
  /** HEOS favorite (1, 2, …) that is started when switching on without something to resume; 0 = disabled. */
  private powerOnFavorite = 1;
  private powerOnQuickSelect = 0;
  // radio streams may need a few seconds of buffering before the device reports "play"
  private static readonly PLAY_VERIFY_CHECKS = 8;
  private playVerifyIntervalMs = 1000;
  // without any reaction of the device (no event, same play state), the command was lost: no need to wait longer
  private static readonly PLAY_REACTION_CHECKS = 3;
  private static readonly RESTART_REACTION_CHECKS = 5;
  // a radio station the device is loading: a Denon Home Amp needs about 15 seconds after standby
  private static readonly STATION_CHECKS = 25;
  /** Number of the current attempt to resume playback; a higher number cancels the ones before. */
  private resumeRun = 0;
  /** Counts the events about the playback of this player. */
  private playbackEvents = 0;
  /** Log for actions the user should see without debug logging (e.g. starting the power on favorite). */
  private infoLog: (message: string) => void = (message) => this.debugLog(message);
  private player_name: string | undefined;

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
    super(
      serialNumber,
      name,
      {
        host: host,
        port: ControlMode.HEOSCLI,
        connect_timeout: connect_timeout,
        response_timeout: response_timeout,
        command_prefix: "heos://",
        command_separator: "\r\n",
        response_separator: "\r\n",
        all_responses_to_generic: false,
      },
      DenonClientHeosCli.DEFAULT_INPUT_SOURCES,
      debugLogCallback,
      powerUpdateCallback,
      muteUpdateCallback,
      volumeUpdateCallback,
      inputUpdateCallback,
    );

    this.player_id = undefined;
    this.findPlayerId().catch((error) => {
      // The player id is looked up again lazily before the next command, so a failure here is not fatal.
      if (error instanceof ConnectionTimeoutException) {
        this.debugLog(`Error connecting client '${this.name}' at ${this.params.host}:${this.params.port} -`, error.message);
      } else {
        this.debugLog(`Error looking up the player id for '${this.name}' -`, error instanceof Error ? error.message : error);
      }
    });
  }

  private playerIdLookup: Promise<void> | undefined;

  /** Looks up the player id; concurrent calls share one request. */
  private findPlayerId(): Promise<void> {
    this.playerIdLookup ??= this.findPlayerIdUncached().finally(() => {
      this.playerIdLookup = undefined;
    });
    return this.playerIdLookup;
  }

  private async findPlayerIdUncached() {
    const payload_str = await super.sendCommand(DenonClientHeosCli.PROTOCOL.PLAYERS, CommandMode.GET, { passPayload: true });
    const payload = JSON.parse(payload_str);
    if (!Array.isArray(payload)) {
      throw new InvalidResponseException("Payload is not an array!", undefined, payload_str);
    }
    for (const player of payload) {
      if (player.serial === this.serialNumber) {
        this.player_id = player.pid;
        this.player_name = player.name;
        return;
      }
    }
    throw new InvalidResponseException("Player list does not include serial " + this.serialNumber);
  }

  protected async subscribeToChangeEvents(): Promise<void> {
    const commandStr = (DenonClientHeosCli.PROTOCOL.EVENT_SUB.SET.COMMAND + DenonClientHeosCli.PROTOCOL.EVENT_SUB.SET.PARAMS).replace(
      "[VALUE]",
      DenonClientHeosCli.PROTOCOL.EVENT_SUB.VALUES.ON.VALUE,
    );
    const response = await this.sendUnchecked(commandStr, DenonClientHeosCli.PROTOCOL.EVENT_SUB.SET.COMMAND, DenonClientHeosCli.PROTOCOL.EVENT_SUB.SET.EXP_RES);
    const enabled = mapResponse(DenonClientHeosCli.PROTOCOL.EVENT_SUB.VALUES, response, "event subscription state");

    if (!enabled) {
      throw new CommandFailedException(commandStr);
    }
  }

  /** HEOS CLI error id "Invalid ID": e.g. the player id changed (new player list after a restart or firmware update). */
  static readonly ERROR_INVALID_ID = 2;

  /** Reads error id and text of a failure message ("eid=13&text=Processing previous command&pid=..."). */
  static parseError(message: string | undefined): { errorId?: number; errorText?: string } {
    const eid = message?.match(/(?:^|&)eid=(\d+)/);
    const text = message?.match(/(?:^|&)text=([^&]*)/);
    let errorText = text?.[1];
    if (errorText !== undefined) {
      try {
        errorText = decodeURIComponent(errorText.replace(/\+/g, " "));
      } catch {
        // keep the raw text
      }
    }
    return { errorId: eid ? Number(eid[1]) : undefined, errorText: errorText || undefined };
  }

  protected async sendCommand(
    command: ProtocolCommand,
    commandMode: CommandMode,
    { value, passPayload = false }: { value?: string; passPayload?: boolean },
  ): Promise<string> {
    if (this.player_id === undefined) {
      await this.findPlayerId();
    }
    try {
      return await super.sendCommand(command, commandMode, { pid: this.player_id, value: value, passPayload: passPayload });
    } catch (error) {
      if (!(error instanceof CommandFailedException) || error.errorId !== DenonClientHeosCli.ERROR_INVALID_ID) {
        throw error;
      }
      // the player id may no longer be valid: look it up again and repeat the command once if it changed
      const oldId = this.player_id;
      try {
        await this.findPlayerId();
      } catch (lookupError) {
        this.debugLog("Looking up the player id again failed:", lookupError instanceof Error ? lookupError.message : lookupError);
        throw error;
      }
      if (this.player_id === oldId) {
        throw error;
      }
      this.infoLog(`The HEOS player id changed (${oldId} → ${this.player_id}). Repeating the command.`);
      return super.sendCommand(command, commandMode, { pid: this.player_id, value: value, passPayload: passPayload });
    }
  }

  protected responseRouter(response: string) {
    // never write the user name of the HEOS account to the log
    const shown = response.replace(/\bun=[^&"]*/g, "un=***");
    let r_obj: HeosResponse;
    try {
      r_obj = JSON.parse(response);
    } catch {
      throw new InvalidResponseException("Received a response that is not valid JSON!", undefined, response);
    }

    if (typeof r_obj?.heos?.command !== "string") {
      throw new InvalidResponseException("Received response that does not follow HeosCLI specifications", undefined, response);
    }

    const pending = this.responseCallback;
    if (!pending || pending.command !== r_obj.heos.command.trim()) {
      this.genericResponseHandler(r_obj);
      return;
    }

    // The HEOS CLI specification uses "result"; "success" is checked for backwards compatibility.
    const result = r_obj.heos.result ?? r_obj.heos.success;
    if (result !== undefined && result !== "success") {
      this.debugLog("Received failure response:", shown);
      const { errorId, errorText } = DenonClientHeosCli.parseError(r_obj.heos.message);
      this.rejectPendingResponse(new CommandFailedException(pending.command, errorId, errorText));
      return;
    }

    const message = r_obj.heos.message;
    if (message === undefined) {
      this.genericResponseHandler(r_obj);
      return;
    }

    const pid_match = message.match(DenonClientHeosCli.PROTOCOL.PID_REGEX);
    const message_match = !pid_match || Number(pid_match[1]) === this.player_id ? message.match(pending.expectedResponse) : null;
    if (!message_match) {
      this.genericResponseHandler(r_obj);
      return;
    }

    let out = message_match.length > 1 ? message_match[1] : message;
    if (pending.passPayload) {
      if (r_obj.payload === undefined) {
        this.rejectPendingResponse(new InvalidResponseException("Received a response that does not include a payload!", undefined, response));
        return;
      }
      out = JSON.stringify(r_obj.payload);
    }

    this.debugLog("Received response:", shown);
    this.responseCallback = undefined;
    pending.callback(out);
    if (this.params.all_responses_to_generic) {
      this.genericResponseHandler(r_obj);
    }
  }

  private genericResponseHandler(r_obj: HeosResponse) {
    const protocol = DenonClientHeosCli.PROTOCOL;
    const command = r_obj.heos.command;
    const message = r_obj.heos.message;

    if (!protocol.GLOBAL_CHANGE_EVENT_REGEX.test(command)) {
      return; // not an event
    }

    if (!message) {
      return; // global events not concerned with a particular player id are not handled
    }

    const pid_match = message.match(protocol.PID_REGEX);
    if (!pid_match || Number(pid_match[1]) !== this.player_id) {
      return; // not this player
    }

    if (/player_(state|now_playing|queue)_changed$/.test(command)) {
      this.playbackEvents++;
      if (!command.endsWith("player_queue_changed")) {
        this.playbackListener?.();
      }
    }

    // the playing position is reported every second while playing: not logged (would flood the debug log)
    if (!command.endsWith("player_now_playing_progress")) {
      this.debugLog("Received change event:", JSON.stringify(r_obj));
    }

    const matchEvent = (regex: RegExp, description: string): string => {
      const match = message.match(regex);
      if (!match) {
        throw new InvalidResponseException(`Unexpected ${description}`, [regex.toString()], message);
      }
      return match[1];
    };

    switch (command) {
      case protocol.PLAY_STATE.EVENT.COMMAND: {
        const playing = mapResponse(protocol.PLAY_STATE.VALUES, matchEvent(protocol.PLAY_STATE.EVENT.EXP_RES, "play state"), "play state");
        this.powerUpdateCallback?.(isPlaying[playing]);
        break;
      }

      // mute and volume share the same event
      case protocol.VOLUME.EVENT.COMMAND: {
        const mute = mapResponse(protocol.MUTE.VALUES, matchEvent(protocol.MUTE.EVENT.EXP_RES, "mute state"), "mute state");
        this.muteUpdateCallback?.(mute);
        this.volumeUpdateCallback?.(Number(matchEvent(protocol.VOLUME.EVENT.EXP_RES, "volume level")));
        break;
      }

      case protocol.INPUT.EVENT.COMMAND: {
        // 'now playing changed' only gives us an indication that something has changed, but no information on what has changed.
        // Therefore, we need to actively query the current input.
        if (this.inputUpdateCallback) {
          this.sendCommand(protocol.INPUT, CommandMode.GET, { passPayload: true })
            .then((payload_str) => {
              this.inputUpdateCallback?.(DenonClientHeosCli.inputPayloadToInputID(payload_str));
            })
            .catch((error) => {
              this.debugLog("Error while querying the current input after a change event:", error instanceof Error ? error.message : error);
            });
        }
        break;
      }
    }
  }

  private async getPlayingInternal(): Promise<Playing> {
    const response = await this.sendCommand(DenonClientHeosCli.PROTOCOL.PLAY_STATE, CommandMode.GET, {});
    const mappedValue = mapResponse(DenonClientHeosCli.PROTOCOL.PLAY_STATE.VALUES, response, "play state");
    return mappedValue;
  }

  public async getPlaying(raceStatus?: RaceStatus): Promise<Playing> {
    const playing = await this.getPlayingInternal();
    if (raceStatus && !raceStatus.isRunning()) {
      this.debugLog(`getPlaying was late to the party [race id: ${raceStatus.raceId}].`);
    }
    return playing;
  }

  public async setPlaying(playing: Playing): Promise<Playing> {
    if (playing !== Playing.PLAY) {
      this.cancelResume();
    }
    return this.sendPlaying(playing);
  }

  private async sendPlaying(playing: Playing): Promise<Playing> {
    const response = await this.sendCommand(DenonClientHeosCli.PROTOCOL.PLAY_STATE, CommandMode.SET, {
      value: findValueByMap(DenonClientHeosCli.PROTOCOL.PLAY_STATE.VALUES, playing),
    });
    const mappedValue = mapResponse(DenonClientHeosCli.PROTOCOL.PLAY_STATE.VALUES, response, "play state");
    return mappedValue;
  }

  public async setPlayNext(): Promise<void> {
    await this.sendCommand(DenonClientHeosCli.PROTOCOL.PLAY_NEXT, CommandMode.SET, {});
  }

  public async setPlayPrevious(): Promise<void> {
    await this.sendCommand(DenonClientHeosCli.PROTOCOL.PLAY_PREVIOUS, CommandMode.SET, {});
  }

  public async getPower(raceStatus?: RaceStatus): Promise<boolean> {
    const playing = await this.getPlayingInternal();
    if (raceStatus && !raceStatus.isRunning() && this.powerUpdateCallback) {
      this.powerUpdateCallback(isPlaying[playing]);
      this.debugLog(`getPower was late to the party [race id: ${raceStatus.raceId}].`);
    }
    return isPlaying[playing];
  }

  public setPowerOnFavorite(preset: number, infoLog?: (message: string) => void) {
    this.powerOnFavorite = preset;
    if (infoLog) {
      this.infoLog = infoLog;
    }
  }

  /** Quick Select slot started instead of the HEOS favorite when there is nothing to resume (0 = use the favorite). */
  public setPowerOnQuickSelect(slot: number) {
    this.powerOnQuickSelect = slot;
  }

  /** What is started when switching on finds nothing to resume: a Quick Select slot or a HEOS favorite. */
  private powerOnFallback(): { label: string; start: () => Promise<boolean> } | undefined {
    if (this.powerOnQuickSelect > 0) {
      const slot = this.powerOnQuickSelect;
      return { label: `Quick Select ${slot}`, start: () => this.playQuickSelect(slot) };
    }
    if (this.powerOnFavorite > 0) {
      const preset = this.powerOnFavorite;
      return { label: `HEOS favorite ${preset}`, start: () => this.playFavorite(preset) };
    }
    return undefined;
  }

  /**
   * Switching on means starting playback. If there is nothing to resume (play state "unknown", e.g. no source
   * since the speaker was started) or the device refuses to play, the configured HEOS favorite is started instead.
   */
  public async setPower(power: boolean): Promise<boolean> {
    let playing: boolean;
    if (!power) {
      playing = isPlaying[await this.setPlaying(Playing.STOP)];
    } else {
      const run = this.resumeRun + 1;
      playing = await this.resumePlayback();
      if (run !== this.resumeRun) {
        return playing; // cancelled: the state belongs to the newer command
      }
    }
    this.powerUpdateCallback?.(playing);
    return playing;
  }

  /**
   * Continues the current media, or starts the power on favorite / Quick Select slot if there is nothing to resume.
   * Also used by Hybrid after switching the device on.
   */
  public async resumePlayback(): Promise<boolean> {
    const run = ++this.resumeRun;
    const PLAY = DenonClientHeosCli.PROTOCOL.PLAY_STATE.VALUES.PLAY.VALUE;
    const rawState = await this.sendCommand(DenonClientHeosCli.PROTOCOL.PLAY_STATE, CommandMode.GET, {});
    if (rawState === PLAY) {
      this.debugLog("Already playing, nothing to do.");
      return true;
    }

    const fallback = this.powerOnFallback();
    let media: NowPlayingMedia | undefined;
    if (fallback) {
      if (rawState === DenonClientHeosCli.PROTOCOL.PLAY_STATE.VALUES.UNKNOWN.VALUE) {
        this.infoLog(`Nothing to resume, starting ${fallback.label}.`);
        return this.startFallback(fallback, run);
      }
      media = await this.readMedia();
      if (media && DenonClientHeosCli.isEmptyMedia(media)) {
        this.infoLog(`Nothing to resume (no current media), starting ${fallback.label}.`);
        return this.startFallback(fallback, run);
      }
    }

    const before = { state: rawState, events: this.playbackEvents };
    try {
      await this.sendPlaying(Playing.PLAY);
    } catch (error) {
      if (!(error instanceof CommandFailedException) || !fallback) {
        throw error;
      }
      this.infoLog(`The speaker refused to resume playback, starting ${fallback.label}.`);
      return this.startFallback(fallback, run);
    }

    if (!fallback) {
      return true;
    }

    // Some devices accept "play" without having anything to play (they stay paused), so check that playback started.
    const checks = DenonClientHeosCli.isStation(media) ? DenonClientHeosCli.STATION_CHECKS : DenonClientHeosCli.PLAY_VERIFY_CHECKS;
    let result = await this.waitForPlayback(run, before, checks, DenonClientHeosCli.PLAY_REACTION_CHECKS);
    if (result === "noReaction") {
      result = await this.restartMedia(media, run);
    }
    if (result === "playing" || result === "cancelled") {
      return result === "playing";
    }
    this.infoLog(`Playback did not start, starting ${fallback.label}.`);
    return this.startFallback(fallback, run);
  }

  public startQuickSelect(slot: number): Promise<boolean> {
    return this.startSource({ label: `Quick Select ${slot}`, start: () => this.playQuickSelect(slot) });
  }

  public async startFavorite(preset: () => Promise<number>, label: string): Promise<boolean> {
    let run = ++this.resumeRun;
    const number = await preset();
    for (let attempt = 1; attempt <= 2; attempt++) {
      if (run !== this.resumeRun || !(await this.waitForSignIn(run, label)) || run !== this.resumeRun) {
        return false;
      }
      const starting = this.startSource({ label, start: () => this.playFavorite(number) });
      run = this.resumeRun;
      if (await starting) {
        return true;
      }
      if (run !== this.resumeRun || (await this.isSignedIn()) !== false) {
        return false;
      }
    }
    return false;
  }

  /** How often and when (ms) the device is asked whether it is signed in again (overridable for tests). */
  private static readonly SIGN_IN_CHECKS = 10;
  private signInIntervalMs = 2000;

  /** Whether the device is signed in to a HEOS account, undefined if it doesn't tell. */
  private async isSignedIn(): Promise<boolean | undefined> {
    try {
      return (await this.sendCommand(DenonClientHeosCli.PROTOCOL.ACCOUNT, CommandMode.GET, {})) === "signed_in";
    } catch (error) {
      this.debugLog("Could not check the HEOS account:", error instanceof Error ? error.message : error);
      return undefined;
    }
  }

  /** HEOS favorites only play while the device is signed in. It sometimes loses that for a moment and gets it back by itself. */
  private async waitForSignIn(run: number, label: string): Promise<boolean> {
    for (let check = 0; check <= DenonClientHeosCli.SIGN_IN_CHECKS; check++) {
      if (check > 0) {
        await new Promise((resolve) => setTimeout(resolve, this.signInIntervalMs));
        if (run !== this.resumeRun) {
          return false;
        }
      }
      if ((await this.isSignedIn()) !== false) {
        return true;
      }
      if (check === 0) {
        this.infoLog(`The device is not signed in to the HEOS account at the moment. Waiting for it before starting ${label}.`);
      }
    }
    this.infoLog(`${label} can't be started: the device is still not signed in to the HEOS account. Check the account in the HEOS app.`);
    return false;
  }

  private async startSource(source: { label: string; start: () => Promise<boolean> }): Promise<boolean> {
    const run = ++this.resumeRun;
    const PLAY = DenonClientHeosCli.PROTOCOL.PLAY_STATE.VALUES.PLAY.VALUE;
    if ((await this.sendCommand(DenonClientHeosCli.PROTOCOL.PLAY_STATE, CommandMode.GET, {})) === PLAY) {
      // otherwise the old music would be taken for the new one
      await this.sendPlaying(Playing.STOP);
    }
    const playing = await this.startFallback(source, run);
    if (run === this.resumeRun) {
      this.powerUpdateCallback?.(playing);
    }
    return playing && run === this.resumeRun;
  }

  /** Called when the play state or the current media changes. */
  private playbackListener: (() => void) | undefined;

  public setPlaybackListener(listener: () => void) {
    this.playbackListener = listener;
  }

  public async getNowPlaying(): Promise<NowPlaying> {
    const playing = isPlaying[await this.getPlayingInternal()];
    const media: NowPlayingMedia = JSON.parse(await this.sendCommand(DenonClientHeosCli.PROTOCOL.INPUT, CommandMode.GET, { passPayload: true })) ?? {};
    // music services such as Spotify report "station" as well, but no address
    return DenonClientHeosCli.isStation(media) ? { playing, ...DenonClientHeosCli.stationOf(media) } : { playing, ids: [] };
  }

  private static stationOf(media: NowPlayingMedia): { ids: string[]; station?: string } {
    return { ids: [media.album_id, media.mid].filter((id): id is string => typeof id === "string" && id !== ""), station: media.station };
  }

  public async getSourceKey(): Promise<string | undefined> {
    const media = await this.readMedia();
    return media && DenonClientHeosCli.sourceKey(media);
  }

  public static sourceKey(media: NowPlayingMedia): string | undefined {
    if (typeof media.mid === "string" && media.mid.startsWith("inputs/")) {
      return media.mid;
    }
    if (DenonClientHeosCli.isEmptyMedia(media)) {
      return undefined;
    }
    if (!DenonClientHeosCli.isStation(media)) {
      return `source:${String(media.sid)}`;
    }
    // the TuneIn id first: the name can be empty for a moment, e.g. right after the start of a station
    return `station:${media.album_id && isTuneInId(media.album_id) ? media.album_id : media.station || media.mid}`;
  }

  /** Stops waiting for playback and starting a fallback: the device was switched off or something else was chosen. */
  public cancelResume() {
    this.resumeRun++;
  }

  private static isStation(media: NowPlayingMedia | undefined): media is NowPlayingMedia & { mid: string } {
    return media?.type === "station" && typeof media.mid === "string" && /^https?:\/\/\S+$/i.test(media.mid);
  }

  /**
   * "playing" as soon as the device reports "play", "notStarted" if it doesn't within `checks` intervals.
   * "noReaction" if there was neither an event nor another play state after `reactionChecks` intervals, compared to
   * `before` (taken before the command was sent: an event can arrive before the answer).
   * "cancelled" if a newer command came in between.
   */
  private async waitForPlayback(run: number, before: PlaybackSnapshot, checks: number, reactionChecks: number): Promise<PlaybackResult> {
    const PLAY = DenonClientHeosCli.PROTOCOL.PLAY_STATE.VALUES.PLAY.VALUE;
    let reacted = false;
    for (let check = 1; check <= checks; check++) {
      await new Promise((resolve) => setTimeout(resolve, this.playVerifyIntervalMs));
      if (run !== this.resumeRun) {
        return "cancelled";
      }
      const state = await this.sendCommand(DenonClientHeosCli.PROTOCOL.PLAY_STATE, CommandMode.GET, {});
      if (run !== this.resumeRun) {
        return "cancelled";
      }
      if (state === PLAY) {
        return "playing";
      }
      reacted ||= (before.state !== undefined && state !== before.state) || this.playbackEvents !== before.events;
      if (check === reactionChecks && !reacted) {
        return "noReaction";
      }
    }
    return "notStarted";
  }

  /**
   * Starts the last media again after the device confirmed "play" without doing anything (seen on a Denon Home Amp
   * right after standby): a radio station as HEOS favorite or by its address, other sources with a second "play".
   */
  private async restartMedia(media: NowPlayingMedia | undefined, run: number): Promise<PlaybackResult> {
    try {
      const before = await this.playbackSnapshot();
      if (before.state === DenonClientHeosCli.PROTOCOL.PLAY_STATE.VALUES.PLAY.VALUE) {
        return "playing";
      }
      const station = DenonClientHeosCli.isStation(media);
      if (station) {
        this.infoLog(`The device did not react to "play", starting the last station again${media.station ? ` (${media.station})` : ""}.`);
        const favorite = await this.findFavorite(media);
        if (run !== this.resumeRun) {
          return "cancelled";
        }
        if (favorite > 0) {
          await this.playFavorite(favorite);
        } else {
          await this.sendCommand(DenonClientHeosCli.PROTOCOL.PLAY_URL, CommandMode.SET, { value: media.mid });
        }
      } else {
        this.infoLog('The device did not react to "play", trying again.');
        await this.sendPlaying(Playing.PLAY);
      }
      const checks = station ? DenonClientHeosCli.STATION_CHECKS : DenonClientHeosCli.PLAY_VERIFY_CHECKS;
      return await this.waitForPlayback(run, before, checks, DenonClientHeosCli.RESTART_REACTION_CHECKS);
    } catch (error) {
      if (error instanceof ConnectionTimeoutException) {
        throw error;
      }
      this.debugLog("Could not start the last media again:", error instanceof Error ? error.message : error);
      return run === this.resumeRun ? "notStarted" : "cancelled";
    }
  }

  private async playbackSnapshot(): Promise<PlaybackSnapshot> {
    return { state: await this.sendCommand(DenonClientHeosCli.PROTOCOL.PLAY_STATE, CommandMode.GET, {}), events: this.playbackEvents };
  }

  /** Number of the HEOS favorite with this station (keeps its source and cover), 0 if there is none. */
  private async findFavorite(media: NowPlayingMedia): Promise<number> {
    try {
      const favorites = JSON.parse(await this.sendCommand(DenonClientHeosCli.PROTOCOL.FAVORITES, CommandMode.GET, { passPayload: true }));
      const name = media.station?.trim();
      return Array.isArray(favorites) ? favorites.findIndex((item) => (item?.mid && DenonClientHeosCli.stationOf(media).ids.includes(item.mid)) || (name && item?.name?.trim?.() === name)) + 1 : 0;
    } catch (error) {
      this.debugLog("Could not read the HEOS favorites:", error instanceof Error ? error.message : error);
      return 0;
    }
  }

  /**
   * Starts the favorite / Quick Select slot and checks that it plays. A device that was idle for days sometimes
   * confirms the command but doesn't start (seen on a Denon Home Amp), so it is tried a second time. If the device
   * does react, it is loading the station: that is not interrupted for longer.
   */
  private async startFallback(fallback: { label: string; start: () => Promise<boolean> }, run: number): Promise<boolean> {
    for (let attempt = 1; attempt <= 2; attempt++) {
      if (run !== this.resumeRun) {
        return false;
      }
      if (attempt === 2) {
        this.infoLog(`${fallback.label} did not start, trying again.`);
      }
      const events = this.playbackEvents;
      await fallback.start();
      const result = await this.waitForPlayback(run, { events }, DenonClientHeosCli.STATION_CHECKS, DenonClientHeosCli.PLAY_VERIFY_CHECKS);
      if (result === "playing" || result === "cancelled") {
        return result === "playing";
      }
    }
    this.infoLog(`${fallback.label} did not start. Check that it plays in the HEOS app.`);
    return false;
  }

  /** The current media of the player, undefined if it can't be read. */
  private async readMedia(): Promise<NowPlayingMedia | undefined> {
    try {
      return JSON.parse(await this.sendCommand(DenonClientHeosCli.PROTOCOL.INPUT, CommandMode.GET, { passPayload: true })) ?? {};
    } catch (error) {
      this.debugLog("Could not read the current media:", error instanceof Error ? error.message : error);
      return undefined;
    }
  }

  /** True if there is nothing to resume (e.g. an empty entry after a streaming session ended). */
  private static isEmptyMedia(media: NowPlayingMedia): boolean {
    if (typeof media.mid === "string" && media.mid.startsWith("inputs/")) {
      return false; // a physical input can always be resumed
    }
    return !media.song && !media.station && !media.artist && !media.album;
  }

  private async playQuickSelect(slot: number): Promise<boolean> {
    await this.sendCommand(DenonClientHeosCli.PROTOCOL.PLAY_QUICKSELECT, CommandMode.SET, { value: slot.toString() });
    return true;
  }

  public async getQuickSelects(): Promise<string[]> {
    const payload_str = await this.sendCommand(DenonClientHeosCli.PROTOCOL.QUICKSELECTS, CommandMode.GET, { passPayload: true });
    const payload = JSON.parse(payload_str);
    if (!Array.isArray(payload)) {
      throw new InvalidResponseException("Quick Select list is not an array!", undefined, payload_str);
    }
    return payload.map((item, index) => (typeof item?.name === "string" && item.name.trim() ? item.name.trim() : `Quick Select ${item?.id ?? index + 1}`));
  }

  private async playFavorite(preset: number): Promise<boolean> {
    await this.sendCommand(DenonClientHeosCli.PROTOCOL.PLAY_PRESET, CommandMode.SET, { value: preset.toString() });
    return true;
  }

  public async getMute(raceStatus?: RaceStatus): Promise<boolean> {
    const response = await this.sendCommand(DenonClientHeosCli.PROTOCOL.MUTE, CommandMode.GET, {});
    const mappedValue = mapResponse(DenonClientHeosCli.PROTOCOL.MUTE.VALUES, response, "mute state");
    if (raceStatus && !raceStatus.isRunning() && this.muteUpdateCallback) {
      this.muteUpdateCallback(mappedValue);
      this.debugLog(`getMute was late to the party [race id: ${raceStatus.raceId}].`);
    }
    return mappedValue;
  }

  public async setMute(mute: boolean): Promise<boolean> {
    const response = await this.sendCommand(DenonClientHeosCli.PROTOCOL.MUTE, CommandMode.SET, {
      value: findValueByMap(DenonClientHeosCli.PROTOCOL.MUTE.VALUES, mute),
    });

    const mappedValue = mapResponse(DenonClientHeosCli.PROTOCOL.MUTE.VALUES, response, "mute state");
    if (this.muteUpdateCallback) {
      this.muteUpdateCallback(mappedValue);
    }

    return mappedValue;
  }

  public async getVolume(raceStatus?: RaceStatus): Promise<number> {
    const response = await this.sendCommand(DenonClientHeosCli.PROTOCOL.VOLUME, CommandMode.GET, {});
    if (raceStatus && !raceStatus.isRunning() && this.volumeUpdateCallback) {
      this.volumeUpdateCallback(Number(response));
      this.debugLog(`getVolume was late to the party [race id: ${raceStatus.raceId}].`);
    }
    return Number(response);
  }

  public async setVolume(volume: number): Promise<number> {
    if (volume < 0 || volume > 100) {
      throw new Error("Volume must be between 0 and 100");
    }

    const response = await this.sendCommand(DenonClientHeosCli.PROTOCOL.VOLUME, CommandMode.SET, {
      value: Math.round(volume).toString(),
    });

    if (this.volumeUpdateCallback) {
      this.volumeUpdateCallback(Number(response));
    }

    return Number(response);
  }

  public async setVolumeUp(volumeIncrement: number): Promise<void> {
    if (volumeIncrement < 1 || volumeIncrement > 10) {
      throw new Error("Volume increment must be between 1 and 10");
    }

    await this.sendCommand(DenonClientHeosCli.PROTOCOL.VOLUME_UP, CommandMode.SET, {
      value: Math.round(volumeIncrement).toString(),
    });
  }

  public async setVolumeDown(volumeDecrement: number): Promise<void> {
    if (volumeDecrement < 1 || volumeDecrement > 10) {
      throw new Error("Volume decrement must be between 1 and 10");
    }

    await this.sendCommand(DenonClientHeosCli.PROTOCOL.VOLUME_DOWN, CommandMode.SET, {
      value: Math.round(volumeDecrement).toString(),
    });
  }

  public async getInput(raceStatus?: RaceStatus): Promise<string> {
    const payload_str = await this.sendCommand(DenonClientHeosCli.PROTOCOL.INPUT, CommandMode.GET, { passPayload: true });
    const inputID = DenonClientHeosCli.inputPayloadToInputID(payload_str);

    if (raceStatus && !raceStatus.isRunning() && this.inputUpdateCallback) {
      this.inputUpdateCallback(inputID);
      this.debugLog(`getInput was late to the party [race id: ${raceStatus.raceId}].`);
    }
    return inputID;
  }

  public static inputPayloadToInputID(payload_str: string): string {
    const payload = JSON.parse(payload_str);
    if (!payload || (payload.sid === undefined && payload.mid === undefined)) {
      // no source yet, e.g. right after the speaker was switched on at the mains: "payload": {}
      return "";
    }
    if (payload.mid && typeof payload.mid === "string") {
      if (payload.mid.startsWith("inputs/")) {
        return payload.mid.substring(7);
      } else if (payload.mid.startsWith("cd/")) {
        return "cd";
      }
    }
    if (!Number(payload.sid)) {
      // a station with its own stream address reports sid 0 and the address as mid; anything else is shown as unknown input
      return /^https?:/i.test(String(payload.mid)) ? "internet_radio" : "";
    }

    const sid = Number(payload.sid) as keyof typeof DenonClientHeosCli.HEOS_SOURCES;
    if (sid in DenonClientHeosCli.HEOS_SOURCES) {
      if (payload.sid === 1024 && payload.album_id === "1") {
        return "airplay";
      } else {
        return DenonClientHeosCli.HEOS_SOURCES[sid].inputID;
      }
    }

    return payload.sid.toString();
  }

  public async getFavorites(): Promise<string[]> {
    const payload_str = await this.sendCommand(DenonClientHeosCli.PROTOCOL.FAVORITES, CommandMode.GET, { passPayload: true });
    return DenonClientHeosCli.favoritesFromPayload(payload_str);
  }

  public getFavoriteStations(): Promise<FavoriteStation[]> {
    const { FAVORITES, MORE_FAVORITES } = DenonClientHeosCli.PROTOCOL;
    return readAllFavorites(async (range) => JSON.parse(await this.sendCommand(range ? MORE_FAVORITES : FAVORITES, CommandMode.GET, { value: range, passPayload: true })));
  }

  public static favoritesFromPayload(payload_str: string): string[] {
    const payload = JSON.parse(payload_str);
    if (!Array.isArray(payload)) {
      throw new InvalidResponseException("Favorite list is not an array!", undefined, payload_str);
    }
    return payload.map((item, index) => (typeof item?.name === "string" && item.name.trim() ? item.name.trim() : `Favorite ${index + 1}`));
  }

  public async getInputSources(): Promise<DefaultInput[]> {
    const payload_str = await this.sendCommand(DenonClientHeosCli.PROTOCOL.INPUT_SOURCES, CommandMode.GET, { passPayload: true });
    return DenonClientHeosCli.inputSourcesFromPayload(payload_str, this.player_name);
  }

  /**
   * Converts the browse result of a player's AUX inputs into inputs.
   * The names are prefixed with the player name by the device ("Office Speaker - AUX In"); the prefix is removed.
   */
  public static inputSourcesFromPayload(payload_str: string, playerName?: string): DefaultInput[] {
    const payload = JSON.parse(payload_str);
    if (!Array.isArray(payload)) {
      throw new InvalidResponseException("Input list is not an array!", undefined, payload_str);
    }
    const inputs: DefaultInput[] = [];
    for (const item of payload) {
      if (typeof item?.mid !== "string" || !item.mid.startsWith("inputs/")) {
        continue;
      }
      const inputID = item.mid.substring("inputs/".length);
      let name = typeof item.name === "string" && item.name.trim() ? item.name.trim() : inputID;
      if (playerName && name.startsWith(`${playerName} - `)) {
        name = name.substring(playerName.length + 3);
      }
      if (!inputs.some((input) => input.inputID === inputID)) {
        inputs.push(new DefaultInput(inputID, name));
      }
    }
    return inputs;
  }

  public async setInput(inputID: string): Promise<string> {
    this.cancelResume();
    const response = await this.sendCommand(DenonClientHeosCli.PROTOCOL.INPUT, CommandMode.SET, {
      value: inputID,
    });
    return response;
  }
}

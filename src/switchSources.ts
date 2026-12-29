import net from "node:net";
import { StringDecoder } from "node:string_decoder";

import { readAllFavorites, type FavoriteStation } from "./favorites.js";

const HEOS_CLI_PORT = 1255;

export interface QuickSelectSlot {
  slot: number;
  name: string;
}

/** What can get a switch in Apple Home. */
export interface SwitchSources {
  slots: QuickSelectSlot[];
  /** Undefined if they could not be read, e.g. because the device isn't signed in to a HEOS account. */
  favorites?: FavoriteStation[];
  signedIn?: boolean;
}

interface HeosAnswer {
  heos?: { command?: unknown; message?: unknown; result?: unknown };
  payload?: unknown;
}

/** Reads the Quick Selects and HEOS favorites of a device with a connection of its own (for the settings page); changes nothing. */
export async function readSwitchSources(ip: string, serialNumber: string, { timeoutMs = 5000, favoritesTimeoutMs = 8000, port = HEOS_CLI_PORT } = {}): Promise<SwitchSources> {
  const socket = net.createConnection({ host: ip, port });
  let timer = setTimeout(() => socket.destroy(new Error("The device didn't answer in time.")), timeoutMs);
  const decoder = new StringDecoder("utf8");
  let buffer = "";
  let waiting: { command: string; resolve: (answer: HeosAnswer) => void } | undefined;
  socket.on("data", (data) => {
    const lines = (buffer + decoder.write(data)).split("\r\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      let answer: HeosAnswer;
      try {
        answer = JSON.parse(line);
      } catch {
        continue;
      }
      if (waiting && answer?.heos?.command === waiting.command && !String(answer.heos.message).startsWith("command under process")) {
        waiting.resolve(answer);
      }
    }
  });
  const request = (command: string, query = "") =>
    new Promise<HeosAnswer>((resolve) => {
      waiting = { command, resolve };
      socket.write(`heos://${command}${query}\r\n`);
    });
  const failed = new Promise<never>((_resolve, reject) => {
    socket.on("error", reject);
    socket.on("close", () => reject(new Error("The device closed the connection.")));
  });
  const readSlots = async (): Promise<QuickSelectSlot[]> => {
    const { payload: players } = await request("player/get_players");
    const player = Array.isArray(players) ? players.find((entry) => String(entry?.serial).toUpperCase() === serialNumber.trim().toUpperCase()) : undefined;
    if (!player) {
      throw new Error("The device doesn't report this serial number.");
    }
    const { payload: slots } = await request("player/get_quickselects", `?pid=${player.pid}`);
    return (Array.isArray(slots) ? slots : [])
      .map((entry) => ({ slot: Number(entry?.id), name: typeof entry?.name === "string" ? entry.name.trim() : "" }))
      .filter(({ slot }) => Number.isInteger(slot) && slot > 0);
  };
  const readFavorites = async () => {
    // the answer also holds the user name of the account: only whether it is signed in is passed on
    const signedIn = String((await request("system/check_account")).heos?.message).startsWith("signed_in");
    if (!signedIn) {
      return { signedIn };
    }
    const favorites = await readAllFavorites(async (range) => {
      const { heos, payload } = await request("browse/browse", `?sid=1028${range ? `&range=${range}` : ""}`);
      if (heos?.result !== "success") {
        throw new Error("The device refused to list the favorites.");
      }
      return payload;
    });
    return { signedIn, favorites: favorites.filter(({ mid, name }) => mid && name) };
  };
  try {
    const slots = await Promise.race([readSlots(), failed]);
    clearTimeout(timer);
    timer = setTimeout(() => socket.destroy(new Error("The device didn't answer in time.")), favoritesTimeoutMs);
    // the Quick Selects are shown even if the favorites can't be read
    const favorites = await Promise.race([readFavorites(), failed]).catch(() => ({}));
    return { slots, ...favorites };
  } finally {
    clearTimeout(timer);
    socket.destroy();
  }
}

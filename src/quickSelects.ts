import net from "node:net";
import { StringDecoder } from "node:string_decoder";

const HEOS_CLI_PORT = 1255;

export interface QuickSelectSlot {
  slot: number;
  name: string;
}

/** Reads the Quick Select slots of a device with a connection of its own (for the settings page); changes nothing. */
export async function readQuickSelectSlots(ip: string, serialNumber: string, { timeoutMs = 5000, port = HEOS_CLI_PORT } = {}): Promise<QuickSelectSlot[]> {
  const socket = net.createConnection({ host: ip, port });
  const timer = setTimeout(() => socket.destroy(new Error("The device didn't answer in time.")), timeoutMs);
  const decoder = new StringDecoder("utf8");
  let buffer = "";
  let waiting: { command: string; resolve: (payload: unknown) => void } | undefined;
  socket.on("data", (data) => {
    const lines = (buffer + decoder.write(data)).split("\r\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      let answer: { heos?: { command?: unknown; message?: unknown }; payload?: unknown };
      try {
        answer = JSON.parse(line);
      } catch {
        continue;
      }
      if (waiting && answer?.heos?.command === waiting.command && !String(answer.heos.message).startsWith("command under process")) {
        waiting.resolve(answer.payload);
      }
    }
  });
  const request = (command: string, query = "") =>
    new Promise<unknown>((resolve) => {
      waiting = { command, resolve };
      socket.write(`heos://${command}${query}\r\n`);
    });
  const failed = new Promise<never>((_resolve, reject) => {
    socket.on("error", reject);
    socket.on("close", () => reject(new Error("The device closed the connection.")));
  });
  const read = async () => {
    const players = await request("player/get_players");
    const player = Array.isArray(players) ? players.find((entry) => String(entry?.serial).toUpperCase() === serialNumber.trim().toUpperCase()) : undefined;
    if (!player) {
      throw new Error("The device doesn't report this serial number.");
    }
    const slots = await request("player/get_quickselects", `?pid=${player.pid}`);
    return (Array.isArray(slots) ? slots : [])
      .map((entry) => ({ slot: Number(entry?.id), name: typeof entry?.name === "string" ? entry.name.trim() : "" }))
      .filter(({ slot }) => Number.isInteger(slot) && slot > 0);
  };
  try {
    return await Promise.race([read(), failed]);
  } finally {
    clearTimeout(timer);
    socket.destroy();
  }
}

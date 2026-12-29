/** A radio station in the HEOS favorites: `mid` is the TuneIn station id (e.g. "s12345") or the address of the stream. */
export interface FavoriteStation {
  mid: string;
  name: string;
}

/** What the player plays: a station reports its TuneIn id as album id and the address of the stream as mid. */
export interface NowPlaying {
  playing: boolean;
  ids: string[];
  /** Name of the radio station; undefined for other music. */
  station?: string;
}

const sameName = (a: string | undefined, b: string | undefined) => Boolean(a?.trim()) && a!.trim().toLowerCase() === b?.trim().toLowerCase();
export const isTuneInId = (id: string) => /^s\d+$/.test(id);

/** The favorites in an answer to browse/browse?sid=1028, in the order of their numbers. */
export function favoriteStationsOf(payload: unknown): FavoriteStation[] {
  return (Array.isArray(payload) ? payload : []).map((item) => ({
    mid: typeof item?.mid === "string" ? item.mid.trim() : "",
    name: typeof item?.name === "string" ? item.name.trim() : "",
  }));
}

/**
 * Number of the favorite (1, 2, …) with this station, 0 if there is none. The name only counts if exactly one favorite
 * has it (e.g. a station whose address was changed): another station must never be started.
 */
export function favoriteNumber(favorites: FavoriteStation[], station: FavoriteStation): number {
  const index = favorites.findIndex(({ mid }) => mid !== "" && mid === station.mid);
  if (index >= 0) {
    return index + 1;
  }
  const named = favorites.filter(({ name }) => sameName(name, station.name));
  return named.length === 1 ? favorites.indexOf(named[0]) + 1 : 0;
}

/** Whether the player's current media is this station. The name only decides if the ids can't tell. */
export function isStation(station: FavoriteStation, now: NowPlaying): boolean {
  if (station.mid !== "" && now.ids.includes(station.mid)) {
    return true;
  }
  if (isTuneInId(station.mid) && now.ids.some(isTuneInId)) {
    return false;
  }
  return sameName(station.name, now.station);
}

/**
 * Whether surely another station plays: another favorite, or one with another TuneIn id. False if the ids and names
 * can't tell.
 */
export function isOtherStation(station: FavoriteStation, now: NowPlaying, favorites: FavoriteStation[]): boolean {
  if (isStation(station, now)) {
    return false;
  }
  return favorites.some((other) => other.mid !== station.mid && isStation(other, now)) || (isTuneInId(station.mid) && now.ids.some(isTuneInId));
}

/** HEOS returns 50 to 100 entries per answer: from this number on, the next ones are asked for. */
export const FAVORITES_PAGE = 50;
const MAX_FAVORITES = 1000;

/** Reads all favorites, page by page. `read` gets the range of the next page (undefined for the first one). */
export async function readAllFavorites(read: (range?: string) => Promise<unknown>): Promise<FavoriteStation[]> {
  const all = favoriteStationsOf(await read());
  let count = all.length;
  while (count >= FAVORITES_PAGE && all.length < MAX_FAVORITES) {
    // a device that doesn't know ranges refuses the command or sends the same entries again
    const page = favoriteStationsOf(await read(`${all.length},${all.length + FAVORITES_PAGE - 1}`).catch(() => []));
    if (page.length === 0 || page[0].mid === all[0].mid) {
      break;
    }
    all.push(...page);
    count = page.length;
  }
  return all;
}

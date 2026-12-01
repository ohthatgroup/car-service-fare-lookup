import { applyHidden, mergeHidden, type HiddenEdits } from "../fares";

/**
 * Settings and trips the old app kept on this phone, brought into the account on the owner's first load.
 * The rules are the old app's own (loadSignedInPreferences, calcSyncAfterSignIn), so nothing it would have
 * sent is lost and nothing it wouldn't have sent is sent.
 */
type Settings = Record<string, unknown> & { aliases?: Record<string, string>; hiddenAliases?: Record<string, string[]> };
type Patch = Record<string, unknown> & { aliasEdits?: Record<string, string | null>; hiddenEdits?: HiddenEdits };
type Remote = { config: Settings; updated_at: string | null } | null;

export type SettingsApi = {
  read: () => Promise<Remote>;
  /** Replaces the config only if it is still at `previous` (null: there was no row). Returns the saved config, or null if it changed meanwhile. */
  write: (config: Settings, updatedAt: string, previous: Remote) => Promise<Settings | null>;
};

export type TripsApi = {
  savedIds: () => Promise<string[]>;
  add: (tripId: string, trip: unknown) => Promise<void>;
};

const profileKey = (owner: string) => "fl_calc_profile:" + owner;

function readObject(storage: Storage, key: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(storage.getItem(key) ?? "null") as unknown;
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function patchSettings(config: Settings, patch: Patch): Settings {
  const { aliasEdits, hiddenEdits, ...rates } = patch;
  const next: Settings = { ...config, ...rates };
  if (hiddenEdits) next.hiddenAliases = applyHidden(config.hiddenAliases, hiddenEdits);
  if (aliasEdits) {
    const aliases = new Map(Object.entries(config.aliases ?? {}));
    for (const [name, target] of Object.entries(aliasEdits)) {
      if (target == null) aliases.delete(name);
      else aliases.set(name, target);
    }
    next.aliases = Object.fromEntries(aliases);
  }
  return next;
}

async function writeRemote(api: SettingsApi, patch: Patch, initial: Settings, now: () => number): Promise<Settings> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const previous = await api.read();
    const config = patchSettings(previous?.config ?? initial, patch);
    const updatedAt = new Date(Math.max(now(), (Date.parse(previous?.updated_at ?? "") || 0) + 1)).toISOString();
    const saved = await api.write(config, updatedAt, previous);
    if (saved) return saved;
  }
  throw new Error("Settings changed on another device.");
}

/** The owner's settings: the account's copy, with any change the old app hadn't sent yet sent now. */
export async function syncDeviceSettings(owner: string, storage: Storage, api: SettingsApi, now = () => Date.now()): Promise<Settings> {
  const key = profileKey(owner);
  const saved = readObject(storage, key) as { config?: Settings; pending?: Patch } | null;
  const remember = (config: Settings) => {
    try {
      storage.setItem(key, JSON.stringify({ config }));
    } catch {
      // Storage full: the account still has it.
    }
  };
  if (saved?.pending) {
    try {
      const config = await writeRemote(api, saved.pending, saved.config ?? {}, now);
      remember(config);
      return config;
    } catch {
      return patchSettings(saved.config ?? {}, saved.pending);
    }
  }
  const remote = await api.read();
  const device = (readObject(storage, "fl_calc_config") ?? {}) as Settings;
  const deviceAliases = (device.aliases ?? readObject(storage, "fl_aliases") ?? {}) as Record<string, string>;
  const config = remote?.config ?? { ...device, aliases: deviceAliases };
  // Older versions kept aliases only on the phone.
  if (!Object.hasOwn(config, "aliases") && !saved && Object.keys(deviceAliases).length) {
    try {
      const synced = await writeRemote(api, { aliasEdits: deviceAliases }, config, now);
      remember(synced);
      return synced;
    } catch {
      return { ...config, aliases: deviceAliases };
    }
  }
  remember(config);
  return config;
}

/** Trips saved on the phone before sign-in existed, added to the account once (by trip id). */
export async function claimDeviceTrips(owner: string, storage: Storage, api: TripsApi): Promise<number> {
  let trips: unknown;
  try {
    trips = JSON.parse(storage.getItem("fl_calc_trips") ?? "null");
  } catch {
    return 0;
  }
  const claimedBy = storage.getItem("fl_legacy_claim_owner");
  if (!Array.isArray(trips) || !trips.length || (claimedBy && claimedBy !== owner)) return 0;
  storage.setItem("fl_legacy_claim_owner", owner);
  const known = new Set(await api.savedIds());
  let added = 0;
  for (const trip of trips as { id?: unknown }[]) {
    if (trip && typeof trip.id === "string" && !known.has(trip.id)) {
      await api.add(trip.id, trip);
      added++;
    }
  }
  return added;
}

export type SaveResult = { status: "synced" | "pending"; config: Settings };

let pendingSave: Promise<unknown> = Promise.resolve();

/**
 * Saves a settings change the way the old app did: kept on the phone as pending first, then merged into the
 * account's copy (checking it hasn't changed meanwhile). With no signal it stays pending and is sent on the
 * next load. Saves run one at a time.
 */
export function saveSettings(owner: string, patch: Patch, current: Settings, storage: Storage, api: SettingsApi, now = () => Date.now()): Promise<SaveResult> {
  const run = pendingSave.then(async (): Promise<SaveResult> => {
    const key = profileKey(owner);
    const saved = readObject(storage, key) as { config?: Settings; pending?: Patch } | null;
    const pending: Patch = { ...saved?.pending, ...patch };
    if (saved?.pending?.aliasEdits || patch.aliasEdits) pending.aliasEdits = { ...saved?.pending?.aliasEdits, ...patch.aliasEdits };
    const hiddenEdits = mergeHidden(saved?.pending?.hiddenEdits, patch.hiddenEdits);
    if (hiddenEdits) pending.hiddenEdits = hiddenEdits;
    const initial = saved?.config ?? current;
    const write = (value: unknown) => {
      try {
        storage.setItem(key, JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    };
    const kept = write({ config: initial, pending });
    try {
      const config = await writeRemote(api, pending, initial, now);
      write({ config });
      return { status: "synced", config };
    } catch {
      if (!kept) throw new Error("Couldn’t save settings. Try again.");
      return { status: "pending", config: patchSettings(initial, pending) };
    }
  });
  pendingSave = run.catch(() => undefined);
  return run;
}

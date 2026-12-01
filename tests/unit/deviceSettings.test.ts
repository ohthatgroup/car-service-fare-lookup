import { describe, expect, it } from "vitest";
import { claimDeviceTrips, patchSettings, syncDeviceSettings, type SettingsApi } from "../../src/features/ledger/deviceSettings";

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() { return this.data.size; }
  clear() { this.data.clear(); }
  getItem(key: string) { return this.data.get(key) ?? null; }
  key(index: number) { return [...this.data.keys()][index] ?? null; }
  removeItem(key: string) { this.data.delete(key); }
  setItem(key: string, value: string) { this.data.set(key, value); }
}

/** An account copy that keeps updated_at, like calc_configs, and refuses a write made from a stale copy. */
function account(start: { config: Record<string, unknown>; updated_at: string } | null) {
  let row = start;
  const writes: Record<string, unknown>[] = [];
  const api: SettingsApi = {
    read: async () => (row ? { ...row } : null),
    write: async (config, updatedAt, previous) => {
      if ((previous?.updated_at ?? null) !== (row?.updated_at ?? null)) return null;
      row = { config, updated_at: updatedAt };
      writes.push(config);
      return config;
    },
  };
  return { api, writes, current: () => row };
}

const OWNER = "owner";
const now = () => Date.parse("2026-11-29T12:00:00Z");

describe("patchSettings", () => {
  it("merges rates and adds or removes aliases", () => {
    expect(patchSettings({ mpg: 12, aliases: { Boro: "Borough Park", Old: "X" } }, { mpg: 13, aliasEdits: { Old: null, Wburg: "Williamsburg" } }))
      .toEqual({ mpg: 13, aliases: { Boro: "Borough Park", Wburg: "Williamsburg" } });
  });
});

describe("syncDeviceSettings", () => {
  it("sends a change the old app saved on the phone but never sent", async () => {
    const storage = new MemoryStorage();
    storage.setItem("fl_calc_profile:owner", JSON.stringify({ config: { mpg: 12 }, pending: { gasPrice: 3.29 } }));
    const remote = account({ config: { mpg: 12.6, earningsTarget: 40 }, updated_at: "2026-11-28T10:00:00Z" });
    const settings = await syncDeviceSettings(OWNER, storage, remote.api, now);
    expect(settings).toEqual({ mpg: 12.6, earningsTarget: 40, gasPrice: 3.29 });
    expect(remote.current()?.config).toEqual(settings);
    expect(JSON.parse(storage.getItem("fl_calc_profile:owner") ?? "")).toEqual({ config: settings });
  });

  it("keeps the unsent change on the phone when the account can't be reached", async () => {
    const storage = new MemoryStorage();
    storage.setItem("fl_calc_profile:owner", JSON.stringify({ config: { mpg: 12 }, pending: { gasPrice: 3.29 } }));
    const offline: SettingsApi = { read: () => Promise.reject(new Error("offline")), write: () => Promise.reject(new Error("offline")) };
    expect(await syncDeviceSettings(OWNER, storage, offline, now)).toEqual({ mpg: 12, gasPrice: 3.29 });
    expect(JSON.parse(storage.getItem("fl_calc_profile:owner") ?? "").pending).toEqual({ gasPrice: 3.29 });
  });

  it("uses the account's copy when nothing is waiting", async () => {
    const storage = new MemoryStorage();
    const remote = account({ config: { mpg: 12.6, aliases: {} }, updated_at: "2026-11-28T10:00:00Z" });
    expect(await syncDeviceSettings(OWNER, storage, remote.api, now)).toEqual({ mpg: 12.6, aliases: {} });
    expect(remote.writes).toEqual([]);
  });

  it("moves aliases that older versions kept only on the phone into the account", async () => {
    const storage = new MemoryStorage();
    storage.setItem("fl_aliases", JSON.stringify({ Boro: "Borough Park" }));
    const remote = account({ config: { mpg: 12.6 }, updated_at: "2026-11-28T10:00:00Z" });
    expect(await syncDeviceSettings(OWNER, storage, remote.api, now)).toEqual({ mpg: 12.6, aliases: { Boro: "Borough Park" } });
    expect(remote.writes).toHaveLength(1);
  });
});

describe("claimDeviceTrips", () => {
  it("adds trips the account doesn't have, once, and only for the first owner", async () => {
    const storage = new MemoryStorage();
    storage.setItem("fl_calc_trips", JSON.stringify([{ id: "t1" }, { id: "t2" }, { nope: true }]));
    const added: string[] = [];
    const api = { savedIds: async () => ["t1"], add: async (id: string) => void added.push(id) };
    expect(await claimDeviceTrips(OWNER, storage, api)).toBe(1);
    expect(added).toEqual(["t2"]);
    expect(await claimDeviceTrips("someone-else", storage, api)).toBe(0);
  });
});

describe("saveSettings", () => {
  it("sends the change and keeps the account's copy on the phone", async () => {
    const storage = new MemoryStorage();
    const remote = account({ config: { mpg: 12.6 }, updated_at: "2026-11-28T10:00:00Z" });
    const { saveSettings } = await import("../../src/features/ledger/deviceSettings");
    const result = await saveSettings(OWNER, { gasPrice: 3.29 }, { mpg: 12.6 }, storage, remote.api, now);
    expect(result).toEqual({ status: "synced", config: { mpg: 12.6, gasPrice: 3.29 } });
    expect(JSON.parse(storage.getItem("fl_calc_profile:owner") ?? "")).toEqual({ config: { mpg: 12.6, gasPrice: 3.29 } });
  });

  it("keeps the change pending with no signal, and the next load sends it", async () => {
    const storage = new MemoryStorage();
    const offline: SettingsApi = { read: () => Promise.reject(new Error("offline")), write: () => Promise.reject(new Error("offline")) };
    const { saveSettings } = await import("../../src/features/ledger/deviceSettings");
    const result = await saveSettings(OWNER, { aliasEdits: { Boro: "Borough Park" } }, { mpg: 12.6 }, storage, offline, now);
    expect(result).toEqual({ status: "pending", config: { mpg: 12.6, aliases: { Boro: "Borough Park" } } });
    const remote = account({ config: { mpg: 12.6 }, updated_at: "2026-11-28T10:00:00Z" });
    expect(await syncDeviceSettings(OWNER, storage, remote.api, now)).toEqual({ mpg: 12.6, aliases: { Boro: "Borough Park" } });
  });

  it("keeps removed names from another phone and from changes still waiting to be sent", async () => {
    const storage = new MemoryStorage();
    const offline: SettingsApi = { read: () => Promise.reject(new Error("offline")), write: () => Promise.reject(new Error("offline")) };
    const { saveSettings } = await import("../../src/features/ledger/deviceSettings");
    await saveSettings(OWNER, { aliasEdits: {}, hiddenEdits: { "Borough Park": { BP: true } } }, {}, storage, offline, now);
    await saveSettings(OWNER, { aliasEdits: {}, hiddenEdits: { "Borough Park": { "Boro Park": true } } }, {}, storage, offline, now);
    const remote = account({ config: { hiddenAliases: { "Borough Park": ["B.P."], JFK: ["Kennedy"] } }, updated_at: "2026-11-28T10:00:00Z" });
    expect(await syncDeviceSettings(OWNER, storage, remote.api, now))
      .toEqual({ aliases: {}, hiddenAliases: { "Borough Park": ["B.P.", "BP", "Boro Park"], JFK: ["Kennedy"] } });
  });
});


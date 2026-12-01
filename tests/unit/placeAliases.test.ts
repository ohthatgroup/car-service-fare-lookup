import { describe, expect, it } from "vitest";
import type { AliasPatch } from "../../src/features/fares/placeAliases";
import { patchSettings } from "../../src/features/ledger/deviceSettings";
import { addAlias, placeAliases, removeAlias, renameAlias, withPatch, type AliasSettings } from "../../src/features/fares/placeAliases";

// Built-in names, as the price list's short forms and old spellings.
const builtIn = { aliasesFor: (place: string) => (place === "Borough Park" ? ["Boro Park", "BP"] : place === "JFK" ? ["JFK Airport"] : []) };
/** A patch that must exist. */
function some(patch: AliasPatch | null): AliasPatch {
  if (!patch) throw new Error("no change");
  return patch;
}
const names = (settings: AliasSettings, place = "Borough Park") => placeAliases(builtIn, place, settings).map(alias => alias.name);

describe("place aliases", () => {
  it("lists a place's built-in names, then the owner's own", () => {
    expect(placeAliases(builtIn, "Borough Park", { aliases: { Boro: "Borough Park", Kennedy: "JFK" } }))
      .toEqual([{ name: "Boro Park", builtIn: true }, { name: "BP", builtIn: true }, { name: "Boro", builtIn: false }]);
  });

  it("adds a name, and a removed built-in name comes back rather than being added twice", () => {
    let settings: AliasSettings = {};
    settings = withPatch(settings, some(addAlias(builtIn, "Borough Park", " Boro ", settings)));
    expect(names(settings)).toEqual(["Boro Park", "BP", "Boro"]);
    settings = withPatch(settings, removeAlias(builtIn, "Borough Park", "BP", settings));
    expect(names(settings)).toEqual(["Boro Park", "Boro"]);
    const back = some(addAlias(builtIn, "Borough Park", "bp", settings));
    expect(back).toEqual({ aliasEdits: {}, hiddenEdits: { "Borough Park": { BP: false } } });
    expect(names(withPatch(settings, back))).toEqual(["Boro Park", "BP", "Boro"]);
  });

  it("won't add a place's own name or one it already has", () => {
    expect(addAlias(builtIn, "Borough Park", "borough park", {})).toBeNull();
    expect(addAlias(builtIn, "Borough Park", "Boro Park", {})).toBeNull();
    expect(addAlias(builtIn, "Borough Park", "  ", {})).toBeNull();
  });

  it("moves a name the owner gave another place", () => {
    const settings: AliasSettings = { aliases: { Kennedy: "JFK" } };
    expect(addAlias(builtIn, "Borough Park", "kennedy", settings)).toEqual({ aliasEdits: { Kennedy: null, kennedy: "Borough Park" } });
  });

  it("renames an own name or a built-in one, and leaves the saved removals alone when there are none to change", () => {
    const own: AliasSettings = { aliases: { Boro: "Borough Park" } };
    const renamed = some(renameAlias(builtIn, "Borough Park", "Boro", "Borro", own));
    expect(renamed).toEqual({ aliasEdits: { Boro: null, Borro: "Borough Park" } });
    expect("hiddenEdits" in renamed).toBe(false);
    const builtInRenamed = some(renameAlias(builtIn, "Borough Park", "BP", "B Park", {}));
    expect(names(withPatch({}, builtInRenamed))).toEqual(["Boro Park", "B Park"]);
    expect(renameAlias(builtIn, "Borough Park", "BP", "bp", {})).toBeNull();
  });

  it("keeps both removals when two are saved from the same copy", () => {
    const settings: AliasSettings = {};
    const first = removeAlias(builtIn, "Borough Park", "BP", settings);
    const second = removeAlias(builtIn, "Borough Park", "Boro Park", settings);
    const saved = patchSettings(patchSettings({}, first), second);
    expect(names(saved)).toEqual([]);
    const backAgain = some(addAlias(builtIn, "Borough Park", "BP", saved));
    expect(names(patchSettings(saved, backAgain))).toEqual(["BP"]);
  });
});

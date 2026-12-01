import { placeKey } from "./aliases";

/** The owner's alias settings: names they added (name to place) and built-in names they removed (by place). */
export type AliasSettings = { aliases?: Record<string, string>; hiddenAliases?: Record<string, string[]> };
/** Hidden-name changes go by place and name (true: removed, false: back), so saving applies them to the latest copy. */
export type HiddenEdits = Record<string, Record<string, boolean>>;
export type AliasPatch = { aliasEdits: Record<string, string | null>; hiddenEdits?: HiddenEdits };
export type PlaceAlias = { name: string; builtIn: boolean };

type BuiltIn = { aliasesFor: (place: string) => string[] };

/** The names that also find a place in search: the built-in ones (short forms, old spellings) not removed, then the owner's own. */
export function placeAliases(catalog: BuiltIn, place: string, settings: AliasSettings): PlaceAlias[] {
  const hidden = new Set((settings.hiddenAliases?.[place] ?? []).map(placeKey));
  const seen = new Set([placeKey(place)]);
  const result: PlaceAlias[] = [];
  const add = (name: string, builtIn: boolean) => {
    const key = placeKey(name);
    if (!key || seen.has(key) || (builtIn && hidden.has(key))) return;
    seen.add(key);
    result.push({ name, builtIn });
  };
  for (const name of catalog.aliasesFor(place)) add(name, true);
  for (const [name, target] of Object.entries(settings.aliases ?? {})) if (target === place) add(name, false);
  return result;
}

/** A place's removed built-in names with changes applied: a name removed again isn't listed twice. */
export function applyHidden(hidden: Record<string, string[]> | undefined, edits: HiddenEdits | undefined): Record<string, string[]> | undefined {
  if (!edits) return hidden;
  const next = new Map(Object.entries(hidden ?? {}));
  for (const [place, changes] of Object.entries(edits)) {
    let names = next.get(place) ?? [];
    for (const [name, isHidden] of Object.entries(changes)) {
      names = names.filter(existing => existing !== name);
      if (isHidden) names = [...names, name];
    }
    if (names.length) next.set(place, names);
    else next.delete(place);
  }
  return Object.fromEntries(next);
}

/** Two sets of hidden-name changes, the second winning where both touch the same name. */
export function mergeHidden(first: HiddenEdits | undefined, second: HiddenEdits | undefined): HiddenEdits | undefined {
  if (!first || !second) return second ?? first;
  const next: HiddenEdits = { ...first };
  for (const [place, changes] of Object.entries(second)) next[place] = { ...first[place], ...changes };
  return next;
}

/** Settings with a patch applied, as saving does. */
export function withPatch(settings: AliasSettings, patch: AliasPatch): AliasSettings {
  const aliases = new Map(Object.entries(settings.aliases ?? {}));
  for (const [name, target] of Object.entries(patch.aliasEdits)) {
    if (target == null) aliases.delete(name);
    else aliases.set(name, target);
  }
  return { aliases: Object.fromEntries(aliases), hiddenAliases: applyHidden(settings.hiddenAliases, patch.hiddenEdits) };
}

function merge(first: AliasPatch, second: AliasPatch): AliasPatch {
  const hiddenEdits = mergeHidden(first.hiddenEdits, second.hiddenEdits);
  // A patch without hidden-name changes leaves the saved ones alone, so the key is left out rather than sent empty.
  return { aliasEdits: { ...first.aliasEdits, ...second.aliasEdits }, ...(hiddenEdits ? { hiddenEdits } : {}) };
}

/** Adds a name to a place. A built-in name that was removed comes back; any other name becomes the owner's own. */
export function addAlias(catalog: BuiltIn, place: string, name: string, settings: AliasSettings): AliasPatch | null {
  const typed = name.trim();
  const key = placeKey(typed);
  if (!key || key === placeKey(place)) return null;
  const hidden = settings.hiddenAliases?.[place] ?? [];
  if (catalog.aliasesFor(place).some(alias => placeKey(alias) === key)) {
    const removed = hidden.filter(alias => placeKey(alias) === key);
    return removed.length ? { aliasEdits: {}, hiddenEdits: { [place]: Object.fromEntries(removed.map(alias => [alias, false])) } } : null;
  }
  // One name finds one place: the same name, however it is spelled, moves here.
  const aliasEdits: Record<string, string | null> = {};
  for (const existing of Object.keys(settings.aliases ?? {})) if (placeKey(existing) === key) aliasEdits[existing] = null;
  aliasEdits[typed] = place;
  return { aliasEdits };
}

/** Takes a name off a place. The owner's own is deleted; a built-in one stops finding the place for them. */
export function removeAlias(catalog: BuiltIn, place: string, name: string, settings: AliasSettings): AliasPatch {
  const key = placeKey(name);
  const aliasEdits: Record<string, string | null> = {};
  for (const [existing, target] of Object.entries(settings.aliases ?? {})) {
    if (target === place && placeKey(existing) === key) aliasEdits[existing] = null;
  }
  const builtIn = catalog.aliasesFor(place).some(alias => placeKey(alias) === key);
  const hidden = settings.hiddenAliases?.[place] ?? [];
  if (!builtIn || hidden.some(alias => placeKey(alias) === key)) return { aliasEdits };
  return { aliasEdits, hiddenEdits: { [place]: { [name]: true } } };
}

/** Changes one of a place's names to another. */
export function renameAlias(catalog: BuiltIn, place: string, from: string, to: string, settings: AliasSettings): AliasPatch | null {
  if (placeKey(from) === placeKey(to)) {
    // Only the spelling changes: an own name is retyped; a built-in one stays as it is.
    const own = Object.keys(settings.aliases ?? {}).find(name => placeKey(name) === placeKey(from) && settings.aliases?.[name] === place);
    return own && own !== to.trim() ? { aliasEdits: { [own]: null, [to.trim()]: place } } : null;
  }
  const removed = removeAlias(catalog, place, from, settings);
  const added = addAlias(catalog, place, to, withPatch(settings, removed));
  return added ? merge(removed, added) : null;
}

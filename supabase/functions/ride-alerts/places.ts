// Where a ride's places are, for its leave time, before any free lookup is asked. Rides from WhatsApp often name an
// airport or a town and leave the start out, and the free address lookups know neither.
// Pure logic, no network: index.ts does the lookups; the unit tests cover this file.
import { airportOf } from "./flight.ts";

/** A spot on the map, longitude first as OSRM takes it. `about`: the town's middle, not the address, so the time is rough. */
export type Spot = { at: [number, number]; about: boolean };
export type OwnPlace = { name?: unknown; address?: unknown; start?: unknown };

const clean = (text: string) => text.trim().replace(/\s+/g, " ");

/** A start left out: blank, or words that say so ("Starting point not set"). */
export function isUnset(text: string): boolean {
  const plain = clean(text).toLowerCase();
  return !plain || /\bnot (yet )?(set|given|known|provided|specified)\b|\bunknown\b|^(tbd|tba|n\/a|none|\?+|-+)$/.test(plain);
}

/** The base the driver heads out from: the own place marked Start, else the first one. */
function base(places: unknown): OwnPlace | undefined {
  const own = Array.isArray(places) ? places as OwnPlace[] : [];
  return own.find(place => place?.start === true) ?? own[0];
}
export function homeAddress(places: unknown): string | null {
  const address = base(places)?.address;
  return typeof address === "string" && address.trim() ? clean(address) : null;
}
export function homeName(places: unknown): string {
  const name = base(places)?.name;
  return typeof name === "string" && name.trim() ? clean(name) : "Home";
}

/** A place as it is looked up: an own place by its name ("Home") is its address, and a start left out is the base. */
export function knownAddress(text: string, places: unknown, isStart: boolean): string {
  if (isStart && isUnset(text)) return homeAddress(places) ?? text;
  const own = Array.isArray(places) ? places as OwnPlace[] : [];
  const named = own.find(place => typeof place?.name === "string" && place.name.trim() && clean(place.name).toLowerCase() === clean(text).toLowerCase());
  return typeof named?.address === "string" && named.address.trim() ? clean(named.address) : clean(text);
}

/** The middle of each town and neighborhood rides go to, from the ZIP code centers: "name state latitude longitude". */
const TOWNS = new Map((
  "airmont ny 41.116 -74.074|albany ny 42.653 -73.756|astoria ny 40.763 -73.915|bay ridge ny 40.625 -74.03|bayonne nj 40.666 -74.119|" +
  "bayswater ny 40.601 -73.758|bed-stuy ny 40.691 -73.927|bedford hills ny 41.234 -73.692|bedford-stuyvesant ny 40.691 -73.927|" +
  "bensonhurst ny 40.602 -73.997|bergenfield nj 40.924 -73.999|bloomingburg ny 41.564 -74.43|boro park ny 40.634 -73.996|borough park ny 40.634 -73.996|" +
  "brewster ny 41.41 -73.599|bridgeport ct 41.18 -73.202|brighton beach ny 40.584 -73.954|canarsie ny 40.641 -73.903|cedarhurst ny 40.624 -73.726|" +
  "central valley ny 41.327 -74.122|cherry hill nj 39.907 -75.001|chester ny 41.355 -74.265|clifton nj 40.858 -74.161|coney island ny 40.577 -73.988|" +
  "congers ny 41.149 -73.941|cornwall ny 41.416 -74.04|crown heights ny 40.67 -73.937|deal nj 40.251 -74.002|downtown brooklyn ny 40.694 -73.99|" +
  "east brunswick nj 40.428 -74.406|edison nj 40.52 -74.397|elizabeth nj 40.672 -74.211|ellenville ny 41.722 -74.414|elmont ny 40.698 -73.705|" +
  "englewood nj 40.894 -73.977|fair lawn nj 40.934 -74.117|fallsburg ny 41.727 -74.615|far rockaway ny 40.601 -73.758|five towns ny 40.624 -73.726|" +
  "flatbush ny 40.628 -73.947|fleischmanns ny 42.177 -74.547|flushing ny 40.754 -73.823|forest hills ny 40.723 -73.847|freehold nj 40.246 -74.277|" +
  "fresh meadows ny 40.737 -73.795|garden city ny 40.727 -73.634|goshen ny 41.395 -74.33|great neck ny 40.787 -73.727|greenpoint ny 40.727 -73.95|" +
  "greenwich ct 41.043 -73.629|hackensack nj 40.888 -74.043|harriman ny 41.3 -74.125|haverstraw ny 41.197 -73.969|hempstead ny 40.706 -73.618|" +
  "hewlett ny 40.64 -73.696|highland mills ny 41.354 -74.12|highland park nj 40.499 -74.427|hoboken nj 40.745 -74.033|hopewell junction ny 41.56 -73.794|" +
  "howell nj 40.148 -74.214|islip ny 40.735 -73.222|jackson nj 40.121 -74.302|jamaica estates ny 40.712 -73.794|jamaica ny 40.712 -73.794|" +
  "jersey city nj 40.732 -74.075|kensington ny 40.642 -73.976|kerhonkson ny 41.794 -74.303|kew gardens hills ny 40.728 -73.82|" +
  "kew gardens ny 40.707 -73.83|kiamesha lake ny 41.684 -74.672|kiryas joel ny 41.329 -74.189|lakewood nj 40.085 -74.204|lawrence ny 40.614 -73.733|" +
  "liberty ny 41.796 -74.748|linden nj 40.635 -74.256|livingston nj 40.79 -74.32|loch sheldrake ny 41.779 -74.661|long beach ny 40.588 -73.659|" +
  "long branch nj 40.299 -73.991|long island city ny 40.745 -73.934|lower east side ny 40.715 -73.988|mahwah nj 41.104 -74.164|" +
  "manhattan beach ny 40.584 -73.954|marine park ny 40.62 -73.924|maspeth ny 40.724 -73.9|merrick ny 40.669 -73.554|middletown ny 41.451 -74.42|" +
  "midwood ny 40.623 -73.965|mill basin ny 40.62 -73.924|monroe ny 41.329 -74.189|monsey ny 41.116 -74.074|montgomery ny 41.533 -74.253|" +
  "monticello ny 41.652 -74.701|morristown nj 40.797 -74.487|mount kisco ny 41.205 -73.73|mount vernon ny 40.909 -73.83|nanuet ny 41.098 -74.011|" +
  "napanoch ny 41.759 -74.38|new brunswick nj 40.486 -74.448|new city ny 41.147 -73.996|new haven ct 41.308 -72.928|new hyde park ny 40.73 -73.683|" +
  "new rochelle ny 40.917 -73.782|new square ny 41.116 -74.047|new windsor ny 41.472 -74.057|newark nj 40.736 -74.188|newburgh ny 41.503 -74.01|" +
  "norwalk ct 41.111 -73.416|nyack ny 41.091 -73.925|oceanside ny 40.636 -73.638|orangeburg ny 41.044 -73.961|ossining ny 41.167 -73.854|" +
  "paramus nj 40.948 -74.067|parksville ny 41.852 -74.736|passaic nj 40.86 -74.128|paterson nj 40.92 -74.172|pearl river ny 41.063 -74.016|" +
  "peekskill ny 41.289 -73.918|plainview ny 40.778 -73.482|plattsburgh ny 44.693 -73.447|pomona ny 41.19 -74.044|princeton nj 40.349 -74.659|" +
  "ramsey nj 41.058 -74.144|rego park ny 40.728 -73.86|ridgewood nj 40.982 -74.113|riverdale ny 40.901 -73.905|rockville centre ny 40.664 -73.638|" +
  "round top ny 42.268 -74.052|scarsdale ny 40.993 -73.799|sea gate ny 40.577 -73.988|sheepshead bay ny 40.584 -73.954|south fallsburg ny 41.704 -74.644|" +
  "spring valley ny 41.116 -74.047|stamford ct 41.053 -73.539|stony point ny 41.229 -73.996|suffern ny 41.118 -74.124|swan lake ny 41.728 -74.834|" +
  "tarrytown ny 41.09 -73.844|teaneck nj 40.892 -74.012|teterboro nj 40.864 -74.056|toms river nj 39.977 -74.223|tuxedo park ny 41.193 -74.216|" +
  "union city nj 40.767 -74.032|union nj 40.695 -74.268|valley cottage ny 41.118 -73.943|valley stream ny 40.664 -73.709|warwick ny 41.266 -74.36|" +
  "washington heights ny 40.85 -73.936|washingtonville ny 41.424 -74.16|wesley hills ny 41.116 -74.074|west haverstraw ny 41.209 -73.982|" +
  "west hempstead ny 40.693 -73.654|west nyack ny 41.097 -73.977|west orange nj 40.786 -74.257|white lake ny 41.648 -74.865|" +
  "white plains ny 41.034 -73.765|williamsburg ny 40.709 -73.956|woodbourne ny 41.771 -74.593|woodmere ny 40.633 -73.714|woodridge ny 41.717 -74.582|" +
  "yonkers ny 40.946 -73.867"
).split("|").map(row => {
  const words = row.split(" ");
  const [lat, lon] = words.slice(-2).map(Number);
  return [words.slice(0, -2).join(" "), [lon, lat] as [number, number]] as const;
}));

const STATES: Record<string, string> = { ny: "ny", "new york": "ny", nj: "nj", "new jersey": "nj", ct: "ct", connecticut: "ct" };

/** The town a place names, by its words between commas: "5 Elyise Road, Monsey, NY" is in Monsey. Never a whole borough. */
export function townOf(text: string): [number, number] | null {
  const parts = clean(text).toLowerCase().split(",").map(part => part.replace(/\b\d{5}(-\d{4})?\b/, "").trim()).filter(Boolean);
  // The state stands alone at the end ("Monsey, NY") or after the town ("Monsey NY"); without one, any state will do.
  let state: string | null = null;
  const names: string[] = [];
  for (const part of parts) {
    if (STATES[part] && parts.length > 1) { state = STATES[part]; continue; }
    const tail = /^(.+) (ny|nj|ct)$/.exec(part);
    if (tail?.[1] && tail[2]) { state = tail[2]; names.push(tail[1]); } else names.push(part);
  }
  for (const name of names) {
    for (const code of state ? [state] : ["ny", "nj", "ct"]) {
      const found = TOWNS.get(name + " " + code);
      if (found) return found;
    }
  }
  return null;
}

/** A street address or corner, which the free lookups can find: "1520 49th St", "13th Ave & 50th St". */
export const isStreet = (text: string) => /^\d+[\w-]*\s+\S/.test(clean(text)) || /\s(&|and|@)\s/i.test(text);

/** Where a place is, without asking anyone: an airport, or a town named on its own. Null for a street address. */
export function knownSpot(text: string): Spot | null {
  if (isStreet(text)) return null;
  const airport = airportOf(text);
  const town = townOf(text);
  // "Islip, NY" is the town; "Islip Airport" and "Newark Liberty" are the airports.
  if (airport && !(town && !/airport|terminal|international|liberty|\b(JFK|LGA|EWR|ISP|TEB|HPN|SWF|PHL)\b/i.test(text))) return { at: [airport.lon, airport.lat], about: false };
  return town ? { at: town, about: true } : null;
}

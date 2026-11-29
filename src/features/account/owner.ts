/**
 * The private side (your rate, logging, Today) is for one driver: the account the ledger and the Aximote
 * proxy already belong to. Anyone else who signs in keeps the public price list. The database's
 * row-level security is what protects the data; this only decides what the app shows.
 */
export const OWNER_ID = "5ef9a6f2-14c6-4325-a934-e98e20110fa7";

export function isOwner(userId: string | null | undefined): boolean {
  return userId === OWNER_ID;
}

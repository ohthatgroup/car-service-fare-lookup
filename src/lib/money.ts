/** "$1,020", "$85.50", "-$12.50". Whole dollars drop the cents, as on the printed sheets. */
export function money(value: unknown): string {
  // To the cent first, so a sum like 45 + 0.05 + 0.05 + 0.9 reads "$46", not "$46.00".
  const v = Math.round((Number(value) || 0) * 100) / 100 || 0;
  const abs = Math.abs(v);
  const text = Number.isInteger(v) ? String(abs) : abs.toFixed(2);
  const [whole = "0", cents] = text.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (v < 0 ? "-$" : "$") + (cents === undefined ? grouped : grouped + "." + cents);
}

/** Gas per mile reads to the tenth of a cent, as on the old Rates screen: "$0.286". */
export function perMile(value: unknown): string {
  return "$" + (Number(value) || 0).toFixed(3);
}

/** A sheet price is "plain" when it is one dollar amount like "$85.00". Ranges like "$20-$24" are not. */
export function plainPrice(price: unknown): number | null {
  const match = /^\$?\s*([\d,]+(?:\.\d{1,2})?)\s*$/.exec(String(price ?? ""));
  return match?.[1] ? parseFloat(match[1].replace(/,/g, "")) : null;
}

/** "$85.00" becomes "$85"; a range or other unparseable sheet price passes through unchanged. */
export function printedMoney(price: string): string;
export function printedMoney(price: string | null | undefined): string | null | undefined;
export function printedMoney(price: string | null | undefined) {
  const n = plainPrice(price);
  return n != null ? money(n) : price;
}

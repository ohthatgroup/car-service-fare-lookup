/**
 * Plain query strings, exactly as the old app wrote them (?f=Boro+Park&mv=1).
 * TanStack Router's default reads and writes JSON values, which turns mv=1 into
 * the number 1 and writes mv=%221%22, so old links would lose their options.
 */
export function parseSearch(searchStr: string): Record<string, string> {
  return Object.fromEntries(new URLSearchParams(searchStr));
}

export function stringifySearch(search: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const text = params.toString();
  return text ? "?" + text : "";
}

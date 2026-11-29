/** "5 hr 40 min", "45 min", "0 min". */
export function hoursLabel(hours: number): string {
  const minutes = Math.round(hours * 60);
  if (minutes <= 0) return "0 min";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? h + " hr" + (m ? " " + m + " min" : "") : m + " min";
}

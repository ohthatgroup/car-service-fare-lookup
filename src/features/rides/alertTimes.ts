/** When the head-out alert comes, in minutes before leaving, as the drop-downs offer it. */
export const LEAD_CHOICES = [0, 5, 10, 15, 30, 60] as const;
export const leadLabel = (minutes: number) => (minutes < 0 ? "Off" : minutes === 0 ? "When it’s time to leave" : minutes + " min before leaving");

/** How early to reach the first stop. */
export const ARRIVE_CHOICES = [0, 5, 10, 15, 20, 30, 45, 60] as const;
export const arriveLabel = (minutes: number) => (minutes === 0 ? "On time" : minutes + " min early");

/** A drop-down's choices in order, with the one in use among them even when it isn't one of the usual ones. */
export function minuteOptions(choices: readonly number[], used: readonly number[], label: (minutes: number) => string): { value: string; label: string }[] {
  return [...new Set([...choices, ...used])].sort((a, b) => a - b).map(minutes => ({ value: String(minutes), label: label(minutes) }));
}

import { LocalizedError } from "../i18n/localized-error.ts";

const RELATIVE = /^(\d+)([dwmy])$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Parses `90d`, `6w`, `6m`, `1y` or `YYYY-MM-DD` into the start of the window. */
export function parseSince(value: string, now: Date, flag: string = "--since"): Date {
  const relative = RELATIVE.exec(value);
  if (relative) {
    const amount = Number(relative[1]);
    const start = new Date(now);
    if (relative[2] === "d") start.setUTCDate(start.getUTCDate() - amount);
    if (relative[2] === "w") start.setUTCDate(start.getUTCDate() - amount * 7);
    if (relative[2] === "m") start.setUTCMonth(start.getUTCMonth() - amount);
    if (relative[2] === "y") start.setUTCFullYear(start.getUTCFullYear() - amount);
    return start;
  }
  if (ISO_DATE.test(value)) {
    const date = new Date(`${value}T00:00:00Z`);
    if (!Number.isNaN(date.getTime())) return date;
  }
  throw new LocalizedError((messages) => messages.flags.invalidWindow(flag, value));
}

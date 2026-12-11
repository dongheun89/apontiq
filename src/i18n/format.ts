import type { Language } from "./language.ts";

const LOCALE: Record<Language, string> = { en: "en-US", "pt-BR": "pt-BR" };

/** At most `fractionDigits` decimals, with the language's decimal separator. */
export function formatNumber(value: number, language: Language, fractionDigits: number): string {
  return value.toLocaleString(LOCALE[language], { maximumFractionDigits: fractionDigits });
}

/** Hour and minute in the machine's time zone: 15:42 in pt-BR, 03:42 PM in English. */
export function formatTime(date: Date, language: Language): string {
  return date.toLocaleTimeString(LOCALE[language], { hour: "2-digit", minute: "2-digit" });
}

/** The UTC calendar day of an ISO date: 07/12/2026 in pt-BR, Dec 7, 2026 in English. */
export function formatDay(iso: string, language: Language): string {
  const date = new Date(iso);
  if (language === "pt-BR") return date.toLocaleDateString("pt-BR", { timeZone: "UTC" });
  return date.toLocaleDateString("en-US", { timeZone: "UTC", year: "numeric", month: "short", day: "numeric" });
}

/** PR numbers as a list in the language: "#8 and #9" in English, "#8 e #9" in pt-BR. */
export function formatPullRequests(numbers: readonly number[], language: Language): string {
  return new Intl.ListFormat(LOCALE[language], { type: "conjunction" }).format(numbers.map((number) => `#${number}`));
}

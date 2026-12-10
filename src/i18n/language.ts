import { en, type Messages } from "./en.ts";
import { ptBR } from "./pt-br.ts";

export type Language = "en" | "pt-BR";

/** LC_ALL over LC_MESSAGES over LANG is the POSIX precedence; APONTIQ_LANG comes before all of them (ADR-0011). */
const LANGUAGE_VARIABLES = ["APONTIQ_LANG", "LC_ALL", "LC_MESSAGES", "LANG"] as const;

/** The first of these variables that is not empty decides: a `pt*` value gives pt-BR, anything else or nothing gives English. */
export function resolveLanguage(env: NodeJS.ProcessEnv): Language {
  const value = LANGUAGE_VARIABLES.map((name) => env[name]?.trim()).find((candidate) => candidate);
  return value?.toLowerCase().startsWith("pt") ? "pt-BR" : "en";
}

const TABLES: Record<Language, Messages> = { en, "pt-BR": ptBR };

export function messagesFor(language: Language): Messages {
  return TABLES[language];
}

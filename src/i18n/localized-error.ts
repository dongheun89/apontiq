import type { Messages } from "./en.ts";
import { messagesFor, type Language } from "./language.ts";

/** A text for the user, taken from the message table of a language. */
export type LocalizedText = (messages: Messages) => string;

/**
 * An error thrown where the language of the run is not at hand: the config, the
 * GitHub and git access, the flag values, `src/domain/` and the classifiers. It
 * carries how to say it in any language, and whoever shows it picks one with
 * `errorText` (ADR-0011). A string is the same in every language, like GitHub's
 * own error text. `message` is the pt-BR text, for code that reads the error
 * without a language.
 */
export class LocalizedError extends Error {
  readonly text: LocalizedText;

  constructor(text: LocalizedText | string) {
    const localized: LocalizedText = typeof text === "string" ? () => text : text;
    super(localized(messagesFor("pt-BR")));
    this.text = localized;
  }
}

/** What `error` says in `language`: a LocalizedError in that language, anything else as it came. */
export function errorText(error: unknown, language: Language): string {
  if (error instanceof LocalizedError) return error.text(messagesFor(language));
  return error instanceof Error ? error.message : String(error);
}

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { CLASSIFIER_AUTHS, CLASSIFIER_PROVIDERS, isClassifierAuth, isClassifierProvider, type ClassifierAuth, type ClassifierProvider } from "./classify/factory.ts";
import { isRunAgent, RUN_AGENTS, type RunAgent } from "./agent/run.ts";
import { parseSince } from "./domain/since.ts";
import { OTHER_THEME, THEME_SLUGS } from "./domain/taxonomy.ts";
import { LocalizedError, type LocalizedText } from "./i18n/localized-error.ts";

export type CheckMode = "aviso" | "bloqueio";

export interface ApontiqConfig {
  /**
   * model unset means the provider default (sonnet for claude, codex's own default);
   * auth unset means the subscription.
   */
  classifier: { provider: ClassifierProvider; model?: string; auth?: ClassifierAuth };
  /** Seed themes treated as grave on top of the taxonomy's own grave list. */
  graveThemes: string[];
  check: { mode: CheckMode };
  /** History window and cut for the themes `apontiq preflight` predicts. */
  preflight: { window: string; minLift: number; minSupport: number };
  /** Agent of a bare `--run` in `preflight` and `resolve`. */
  run: { agent: RunAgent };
}

export const CONFIG_FILE = ".apontiq.json";

export const DEFAULT_CONFIG: ApontiqConfig = {
  classifier: { provider: "claude" },
  graveThemes: [],
  check: { mode: "aviso" },
  preflight: { window: "90d", minLift: 2, minSupport: 3 },
  run: { agent: "claude" },
};

export class ConfigError extends LocalizedError {
  override name = "ConfigError";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isWindow(value: string): boolean {
  try {
    parseSince(value, new Date());
    return true;
  } catch {
    return false;
  }
}

/** Validates a parsed `.apontiq.json`; missing keys fall back to the defaults. */
export function parseConfig(raw: unknown): ApontiqConfig {
  if (!isRecord(raw)) throw new ConfigError((messages) => messages.config.notAnObject(CONFIG_FILE));
  const errors: LocalizedText[] = [];
  const known = new Set(["classifier", "graveThemes", "check", "preflight", "run"]);
  for (const key of Object.keys(raw)) {
    if (!known.has(key)) errors.push((messages) => messages.config.unknownKey(key));
  }

  const config: ApontiqConfig = structuredClone(DEFAULT_CONFIG);

  if (raw.classifier !== undefined) {
    if (!isRecord(raw.classifier)) errors.push((messages) => messages.config.mustBeObject("classifier"));
    else {
      if (raw.classifier.provider !== undefined) {
        if (!isClassifierProvider(raw.classifier.provider)) errors.push((messages) => messages.config.mustBeOneOf("classifier.provider", CLASSIFIER_PROVIDERS));
        else config.classifier.provider = raw.classifier.provider;
      }
      if (raw.classifier.model !== undefined) {
        if (typeof raw.classifier.model !== "string" || !raw.classifier.model.trim()) errors.push((messages) => messages.config.mustBeString("classifier.model"));
        else config.classifier.model = raw.classifier.model.trim();
      }
      if (raw.classifier.auth !== undefined) {
        if (!isClassifierAuth(raw.classifier.auth)) errors.push((messages) => messages.config.mustBeOneOf("classifier.auth", CLASSIFIER_AUTHS));
        else config.classifier.auth = raw.classifier.auth;
      }
    }
  }

  if (raw.graveThemes !== undefined) {
    const valid = new Set(THEME_SLUGS);
    if (!Array.isArray(raw.graveThemes)) errors.push((messages) => messages.config.mustBeThemeList("graveThemes"));
    else {
      for (const theme of raw.graveThemes) {
        if (typeof theme !== "string" || theme === OTHER_THEME || !valid.has(theme)) errors.push((messages) => messages.config.unknownTheme("graveThemes", JSON.stringify(theme)));
        else config.graveThemes.push(theme);
      }
    }
  }

  if (raw.check !== undefined) {
    if (!isRecord(raw.check)) errors.push((messages) => messages.config.mustBeObject("check"));
    else if (raw.check.mode !== undefined) {
      if (raw.check.mode !== "aviso" && raw.check.mode !== "bloqueio") errors.push((messages) => messages.config.mustBeOneOf("check.mode", ["aviso", "bloqueio"]));
      else config.check.mode = raw.check.mode;
    }
  }

  if (raw.preflight !== undefined) {
    const preflight = raw.preflight;
    if (!isRecord(preflight)) errors.push((messages) => messages.config.mustBeObject("preflight"));
    else {
      if (preflight.window !== undefined) {
        if (typeof preflight.window === "string" && isWindow(preflight.window)) config.preflight.window = preflight.window;
        else errors.push((messages) => messages.config.invalidWindow("preflight.window"));
      }
      if (preflight.minLift !== undefined) {
        if (typeof preflight.minLift === "number" && Number.isFinite(preflight.minLift) && preflight.minLift > 0) config.preflight.minLift = preflight.minLift;
        else errors.push((messages) => messages.config.mustBePositiveNumber("preflight.minLift"));
      }
      if (preflight.minSupport !== undefined) {
        if (Number.isInteger(preflight.minSupport) && (preflight.minSupport as number) >= 1) config.preflight.minSupport = preflight.minSupport as number;
        else errors.push((messages) => messages.config.mustBePositiveInteger("preflight.minSupport"));
      }
    }
  }

  if (raw.run !== undefined) {
    if (!isRecord(raw.run)) errors.push((messages) => messages.config.mustBeObject("run"));
    else if (raw.run.agent !== undefined) {
      if (!isRunAgent(raw.run.agent)) errors.push((messages) => messages.config.mustBeOneOf("run.agent", RUN_AGENTS));
      else config.run.agent = raw.run.agent;
    }
  }

  if (errors.length > 0) throw new ConfigError((messages) => messages.config.invalid(CONFIG_FILE, errors.map((problem) => problem(messages))));
  return config;
}

/** Reads `.apontiq.json` from `root`; absent file means defaults. */
export async function loadConfig(root: string | null, read: (file: string) => Promise<string> = (file) => readFile(file, "utf8")): Promise<ApontiqConfig> {
  if (!root) return structuredClone(DEFAULT_CONFIG);
  let text: string;
  try {
    text = await read(join(root, CONFIG_FILE));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return structuredClone(DEFAULT_CONFIG);
    throw error;
  }
  return parseConfigText(text);
}

/** Parses and validates the text of a `.apontiq.json`. */
export function parseConfigText(text: string): ApontiqConfig {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ConfigError((messages) => messages.config.notJson(CONFIG_FILE));
  }
  return parseConfig(raw);
}

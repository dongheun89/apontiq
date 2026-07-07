import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_LOCALE, formatDateTime, normalizeLocale, t } from "../src/i18n.js";

test("normalizeLocale supports pt-BR and English aliases with safe fallback", () => {
  assert.equal(DEFAULT_LOCALE, "pt-BR");
  assert.equal(normalizeLocale("pt"), "pt-BR");
  assert.equal(normalizeLocale("pt_BR"), "pt-BR");
  assert.equal(normalizeLocale("en-US"), "en");
  assert.equal(normalizeLocale("fr"), "pt-BR");
  assert.equal(normalizeLocale(""), "pt-BR");
});

test("t interpolates localized messages and falls back to pt-BR", () => {
  assert.equal(t("en", "pr.fullReview"), "Full review");
  assert.equal(t("pt-BR", "pr.fullReview"), "Review completo");
  assert.equal(t("en", "email.invitation.subject", { product: "Apontiq" }), "You received an invitation to Apontiq");
  assert.equal(t("fr", "email.invitation.subject", { product: "Apontiq" }), "Você recebeu um convite no Apontiq");
});

test("formatDateTime uses normalized locale and tolerates empty values", () => {
  assert.equal(formatDateTime(null, "en"), "");
  assert.match(formatDateTime(1783300000000, "en"), /2026|Jul/);
  assert.match(formatDateTime(1783300000000, "pt-BR"), /2026|jul/);
});

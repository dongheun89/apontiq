import test from "node:test";
import assert from "node:assert/strict";
import { getAiSettings, updateAiSettingsFromForm } from "../src/application/settings-use-cases.js";

test("getAiSettings reads settings through port", async () => {
  const settings = { temperature: 0.35, maxTokens: 4096 };
  const result = await getAiSettings({
    ports: {
      settings: {
        get: () => settings,
      },
    },
  });

  assert.deepEqual(result, settings);
});

test("updateAiSettingsFromForm maps form fields to settings port", async () => {
  const calls = [];
  const result = await updateAiSettingsFromForm({
    form: { temperature: "0.4", max_tokens: "2048" },
    ports: {
      settings: {
        set: (value) => {
          calls.push(value);
          return { temperature: 0.4, maxTokens: 2048 };
        },
      },
    },
  });

  assert.deepEqual(calls, [{ temperature: "0.4", maxTokens: "2048" }]);
  assert.deepEqual(result, { temperature: 0.4, maxTokens: 2048 });
});

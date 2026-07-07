export async function getAiSettings({ ports }) {
  return ports.settings.get();
}

export async function updateAiSettingsFromForm({ form, ports }) {
  return ports.settings.set({
    temperature: form.temperature,
    maxTokens: form.max_tokens,
  });
}

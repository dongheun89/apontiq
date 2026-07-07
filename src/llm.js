// Formatação por IA: recebe um review "cru" (md/texto) e devolve o MESMO conteúdo
// reorganizado no contrato estruturado do Apontiq. A IA NÃO inventa achados —
// só mapeia o que já existe para os campos certos.
//
// Usa um endpoint compatível com a API OpenAI (chat/completions). A chave vive só
// no servidor (config/.env) — nunca vai para o browser.
import { config } from "./config.js";

export class LlmError extends Error {
  constructor(message) {
    super(message);
    this.name = "LlmError";
  }
}

const FENCE = "```";

const SYSTEM_PROMPT = [
  "Você reformata revisões de código para o formato estruturado do Apontiq (Markdown com frontmatter).",
  "REGRA DE OURO: não invente nem remova conteúdo. Apenas reorganize o que já está no texto do usuário para os campos certos. Se um dado não existir, omita o campo — não preencha com suposição.",
  "Responda SOMENTE com o markdown do review — nada antes, nada depois, sem cercar tudo em crases.",
  "",
  "Formato:",
  "- Frontmatter YAML entre --- no topo:",
  '  - title (obrigatório). Use ASPAS se tiver # (ex.: title: "PR #482 — ...").',
  "  - Opcionais: repo, pr, author, verdict (approve | comment | request_changes).",
  "- Parágrafo de resumo em markdown após o frontmatter (só se o texto tiver um resumo/visão geral).",
  '- Cada achado é uma seção "## severidade · categoria · título".',
  "  - severidade (obrigatória): critical | high | medium | low | info. Escolha a mais próxima do que o texto indica; se não indicar, use info.",
  "  - categoria: correctness, security, performance, style... (omita se não der para inferir).",
  '- Se o texto citar arquivo/linha, coloque na 1ª linha da seção: "file: caminho/arquivo.ext:12-18".',
  "- Depois, a explicação do achado em markdown (obrigatória).",
  `- Se houver sugestão de código, use um bloco ${FENCE}suggestion <linguagem> com linhas "- " (remover) e "+ " (adicionar), ou só o código novo.`,
  "- No máximo UMA sugestão por achado. Se precisar de mais, desmembre em achados separados.",
].join("\n");

// Remove reasoning (<think>...</think>) e cercas externas que o modelo às vezes adiciona.
function cleanOutput(text) {
  let t = String(text || "").trim();
  if (t.includes("</think>")) t = t.slice(t.lastIndexOf("</think>") + "</think>".length).trim();
  const fenced = /^```[\w-]*\n([\s\S]*?)\n```$/.exec(t);
  if (fenced) t = fenced[1].trim();
  return t;
}

export async function formatReviewWithAI(rawSource, opts = {}) {
  if (!config.llmApiKey) throw new LlmError("IA não configurada: defina LLM_API_KEY no .env.");
  const src = String(rawSource || "").trim();
  if (!src) throw new LlmError("Nada para formatar — cole o review primeiro.");

  const temperature = typeof opts.temperature === "number" ? opts.temperature : config.llmTemperature;
  const maxTokens = typeof opts.maxTokens === "number" ? opts.maxTokens : config.llmMaxTokens;
  const payload = {
    model: config.llmModel,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: src },
    ],
    max_tokens: maxTokens,
    temperature,
    top_p: 0.95,
    stream: false,
  };

  let res;
  try {
    res = await fetch(`${config.llmBaseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.llmApiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(180000), // modelos de raciocínio podem passar de 1 min
    });
  } catch (e) {
    throw new LlmError(`Falha ao chamar a IA: ${e.message}`);
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new LlmError(`IA retornou HTTP ${res.status}. ${detail.slice(0, 300)}`);
  }

  let json;
  try {
    json = await res.json();
  } catch {
    throw new LlmError("Resposta da IA não é JSON válido.");
  }
  const content = json?.choices?.[0]?.message?.content;
  if (!content) throw new LlmError("A IA não retornou conteúdo.");
  return cleanOutput(content);
}

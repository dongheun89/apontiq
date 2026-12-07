export interface Theme {
  slug: string;
  group: string;
  description: string;
  /** Grave themes drive the closure check: one left without a decision is worth a warning. */
  grave: boolean;
}

/** Bump when a slug or a description changes meaning: cached classifications are redone. */
export const TAXONOMY_VERSION = 1;

export const OTHER_THEME = "outro";

export const THEMES: readonly Theme[] = [
  { group: "Testes", slug: "spec-nao-trava", grave: false, description: "nenhum teste falha se o comportamento mudar: asserção fraca ou só negativa, teste passaria com o código errado" },
  { group: "Testes", slug: "spec-caso-faltando", grave: false, description: "falta teste para um ramo, caso de borda ou caminho de erro" },
  { group: "Testes", slug: "spec-espelho-faltando", grave: false, description: "classe ou módulo novo sem o arquivo de teste correspondente" },
  { group: "Testes", slug: "spec-setup-errado", grave: false, description: "fixture, factory ou stub errado; teste frágil ou flaky; dado real de cliente no teste" },
  { group: "Comentários e documentação", slug: "comentario-afirma-sem-trava", grave: false, description: "comentário de código afirma um fato sobre outro arquivo ou comportamento sem teste que o garanta" },
  { group: "Comentários e documentação", slug: "comentario-desatualizado", grave: false, description: "comentário ou doc contradiz o código, repete o código ou cita PR, ticket ou medição que envelhece" },
  { group: "Comentários e documentação", slug: "descricao-pr-incorreta", grave: false, description: "a descrição do PR afirma algo falso ou incompleto" },
  { group: "Banco e performance", slug: "n-mais-1", grave: false, description: "N+1, uma query por item, consulta dentro de loop ou resolver" },
  { group: "Banco e performance", slug: "sem-teto", grave: false, description: "entrada, lote, loop ou paginação sem limite" },
  { group: "Banco e performance", slug: "migration-schema", grave: false, description: "migration perigosa (lock em tabela grande, alteração não instantânea), schema editado à mão, índice faltando" },
  { group: "Banco e performance", slug: "query-incorreta", grave: false, description: "query com resultado errado: join, filtro, ordenação ou coluna faltando" },
  { group: "Concorrência e consistência", slug: "corrida-lock", grave: true, description: "condição de corrida, lock faltando ou errado, deadlock, dependência da ordem de chegada" },
  { group: "Concorrência e consistência", slug: "transacao-efeito-colateral", grave: true, description: "efeito colateral antes do commit, falha parcial, callbacks pulados, falta de idempotência" },
  { group: "Segurança", slug: "autorizacao-tenant", grave: true, description: "autorização faltando, vazamento entre contas ou tenants, escopo de acesso errado, oráculo de existência" },
  { group: "Segurança", slug: "segredo-ou-dado-sensivel", grave: true, description: "segredo ou dado pessoal em código, log, resposta ou teste" },
  { group: "API e entrada", slug: "quebra-de-contrato", grave: true, description: "mudança que quebra API, schema ou payload para clientes existentes" },
  { group: "API e entrada", slug: "validacao-entrada", grave: true, description: "entrada inválida, nula ou invertida vira erro 500 ou falha silenciosa" },
  { group: "API e entrada", slug: "nil-caso-borda", grave: true, description: "erro em nil/null, coleção vazia ou valor inesperado em runtime" },
  { group: "Erros e integrações", slug: "erro-engolido", grave: false, description: "erro engolido, tipo de erro errado, mistura de padrão de retorno e exceção" },
  { group: "Erros e integrações", slug: "timeout-retry-externo", grave: false, description: "chamada externa sem timeout, retry que prende worker ou processo" },
  { group: "Deploy e operação", slug: "rollout-flag-deploy", grave: false, description: "feature flag (default, leitura), ordem de deploy, compatibilidade entre versões, backfill" },
  { group: "Deploy e operação", slug: "log-metrica", grave: false, description: "log, métrica ou observabilidade faltando ou errada" },
  { group: "Arquitetura e código", slug: "convencao-arquitetura", grave: false, description: "camada ou pasta errada, padrão do time não seguido" },
  { group: "Arquitetura e código", slug: "duplicacao-reuso", grave: false, description: "duplica algo que já existe; deveria reusar classe, enum ou helper existente" },
  { group: "Arquitetura e código", slug: "nomeacao-estilo", grave: false, description: "nome, estilo, legibilidade, código morto" },
  { group: "Arquitetura e código", slug: "logica-incorreta", grave: false, description: "regra de negócio implementada errada (cálculo, condição, estado) que não cabe nos temas acima" },
];

export const THEME_SLUGS: readonly string[] = THEMES.map((theme) => theme.slug);

const GRAVE = new Set(THEMES.filter((theme) => theme.grave).map((theme) => theme.slug));

export function isGrave(slug: string): boolean {
  return GRAVE.has(slug);
}

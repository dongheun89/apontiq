/**
 * What to check for each theme, in English, for the preflight brief. The pt-BR
 * text is the taxonomy's own description, which also goes into the classifier
 * prompt and must not change with the language (ADR-0011).
 */
export const THEME_DESCRIPTIONS_EN: Readonly<Record<string, string>> = {
  "spec-nao-trava": "no test fails if the behavior changes: a weak or only negative assertion, a test that would pass with the wrong code",
  "spec-caso-faltando": "a branch, edge case or error path has no test",
  "spec-espelho-faltando": "a new class or module without its matching test file",
  "spec-setup-errado": "wrong fixture, factory or stub; a brittle or flaky test; real customer data in the test",
  "comentario-afirma-sem-trava": "a code comment states a fact about another file or behavior with no test that guarantees it",
  "comentario-desatualizado": "a comment or doc contradicts the code, repeats the code or cites a PR, ticket or measurement that will go stale",
  "descricao-pr-incorreta": "the PR description states something false or incomplete",
  "n-mais-1": "N+1, one query per item, a query inside a loop or resolver",
  "sem-teto": "input, batch, loop or pagination without a limit",
  "migration-schema": "dangerous migration (lock on a large table, a change that is not instant), hand-edited schema, missing index",
  "query-incorreta": "query with a wrong result: join, filter, ordering or a missing column",
  "corrida-lock": "race condition, missing or wrong lock, deadlock, dependence on arrival order",
  "transacao-efeito-colateral": "side effect before the commit, partial failure, skipped callbacks, lack of idempotency",
  "autorizacao-tenant": "missing authorization, leak between accounts or tenants, wrong access scope, existence oracle",
  "segredo-ou-dado-sensivel": "secret or personal data in code, log, response or test",
  "quebra-de-contrato": "a change that breaks an API, schema or payload for existing clients",
  "validacao-entrada": "invalid, null or inverted input becomes a 500 error or a silent failure",
  "nil-caso-borda": "error on nil/null, an empty collection or an unexpected value at runtime",
  "erro-engolido": "swallowed error, wrong error type, a mix of return-value and exception patterns",
  "timeout-retry-externo": "external call without a timeout, a retry that ties up a worker or process",
  "rollout-flag-deploy": "feature flag (default, reading), deploy order, compatibility between versions, backfill",
  "log-metrica": "missing or wrong log, metric or observability",
  "convencao-arquitetura": "wrong layer or folder, team pattern not followed",
  "duplicacao-reuso": "duplicates something that already exists; should reuse an existing class, enum or helper",
  "nomeacao-estilo": "naming, style, readability, dead code",
  "logica-incorreta": "business rule implemented wrong (calculation, condition, state) that fits none of the themes above",
};

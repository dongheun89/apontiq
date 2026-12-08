// Invented data for the README demo (.github/assets/demo.tape): the acme/api
// repository, its review history and the open PR #42. No real people,
// companies or code. The theme slugs are the taxonomy's (src/domain/taxonomy.ts).
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PullRequest } from "../../../src/domain/types.ts";
import type { PullRequestNode } from "../../../src/github/pull-requests.ts";

/** Throwaway directory the setup rebuilds: the git repo, the seeded cache and the classifier stubs. */
export const DEMO_DIR = join(tmpdir(), "apontiq-demo");
export const REPO_DIR = join(DEMO_DIR, "api");
export const CACHE_DIR = join(DEMO_DIR, "cache");
export const STUB_BIN = join(DEMO_DIR, "bin");

/** Fixed clock: the preflight window (90 days back) and its run log do not drift with the recording date. */
export const NOW = new Date("2026-12-08T12:00:00Z");

export const BRANCH = "feat/exportar-faturas";
export const PR_NUMBER = 42;
/** Classifier recorded in the seeded cache (the default `claude -p` model). */
export const CLASSIFIER = "claude-code:sonnet";

const URL = "https://github.com/acme/api";
const EXPORT = "app/graphql/mutations/export_invoices.rb";
const MIGRATION = "db/migrate/20261207000000_add_status_to_invoices.rb";

interface DemoComment {
  author: string;
  bot?: boolean;
  body: string;
  at: string;
}

/** A review thread with the theme and verdict the seeded cache gives it. */
export interface DemoThread {
  id: string;
  path: string;
  line: number;
  theme: string;
  verdict: "aceite" | "recusa" | "ambigua" | "sem_resposta";
  comments: DemoComment[];
}

const CODERABBIT_MAJOR = `<!-- coderabbit-ai-generated:v1 -->

**<picture><img src="https://example.test/major-16.svg" width="16" height="16" alt=""></picture> Major** · **Performance**

**\`invoice.customer\` dispara uma query por fatura (N+1).**

Use \`invoices.includes(:customer)\` antes do \`map\`.`;

const CODERABBIT_MINOR = `<!-- coderabbit-ai-generated:v1 -->

**<picture><img src="https://example.test/minor-16.svg" width="16" height="16" alt=""></picture> Minor** · **Maintainability**

**Prefira \`CsvExport.new(rows).call\` a um método de classe.**`;

/** Threads of PR #42. `commits` are the PR's commits, oldest first: replies cite them by SHA. */
export function pullRequestThreads(commits: readonly string[]): DemoThread[] {
  const migrationFix = commits[1]!.slice(0, 7);
  return [
    {
      id: "PRRT_kwDOAcmeApi42_tenant",
      path: EXPORT,
      line: 9,
      theme: "autorizacao-tenant",
      verdict: "sem_resposta",
      comments: [{ author: "bruno", at: "2026-12-07T14:05:00Z", body: "`Company.find(company_id)` aceita a empresa de qualquer usuário.\n\nUse `current_user.companies.find(company_id)`: hoje dá para exportar as faturas de outra empresa." }],
    },
    {
      id: "PRRT_kwDOAcmeApi42_limit",
      path: EXPORT,
      line: 12,
      theme: "sem-teto",
      verdict: "sem_resposta",
      comments: [{ author: "bruno", at: "2026-12-07T14:08:00Z", body: "A exportação não tem teto: uma empresa grande traz 50 mil faturas numa requisição.\n\nLimite o período ou pagine." }],
    },
    {
      id: "PRRT_kwDOAcmeApi42_nplus1",
      path: EXPORT,
      line: 13,
      theme: "n-mais-1",
      verdict: "sem_resposta",
      comments: [{ author: "coderabbitai", bot: true, at: "2026-12-07T13:20:00Z", body: CODERABBIT_MAJOR }],
    },
    {
      id: "PRRT_kwDOAcmeApi42_index",
      path: MIGRATION,
      line: 4,
      theme: "migration-schema",
      verdict: "aceite",
      comments: [
        { author: "bruno", at: "2026-12-07T14:12:00Z", body: "`add_index` em `invoices` sem `algorithm: :concurrently` trava as escritas durante o deploy." },
        { author: "ana", at: "2026-12-07T16:40:00Z", body: `Corrigido em ${migrationFix}.` },
      ],
    },
    {
      id: "PRRT_kwDOAcmeApi42_naming",
      path: EXPORT,
      line: 16,
      theme: "nomeacao-estilo",
      verdict: "recusa",
      comments: [
        { author: "coderabbitai", bot: true, at: "2026-12-07T13:21:00Z", body: CODERABBIT_MINOR },
        { author: "ana", at: "2026-12-07T16:45:00Z", body: "Não vou aplicar: `CsvExport.call` é o padrão dos outros exports." },
      ],
    },
  ];
}

/** PR #42 as GitHub's GraphQL returns it (the shape `fetchPullRequest` reads). */
export function pullRequestNode(commits: readonly string[]): PullRequestNode {
  const threads = pullRequestThreads(commits);
  return {
    number: PR_NUMBER,
    title: "Add invoice export",
    url: `${URL}/pull/${PR_NUMBER}`,
    state: "OPEN",
    createdAt: "2026-12-07T13:00:00Z",
    mergedAt: null,
    headRefName: BRANCH,
    headRefOid: commits.at(-1)!,
    baseRefName: "main",
    author: { login: "ana", __typename: "User" },
    commits: {
      pageInfo: { hasPreviousPage: false, startCursor: null },
      nodes: commits.map((oid) => ({ commit: { oid, author: { user: { login: "ana" } } } })),
    },
    reviewThreads: {
      pageInfo: { hasNextPage: false, endCursor: null },
      nodes: threads.map((thread, index) => ({
        id: thread.id,
        isResolved: false,
        isOutdated: false,
        path: thread.path,
        line: thread.line,
        originalLine: thread.line,
        comments: {
          pageInfo: { hasNextPage: false, endCursor: null },
          nodes: thread.comments.map((comment, reply) => ({
            url: `${URL}/pull/${PR_NUMBER}#discussion_r${101 + index * 10 + reply}`,
            body: comment.body,
            createdAt: comment.at,
            author: { login: comment.author, __typename: comment.bot ? "Bot" : "User" },
          })),
        },
      })),
    },
  };
}

/**
 * Opening comments of the merged PRs the scan would have cached: [path, theme, body].
 * The two themes the preflight predicts stand out on their paths (6 of 10 and
 * 5 of 10 threads); the other paths spread the rest of the taxonomy.
 */
const HISTORY: ReadonlyArray<[string, string, string]> = [
  ["app/graphql/mutations/cancel_report.rb", "autorizacao-tenant", "Falta `authorize!` antes de `Report.find`: qualquer usuário logado cancela o relatório de outra conta."],
  ["app/graphql/mutations/update_customer.rb", "autorizacao-tenant", "`Customer.find(customer_id)` sem escopo de empresa."],
  ["app/graphql/mutations/update_customer.rb", "validacao-entrada", "`email` vazio passa e quebra no `deliver_later`."],
  ["app/graphql/mutations/archive_invoice.rb", "autorizacao-tenant", "A resposta muda conforme o id existe ou não: vira oráculo de existência entre empresas."],
  ["app/graphql/mutations/archive_invoice.rb", "nomeacao-estilo", "`archive!` já diz o que faz; o comentário em cima repete o código."],
  ["app/graphql/mutations/create_payment.rb", "n-mais-1", "`payment.invoice.company` dentro do loop: uma query por pagamento."],
  ["app/graphql/mutations/create_payment.rb", "validacao-entrada", "`amount` negativo vira estorno silencioso."],
  ["app/graphql/mutations/send_invoice.rb", "autorizacao-tenant", "`Invoice.find(id)` busca fora da empresa do usuário. Escope por `current_user.companies`."],
  ["app/graphql/mutations/send_invoice.rb", "spec-caso-faltando", "Falta o spec do caso em que a fatura já foi enviada."],
  ["app/graphql/mutations/import_customers.rb", "autorizacao-tenant", "A mutation não confere se o usuário pertence à `company_id` recebida: dá para ler dados de outra empresa."],
  ["db/migrate/20260920100000_add_due_date_to_invoices.rb", "migration-schema", "Coluna `NOT NULL` sem default em `invoices` falha com linhas existentes; faça o backfill antes."],
  ["db/migrate/20260920100000_add_due_date_to_invoices.rb", "nomeacao-estilo", "O nome da migration não diz o que ela faz."],
  ["db/migrate/20261001090000_add_index_to_payments.rb", "migration-schema", "Índice em `payments` sem `algorithm: :concurrently`."],
  ["db/migrate/20261001090000_add_index_to_payments.rb", "rollout-flag-deploy", "Esse índice precisa subir antes do código que consulta por ele."],
  ["db/migrate/20261008150000_change_status_type.rb", "migration-schema", "Trocar o tipo da coluna reescreve a tabela inteira com lock."],
  ["db/migrate/20261008150000_change_status_type.rb", "rollout-flag-deploy", "A versão anterior do app ainda lê a coluna antiga durante o deploy."],
  ["db/migrate/20261014110000_add_company_to_reports.rb", "migration-schema", "`references` sem índice em `reports.company_id`."],
  ["db/migrate/20261014110000_add_company_to_reports.rb", "nomeacao-estilo", "Use `change` em vez de `up`/`down` aqui."],
  ["db/migrate/20261015100000_add_index_to_customers.rb", "migration-schema", "`add_index` em `customers` sem `algorithm: :concurrently` trava a tabela durante o deploy."],
  ["db/migrate/20261015100000_add_index_to_customers.rb", "spec-caso-faltando", "Falta testar o rollback."],
  ["app/models/invoice.rb", "logica-incorreta", "`overdue?` ignora o fuso da empresa."],
  ["app/models/invoice.rb", "nomeacao-estilo", "`calc` não diz o que calcula."],
  ["app/models/invoice.rb", "n-mais-1", "`total` soma `items` um a um; use `sum(:amount)`."],
  ["app/models/payment.rb", "logica-incorreta", "Pagamento parcial marca a fatura como paga."],
  ["app/models/payment.rb", "spec-caso-faltando", "Falta o caso de pagamento parcial."],
  ["app/models/customer.rb", "nomeacao-estilo", "Método morto: ninguém chama `legacy_code`."],
  ["app/models/customer.rb", "logica-incorreta", "`active?` considera cliente bloqueado como ativo."],
  ["app/models/company.rb", "n-mais-1", "`invoices.map(&:customer)` carrega um cliente por fatura."],
  ["app/models/company.rb", "spec-caso-faltando", "Sem spec para empresa sem faturas."],
  ["app/models/company.rb", "nomeacao-estilo", "Prefira `scope` a método de classe aqui."],
  ["spec/requests/invoices_spec.rb", "spec-nao-trava", "O teste só confere o status 200; passaria com o CSV vazio."],
  ["spec/requests/invoices_spec.rb", "spec-setup-errado", "A factory cria a fatura em outra empresa; o teste passa pelo motivo errado."],
  ["spec/requests/payments_spec.rb", "spec-caso-faltando", "Falta o caso de `amount` inválido."],
  ["spec/requests/payments_spec.rb", "spec-nao-trava", "`expect(response).not_to be_nil` não trava nada."],
  ["spec/requests/customers_spec.rb", "spec-setup-errado", "`travel_to` sem `travel_back` vaza para os outros testes."],
  ["spec/requests/customers_spec.rb", "spec-nao-trava", "Asserção só negativa: confira o corpo da resposta."],
  ["app/services/billing_notifier.rb", "timeout-retry-externo", "Chamada ao gateway sem timeout prende o worker."],
  ["app/services/billing_notifier.rb", "erro-engolido", "`rescue => e` sem log engole a falha do envio."],
  ["app/services/csv_export.rb", "sem-teto", "`find_each` sem limite de linhas na exportação."],
  ["app/services/csv_export.rb", "log-metrica", "Sem métrica de duração da exportação."],
];

const REVIEWERS = ["bruno", "coderabbitai", "carla"];
const THREADS_PER_PR = 4;

/** The merged PRs, 4 threads each, one every 6 days from late September (inside the 90-day window of NOW). */
export function mergedHistory(): Array<{ pr: PullRequest; themes: Record<string, string> }> {
  const out: Array<{ pr: PullRequest; themes: Record<string, string> }> = [];
  for (let start = 0; start < HISTORY.length; start += THREADS_PER_PR) {
    const index = start / THREADS_PER_PR;
    const number = 18 + index * 2;
    const day = new Date(Date.UTC(2026, 8, 22 + index * 6, 15));
    const themes: Record<string, string> = {};
    const threads = HISTORY.slice(start, start + THREADS_PER_PR).map(([path, theme, body], offset) => {
      const id = `PRRT_kwDOAcmeApi${number}_${offset + 1}`;
      themes[id] = theme;
      const author = REVIEWERS[(index + offset) % REVIEWERS.length]!;
      return {
        id,
        path,
        line: 5 + offset * 4,
        originalLine: 5 + offset * 4,
        isResolved: false,
        isOutdated: false,
        comments: [{ author, authorIsBot: author === "coderabbitai", body, createdAt: new Date(day.getTime() + offset * 60_000).toISOString(), url: `${URL}/pull/${number}#discussion_r${number * 100 + offset}` }],
      };
    });
    const mergedAt = new Date(day.getTime() + 86_400_000).toISOString();
    out.push({
      pr: {
        number,
        title: `PR ${number}`,
        url: `${URL}/pull/${number}`,
        author: "ana",
        state: "MERGED",
        createdAt: day.toISOString(),
        mergedAt,
        headRefName: `feature-${number}`,
        headSha: "0".repeat(40),
        baseRefName: "main",
        commitShas: [],
        threads,
      },
      themes,
    });
  }
  return out;
}

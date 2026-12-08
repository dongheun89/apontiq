// Rebuilds the demo of .github/assets/demo.tape in a temp dir and prints the repo path:
// a git clone of the invented acme/api with the PR #42 branch checked out, the
// Apontiq cache an earlier `apontiq scan` would have left, and stubs that make
// any classifier call fail. Commits have fixed authors and dates, so their SHAs
// (typed in the tape) are the same on every run.
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { repliesFingerprint } from "../../../src/classify/cached.ts";
import { TAXONOMY_VERSION } from "../../../src/domain/taxonomy.ts";
import { toPullRequest } from "../../../src/github/pull-requests.ts";
import { cacheDir, createCache, type ClassificationCache } from "../../../src/store/cache.ts";
import { BRANCH, CACHE_DIR, CLASSIFIER, DEMO_DIR, mergedHistory, pullRequestNode, pullRequestThreads, REPO_DIR, STUB_BIN } from "./data.ts";

/** The head of the PR branch; demo.tape types its short form in `apontiq reply`. */
const HEAD_SHORT = "95b8e3a";

const EXPORT_V1 = `module Mutations
  class ExportInvoices < BaseMutation
    argument :company_id, ID, required: true
    argument :status, String, required: false

    field :csv, String, null: false

    def resolve(company_id:, status: nil)
      invoices = Company.find(company_id).invoices
      invoices = invoices.where(status: status) if status

      rows = invoices.map do |invoice|
        [invoice.number, invoice.customer.name, invoice.total, invoice.status]
      end

      { csv: CsvExport.call(rows) }
    end
  end
end
`;

const MIGRATION_V1 = `class AddStatusToInvoices < ActiveRecord::Migration[7.2]
  def change
    add_column :invoices, :status, :string, null: false, default: "draft"
    add_index :invoices, :status
  end
end
`;

/** Each commit: date, message and the files it writes. */
const MAIN: Array<[string, string, Record<string, string>]> = [
  ["2026-12-01T10:00:00Z", "Initial commit", {
    "README.md": "# api\n\nAPI de faturamento da Acme (repositório inventado para a demo do Apontiq).\n",
    "app/models/company.rb": "class Company < ApplicationRecord\n  has_many :invoices\nend\n",
    "app/models/invoice.rb": "class Invoice < ApplicationRecord\n  belongs_to :company\n  belongs_to :customer\nend\n",
    "app/graphql/mutations/base_mutation.rb": "module Mutations\n  class BaseMutation < GraphQL::Schema::RelayClassicMutation\n  end\nend\n",
  }],
];

const PR_BRANCH: Array<[string, string, Record<string, string>]> = [
  ["2026-12-07T12:30:00Z", "Add invoice export", {
    "app/graphql/mutations/export_invoices.rb": EXPORT_V1,
    "db/migrate/20261207000000_add_status_to_invoices.rb": MIGRATION_V1,
  }],
  ["2026-12-07T16:30:00Z", "Add the invoices status index concurrently", {
    "db/migrate/20261207000000_add_status_to_invoices.rb": MIGRATION_V1
      .replace("  def change", "  disable_ddl_transaction!\n\n  def change")
      .replace("add_index :invoices, :status", "add_index :invoices, :status, algorithm: :concurrently"),
  }],
  ["2026-12-07T17:10:00Z", "Scope the invoice export to the user's companies", {
    "app/graphql/mutations/export_invoices.rb": EXPORT_V1.replace("Company.find(company_id)", "current_user.companies.find(company_id)"),
  }],
];

function git(args: string[], date = "2026-12-01T10:00:00Z"): string {
  return execFileSync("git", args, {
    cwd: REPO_DIR,
    encoding: "utf8",
    env: {
      PATH: process.env.PATH,
      // Neither the user's config nor hooks or signing may change the commits.
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "Ana",
      GIT_AUTHOR_EMAIL: "ana@example.com",
      GIT_COMMITTER_NAME: "Ana",
      GIT_COMMITTER_EMAIL: "ana@example.com",
      GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_DATE: date,
    },
  }).trim();
}

function commit([date, message, files]: [string, string, Record<string, string>]): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(REPO_DIR, path)), { recursive: true });
    writeFileSync(join(REPO_DIR, path), content);
  }
  git(["add", "--all"], date);
  git(["commit", "--quiet", "-m", message], date);
}

rmSync(DEMO_DIR, { recursive: true, force: true });
mkdirSync(REPO_DIR, { recursive: true });

// A cache miss would reach the classifier: make it fail loudly instead of calling a model.
mkdirSync(STUB_BIN, { recursive: true });
for (const bin of ["claude", "codex"]) {
  writeFileSync(join(STUB_BIN, bin), `#!/bin/sh\necho "demo: ${bin} chamado; o cache semeado devia cobrir tudo (.github/assets/demo/setup.ts)" >&2\nexit 97\n`);
  chmodSync(join(STUB_BIN, bin), 0o755);
}

git(["init", "--quiet", "--initial-branch=main"]);
git(["remote", "add", "origin", "https://github.com/acme/api.git"]);
MAIN.forEach(commit);
// What a clone would have: origin/main and origin/HEAD, so the preflight finds its base without a fetch.
git(["update-ref", "refs/remotes/origin/main", "main"]);
git(["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"]);
git(["switch", "--quiet", "--create", BRANCH]);
PR_BRANCH.forEach(commit);

const commits = git(["rev-list", "--reverse", "origin/main..HEAD"]).split("\n");
if (commits.at(-1)!.slice(0, 7) !== HEAD_SHORT) {
  throw new Error(`O head do PR é ${commits.at(-1)!.slice(0, 7)}, não ${HEAD_SHORT}: atualize HEAD_SHORT aqui e o SHA do reply no demo.tape.`);
}

// The cache of an earlier `apontiq scan` plus the PR #42 threads already classified,
// fingerprinted over their replies: nothing is left for the classifier.
const cache = createCache(cacheDir({ owner: "acme", name: "api" }, { APONTIQ_CACHE_DIR: CACHE_DIR }));
const classifiedAt = "2026-12-08T11:00:00.000Z";
const classifications: ClassificationCache = {};
const pr = toPullRequest(pullRequestNode(commits));
for (const demo of pullRequestThreads(commits)) {
  const thread = pr.threads.find((candidate) => candidate.id === demo.id)!;
  classifications[demo.id] = { theme: demo.theme, newLabel: null, verdict: demo.verdict, classifier: CLASSIFIER, taxonomyVersion: TAXONOMY_VERSION, classifiedAt, replies: repliesFingerprint(thread) };
}
const history = mergedHistory();
for (const { pr: merged, themes } of history) {
  for (const thread of merged.threads) {
    classifications[thread.id] = { theme: themes[thread.id]!, newLabel: null, verdict: "sem_resposta", classifier: CLASSIFIER, taxonomyVersion: TAXONOMY_VERSION, classifiedAt, replies: repliesFingerprint(thread) };
  }
}
await cache.savePullRequests(history.map((entry) => entry.pr));
await cache.saveClassifications(classifications);

process.stdout.write(`${REPO_DIR}\n`);

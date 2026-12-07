import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pathsCitedBy } from "../src/domain/rule-paths.ts";

describe("pathsCitedBy", () => {
  it("matches a touched file, one of its directories, or its basename", () => {
    const files = ["db/migrate/2026_add_index.rb", "app/models/user.rb"];
    assert.deepEqual(pathsCitedBy("Migrations em `db/migrate` têm rollback.", files), ["db/migrate"]);
    assert.deepEqual(pathsCitedBy("Não edite db/migrate/2026_add_index.rb à mão.", files), ["db/migrate/2026_add_index.rb"]);
    assert.deepEqual(pathsCitedBy("Cuidado com user.rb: ele é grande.", files), ["user.rb"]);
    assert.deepEqual(pathsCitedBy("Tudo em app/models/ passa por revisão.", files), ["app/models"]);
  });

  it("matches a directory above the file, with two or more segments", () => {
    assert.deepEqual(pathsCitedBy("Handlers em src/commands seguem o contrato.", ["src/commands/deep/x.ts"]), ["src/commands"]);
  });

  it("matches a top-level directory only when written like a path and long enough", () => {
    const files = ["test/fixtures.ts", "src/main.ts", "app/x.rb"];
    assert.deepEqual(pathsCitedBy("Escreva um teste para cada test de regressão.", files), [], "plain word");
    assert.deepEqual(pathsCitedBy("Todo test novo precisa de nome claro.", files), [], "plain word `test`");
    assert.deepEqual(pathsCitedBy("Fixtures vivem em test/ e nunca usam dados reais.", files), ["test"]);
    assert.deepEqual(pathsCitedBy("Rode o `test` antes do push.", files), ["test"]);
    assert.deepEqual(pathsCitedBy("Código em `app/` é legado.", files), [], "app has fewer than 4 characters");
    assert.deepEqual(pathsCitedBy("A pasta src/ não tem dependências.", files), [], "src has fewer than 4 characters");
  });

  it("does not match inside a longer path, word or name", () => {
    const files = ["db/migrate/x.rb", "lib/user.rb", "src/main.ts"];
    assert.deepEqual(pathsCitedBy("Veja app/db/migrate/x.rb.", files), [], "longer path");
    assert.deepEqual(pathsCitedBy("O superuser.rb e o my-user.rb não contam.", files), []);
    assert.deepEqual(pathsCitedBy("Use other/lib/user.rb como modelo.", files), []);
    assert.deepEqual(pathsCitedBy("O main.tsx é outro arquivo.", files), [], "extension continues");
  });

  it("treats ./ as the repository root and a trailing period as the end of the sentence", () => {
    assert.deepEqual(pathsCitedBy("Veja ./db/migrate antes.", ["db/migrate/x.rb"]), ["db/migrate"]);
    assert.deepEqual(pathsCitedBy("Tudo em db/migrate.", ["db/migrate/x.rb"]), ["db/migrate"]);
  });

  it("escapes regexp characters in paths and ignores basenames without an extension", () => {
    assert.deepEqual(pathsCitedBy("Nada sobre a+b.", ["a+b/c.rb"]), []);
    assert.deepEqual(pathsCitedBy("Atualize o README.md sempre.", ["README.md"]), ["README.md"]);
    assert.deepEqual(pathsCitedBy("Mantenha o Makefile limpo.", ["build/Makefile"]), []);
  });
});

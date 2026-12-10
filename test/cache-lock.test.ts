import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { errorText } from "../src/i18n/localized-error.ts";
import { createCache } from "../src/store/cache.ts";

describe("cache lock", () => {
  it("says the cache is locked by another run in the language of the run", async () => {
    const dir = await mkdtemp(join(tmpdir(), "apontiq-lock-"));
    try {
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, "classifications.json.lock"), "");
      const cache = createCache(dir, { lockWaitMs: 0 });
      const error = await cache.saveClassifications({}).then(
        () => assert.fail("expected the save to give up on the lock"),
        (failure: unknown) => failure,
      );
      assert.match(errorText(error, "en"), /^The cache is locked by another Apontiq run \(.*classifications\.json\.lock\)\./);
      assert.match(errorText(error, "pt-BR"), /^O cache está travado por outra execução do Apontiq \(.*classifications\.json\.lock\)\./);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

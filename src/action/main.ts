#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { createRest } from "../github/rest.ts";
import { apontiqVersion, main } from "../main.ts";
import { runAction } from "./run.ts";

process.exitCode = await runAction(process.env, {
  version: apontiqVersion(),
  run: (argv) => main(argv),
  readEvent: async (path) => JSON.parse(await readFile(path, "utf8")) as unknown,
  rest: createRest(process.env.GH_TOKEN ?? ""),
  writeFile: (path, text) => writeFile(path, text, "utf8"),
  log: (line) => process.stderr.write(`${line}\n`),
});

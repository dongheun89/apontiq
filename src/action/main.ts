#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { main } from "../main.ts";
import { runAction } from "./run.ts";

process.exitCode = await runAction(process.env, {
  run: (argv) => main(argv),
  readEvent: async (path) => JSON.parse(await readFile(path, "utf8")) as unknown,
  log: (line) => process.stderr.write(`${line}\n`),
});

// Headless builds of the exact browser command code: Studio's saved-file worker and the local CLI/MCP.
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { build } from "vite";

const directory = "service/aether_io_service/runtime";
const bundle = (entry, name, empty) => build({ configFile: false, publicDir: false, logLevel: "warn", ssr: { noExternal: true }, build: {
  ssr: entry, outDir: directory, emptyOutDir: empty, minify: false, rollupOptions: { output: { entryFileNames: name } },
} });
await bundle("src/automation/runner.ts", "runner.mjs", true);
const commands = JSON.parse(await readFile("service/aether_io_service/automation-commands.json", "utf8"));
const sha256 = createHash("sha256").update(await readFile(`${directory}/runner.mjs`)).digest("hex");
await writeFile(`${directory}/native-worker.json`, JSON.stringify({ schema: 1, app: "io", entry: "runner.mjs", sha256, commands, services: [] }, null, 2) + "\n");
await bundle("src/automation/cli.ts", "cli.mjs", false);

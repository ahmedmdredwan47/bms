import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(currentDir, "..");

const jiti = createJiti(import.meta.url, {
  tsconfigPaths: path.join(rootDir, "tsconfig.json"),
  virtualModules: {
    "server-only": {},
  },
});

const { runResetDemoCli } = await jiti.import(
  path.join(rootDir, "src", "cli", "reset-demo.ts")
);

process.exitCode = await runResetDemoCli(process.argv.slice(2));

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createSeed } from "../src/lib/api/seed";

const root = dirname(fileURLToPath(import.meta.url));
const outDir = join(root, "../../api/storage/app/demo");
const outFile = join(outDir, "clinic-state.json");

const data = createSeed();
mkdirSync(outDir, { recursive: true });
writeFileSync(outFile, JSON.stringify(data), "utf8");
console.log("Wrote", outFile);
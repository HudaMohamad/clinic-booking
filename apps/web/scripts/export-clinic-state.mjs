import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const seedPath = join(root, "../src/lib/api/seed.ts");
const outDir = join(root, "../../api/storage/app/demo");
const outFile = join(outDir, "clinic-state.json");

const mod = await import(pathToFileURL(seedPath).href);
const data = mod.createSeed();
mkdirSync(outDir, { recursive: true });
writeFileSync(outFile, JSON.stringify(data, null, 0), "utf8");
console.log("Wrote", outFile, "bytes", JSON.stringify(data).length);
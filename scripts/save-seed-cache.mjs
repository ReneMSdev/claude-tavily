// Copies backend/.cache into data/seed-cache so demo results survive restarts on
// hosts that wipe the disk (e.g. Render). Run after pre-warming: npm run seed:save
import { cpSync, existsSync, readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const from = path.join(root, "backend/.cache");
const to = path.join(root, "data/seed-cache");
if (!existsSync(from)) {
  console.error("backend/.cache doesn't exist yet. Pre-warm first.");
  process.exit(1);
}
rmSync(to, { recursive: true, force: true });
// build-areas holds raw downloads for scripts/build-areas.mjs (large, not needed at runtime).
const SKIP = new Set(["build-areas"]);
cpSync(from, to, { recursive: true, filter: (src) => !SKIP.has(path.relative(from, src).split(path.sep)[0]) });
let files = 0;
let bytes = 0;
for (const ns of readdirSync(to)) {
  for (const f of readdirSync(path.join(to, ns))) {
    files++;
    bytes += statSync(path.join(to, ns, f)).size;
  }
}
console.log(`Saved ${files} cache entries (${(bytes / 1024).toFixed(0)} KB) to data/seed-cache.`);

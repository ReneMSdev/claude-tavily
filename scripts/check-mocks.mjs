// Type-checks every shared/mocks/*.json against shared/types.d.ts.
// Usage (from the repo root): npm run check:mocks
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mocksDir = path.join(root, "shared/mocks");
const outDir = path.join(root, "backend/.mock-check");

/** Mock file name → type in shared/types.d.ts. */
const TYPES = {
  profile: "ProfileResponse",
  areas: "AreasResponse",
  site: "Site",
  "site-history": "SiteHistory",
  "site-area": "AreaContext",
  "site-competition": "SiteCompetition",
  "site-closures": "SiteClosures",
  "site-fit": "SiteFitResponse",
  plan: "Plan",
  "area-features": "AreaFeatures[]",
};

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const files = [];
const missing = [];
for (const [name, type] of Object.entries(TYPES)) {
  let json;
  try {
    json = readFileSync(path.join(mocksDir, `${name}.json`), "utf8");
  } catch {
    missing.push(name);
    continue;
  }
  const file = path.join(outDir, `${name}.ts`);
  writeFileSync(file, `import type * as T from "../../shared/types.js";\nexport const mock: T.${type} = ${json};\n`);
  files.push(file);
}
const extra = readdirSync(mocksDir).filter((f) => f.endsWith(".json") && !(f.replace(/\.json$/, "") in TYPES));

let failed = false;
try {
  execFileSync(
    "npx",
    ["tsc", "--noEmit", "--strict", "--skipLibCheck", "--module", "NodeNext", "--moduleResolution", "NodeNext", "--target", "ES2022", ...files],
    { cwd: path.join(root, "backend"), stdio: "inherit" },
  );
} catch {
  failed = true;
}
rmSync(outDir, { recursive: true, force: true });

if (missing.length) console.log(`Missing mocks: ${missing.join(", ")}`);
if (extra.length) console.log(`Unchecked files (add them to TYPES): ${extra.join(", ")}`);
console.log(failed ? "Mock check FAILED." : `All ${files.length} mocks match shared/types.d.ts.`);
process.exit(failed || missing.length ? 1 : 0);

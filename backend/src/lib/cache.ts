// File cache for slow or paid calls (step 0, shared file).
// Entries live in backend/.cache/<namespace>/<hash>.json (gitignored).
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { REPO_ROOT } from "./env.js";

const CACHE_DIR = path.join(REPO_ROOT, "backend/.cache");
/** Committed copy of the cache (demo results). Copied in at startup; see `npm run seed:save`. */
const SEED_DIR = path.join(REPO_ROOT, "data/seed-cache");

/**
 * Copy data/seed-cache into backend/.cache without overwriting newer entries.
 * Hosts like Render wipe the disk on restart; this brings the demo results back.
 */
export async function seedCache(): Promise<void> {
  try {
    await cp(SEED_DIR, CACHE_DIR, { recursive: true, force: false, errorOnExist: false });
    console.log("Seed cache loaded from data/seed-cache.");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") console.warn("Seed cache not loaded:", (err as Error).message);
  }
}

export function hashKey(key: unknown): string {
  return createHash("sha1").update(JSON.stringify(key)).digest("hex").slice(0, 20);
}

interface Entry<T> {
  savedAt: number;
  value: T;
}

export async function cacheGet<T>(namespace: string, key: unknown, maxAgeMs?: number): Promise<T | undefined> {
  try {
    const file = path.join(CACHE_DIR, namespace, `${hashKey(key)}.json`);
    const entry = JSON.parse(await readFile(file, "utf8")) as Entry<T>;
    if (maxAgeMs !== undefined && Date.now() - entry.savedAt > maxAgeMs) return undefined;
    return entry.value;
  } catch {
    return undefined;
  }
}

export async function cacheSet<T>(namespace: string, key: unknown, value: T): Promise<void> {
  const dir = path.join(CACHE_DIR, namespace);
  await mkdir(dir, { recursive: true });
  const entry: Entry<T> = { savedAt: Date.now(), value };
  await writeFile(path.join(dir, `${hashKey(key)}.json`), JSON.stringify(entry));
}

/** Return the cached value, or compute, cache and return it. */
export async function cached<T>(
  namespace: string,
  key: unknown,
  compute: () => Promise<T>,
  maxAgeMs?: number,
): Promise<T> {
  const hit = await cacheGet<T>(namespace, key, maxAgeMs);
  if (hit !== undefined) return hit;
  const value = await compute();
  await cacheSet(namespace, key, value);
  return value;
}

export const DAY_MS = 24 * 60 * 60 * 1000;

import { writeFileSync, appendFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

function registryDir() {
  const base = process.env.DESIGN_HOME || homedir();
  return join(base, '.design');
}

export function registryPath() {
  return join(registryDir(), 'registry.jsonl');
}

export function ensureRegistryDir() {
  const dir = registryDir();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

export function writeMeta(outputDir, meta) {
  const path = join(outputDir, 'design-meta.json');
  writeFileSync(path, JSON.stringify(meta, null, 2));
  return path;
}

export function appendRegistry(meta) {
  ensureRegistryDir();
  appendFileSync(registryPath(), JSON.stringify(meta) + '\n');
  return registryPath();
}

export function readRegistry() {
  const path = registryPath();
  if (!existsSync(path)) return [];
  const raw = readFileSync(path, 'utf8');
  const out = [];
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { /* skip malformed */ }
  }
  return out;
}

// Find the newest registry entry matching a brand (substring of `brand` field).
// Optional `version` further filters by run_id substring match.
export function findBrand(brand, version) {
  const entries = readRegistry();
  const b = (brand || '').toLowerCase();
  let matches = entries.filter((e) =>
    (e.brand || '').toLowerCase().includes(b),
  );
  if (version) {
    const v = version.toLowerCase();
    matches = matches.filter((e) => (e.run_id || '').toLowerCase().includes(v));
  }
  if (matches.length === 0) return null;
  matches.sort((a, z) => (z.timestamp || '').localeCompare(a.timestamp || ''));
  return matches[0];
}

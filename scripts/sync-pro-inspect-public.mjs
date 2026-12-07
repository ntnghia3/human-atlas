import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  unlinkSync,
} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = resolve(ROOT, 'data/pro-inspect');
const PUBLIC_DIR = resolve(ROOT, 'public/pro-inspect');
const EXCLUDED_FILES = new Set(['curated-muscle-tables.json']);

function main() {
  if (!existsSync(DATA_DIR)) {
    console.warn('data/pro-inspect does not exist; skipping sync.');
    return;
  }
  mkdirSync(PUBLIC_DIR, {recursive: true});

  const dataJsonFiles = new Set(
    readdirSync(DATA_DIR).filter(
      f => f.endsWith('.json') && !EXCLUDED_FILES.has(f),
    ),
  );

  // Remove stale or excluded files from public/pro-inspect
  let removed = 0;
  for (const f of readdirSync(PUBLIC_DIR)) {
    if (!f.endsWith('.json') || !dataJsonFiles.has(f)) {
      unlinkSync(join(PUBLIC_DIR, f));
      removed++;
    }
  }

  let copied = 0;
  for (const f of dataJsonFiles) {
    copyFileSync(join(DATA_DIR, f), join(PUBLIC_DIR, f));
    copied++;
  }

  console.log(
    `Synced ${copied} pro-inspect JSON files to public/pro-inspect/ (removed ${removed} stale).`,
  );
}

main();

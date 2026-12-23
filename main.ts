// BotArena hand-in: stage the static app and its screenshots for grading.
//
// The grader runs this file with Node 22 and expects three things in the
// output folder: game/, screenshots/, and dossier.json. Copying is done
// in sorted order, byte for byte, so repeat runs produce identical trees.

import { copyFileSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
// MAKEFUN_OUTPUT_DIR lets us rehearse locally; the grader uses /output.
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

// Caps from the judged-artifact gate, passed through so the dossier is
// truncated and refused exactly the way the gate itself would do it.
const caps = {
  text_max_bytes: 160 * 1024,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
} as const;

// Refuse early if the screenshots cannot pass: wrong count, over the
// size cap, or not actually JPEG/PNG by magic bytes.
function checkScreenshots(dir: string): string[] {
  const names = readdirSync(dir)
    .filter((name) => !name.startsWith('.'))
    .sort();
  if (names.length < 3 || names.length > caps.screenshots.max) {
    throw new Error(`need 3 or 4 screenshots, found ${names.length}`);
  }
  for (const name of names) {
    const data = readFileSync(join(dir, name));
    if (data.length > caps.screenshots.max_bytes) {
      throw new Error(`${name} is ${data.length} bytes, over the 256 KiB cap`);
    }
    const jpeg = data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
    const png = data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47;
    if (!jpeg && !png) throw new Error(`${name} is neither JPEG nor PNG`);
  }
  return names;
}

// Relative paths of every regular file under dir, sorted at each level
// so the staging order never depends on filesystem enumeration.
function listFiles(dir: string, base: string = dir): string[] {
  const found: string[] = [];
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...listFiles(full, base));
    else if (entry.isFile()) found.push(relative(base, full).split(sep).join('/'));
    else throw new Error(`will not stage non-regular file ${full}`);
  }
  return found;
}

function stageTree(subtree: string): number {
  let count = 0;
  for (const rel of listFiles(join(here, subtree))) {
    const dest = join(outDir, subtree, rel);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(join(here, subtree, rel), dest);
    count += 1;
  }
  return count;
}

function run(): void {
  const shots = checkScreenshots(join(here, 'screenshots'));
  if (!statSync(join(here, 'game', 'index.html')).isFile()) {
    throw new Error('game/index.html is missing');
  }
  mkdirSync(outDir, { recursive: true });
  const gameCount = stageTree('game');
  const shotCount = stageTree('screenshots');
  // Built from the repository tree; the gate rebuilds it from the staged
  // copy and compares, so it must be a pure function of the tree.
  const dossier = buildDossier(here, caps);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(
    `BotArena staged: ${gameCount} game file(s), ${shotCount} screenshot(s) ` +
      `(first: ${shots[0]}), dossier.json ${dossier.length} bytes -> ${outDir}`,
  );
}

run();

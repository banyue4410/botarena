// BotArena entry point (Node 22+).
// Writes game/, screenshots/ and dossier.json to /output as the kit requires.
// Override the destination with BOTARENA_OUTPUT for local testing.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root: string = dirname(fileURLToPath(import.meta.url));
const out: string = process.env.BOTARENA_OUTPUT ?? '/output';

mkdirSync(out, { recursive: true });

for (const dir of ['game', 'screenshots'] as const) {
  const src = join(root, dir);
  if (!existsSync(src)) throw new Error(`missing ${dir}/ next to main.ts`);
  cpSync(src, join(out, dir), { recursive: true });
  console.log(`wrote ${join(out, dir)}`);
}

const dossier = {
  name: 'BotArena',
  tagline: 'A replayable duel arena for autonomous bots',
  description:
    'Two bot strategies fight sealed-bid auctions over 30 delivery orders ' +
    '(size 1-5, ceiling 8-28, 24 capacity each, cost 3/unit, lowest valid bid wins, ' +
    'fixed seat priority on ties). The identical sequence is replayed with seats swapped. ' +
    'Deterministic seeded replays with a visible log hash, a round-robin leaderboard, ' +
    'version comparison on identical tasks, and a developer page with JSON log export/import.',
  entry: 'game/index.html',
  offline: true,
  networkRequests: false,
  screens: ['Arena / live duel', 'Replay', 'Leaderboard', 'Version comparison', 'Developer'],
  bots: ['Sprint', 'Marge', 'Taktik', 'Taktik v2', 'Zufall-fix'],
  screenshots: [
    'screenshots/01-arena-live.png',
    'screenshots/02-replay.png',
    'screenshots/03-leaderboard.png',
    'screenshots/04-version-comparison.png',
  ],
  determinism:
    'Orders and bot RNG derive only from the seed (xmur3 + mulberry32). ' +
    'Same seed and same bots always produce the same duel log and hash.',
  exampleDuel: { seed: 'arena-1', botX: 'taktik', botY: 'sprint', logHash: 'da00b9036dcd' },
  tests: 'node tests/test.mjs (38 checks)',
  license: 'MIT',
};

writeFileSync(join(out, 'dossier.json'), JSON.stringify(dossier, null, 2) + '\n');
console.log(`wrote ${join(out, 'dossier.json')}`);

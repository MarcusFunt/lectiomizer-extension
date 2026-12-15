// Opt-out for a teacher who asked (by mail) not to be rated. Run on your own computer:
//   npm run optout -- <schoolId> <laererid>            prints the SQL to run in the D1 console
//   npm run optout -- <schoolId> <laererid> --remote   runs it with wrangler (needs `npx wrangler login`)
//   npm run optout:undo -- <schoolId> <laererid> [--remote]
// Reads PEPPER from server/.env (the same value as the Worker's secret).
// Never prints the raw ids: the SQL only holds the teacher's hash.
import { spawnSync } from 'node:child_process';
import { optOutSql, undoOptOutSql } from './db.ts';
import { teacherKey } from './keys.ts';
import { PERSON_ID, SCHOOL_ID } from './validate.ts';

async function main() {
  const DATABASE = process.env.D1_DATABASE || 'lectiomizer-votes';
  const args = process.argv.slice(2);
  const undo = args.includes('--undo');
  const remote = args.includes('--remote');
  const [schoolId, teacherId] = args.filter((a) => !a.startsWith('--'));

  const fail = (message: string): never => {
    throw new Error(message);
  };

  if (!schoolId || !teacherId || !SCHOOL_ID.test(schoolId) || !PERSON_ID.test(teacherId)) {
    fail(`Brug: npm run optout${undo ? ':undo' : ''} -- <skole-id> <laererid> [--remote]  (kun cifre)`);
  }
  const pepper = process.env.PEPPER?.trim() ?? '';
  if (pepper.length < 32) fail('PEPPER mangler i server/.env (samme værdi som Workerens secret).');

  const key = await teacherKey(pepper, schoolId!, teacherId!);
  const sql = (undo ? undoOptOutSql : optOutSql)(key);

  if (!remote) {
    console.log(`-- Kør i Cloudflare → D1 → ${DATABASE} → Console:`);
    console.log(sql.join('\n'));
  } else {
    const res = spawnSync('npx', ['wrangler', 'd1', 'execute', DATABASE, '--remote', '--command', sql.join(' ')], { stdio: ['inherit', 'pipe', 'inherit'], encoding: 'utf8' });
    if (res.status !== 0) fail('wrangler fejlede. Kør evt. uden --remote og indsæt SQL i D1-konsollen.');
    console.log(undo ? 'Fravalget er fjernet. Eleverne kan stemme på læreren igen.' : 'Fravalg registreret. Lærerens stemmer er slettet, og der kan ikke afgives nye.');
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Opt-out failed.');
  process.exitCode = 1;
});

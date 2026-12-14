import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = new URL('../', import.meta.url);
const target = process.argv[2];
if (target && target !== 'staging') throw new Error('알 수 없는 DB 대상입니다.');
const staging = target === 'staging';
const databaseName = staging ? 'itda_staging' : 'itda';
const connectionFile = staging ? './neon.itda.staging.connection.local' : './neon.itda.connection.local';
const connectionString = (await readFile(new URL(connectionFile, import.meta.url), 'utf8')).trim();
const connection = new URL(connectionString);
if (!['postgres:', 'postgresql:'].includes(connection.protocol) || !connection.hostname.endsWith('.neon.tech')
  || connection.hostname.includes('-pooler.') || connection.pathname !== '/' + databaseName) {
  throw new Error(databaseName + ' 전용 Neon DB의 직접 연결 주소가 필요합니다.');
}
connection.searchParams.set('sslmode', 'verify-full');
const databaseUrl = connection.href;

if (staging) {
  const { neonProjectId } = JSON.parse(await readFile(new URL('./config.itda.staging.local.json', import.meta.url), 'utf8'));
  const check = new pg.Client({ connectionString: databaseUrl });
  try {
    await check.connect();
    const { rows: [actual] } = await check.query("SELECT current_database() AS db, current_setting('neon.project_id') AS project");
    if (actual.db !== databaseName || actual.project !== neonProjectId || actual.project === 'odd-firefly-01304551') {
      throw new Error('검증 프로젝트와 데이터베이스가 일치하지 않습니다.');
    }
  } finally { await check.end(); }
}

const migrated = spawnSync(process.execPath, ['node_modules/auth/dist/index.mjs', 'migrate', '--config', './apps/api/auth.config.ts', '--yes'], {
  cwd: fileURLToPath(root),
  env: { ...process.env, DATABASE_URL: databaseUrl, BETTER_AUTH_SECRET: randomBytes(48).toString('hex') },
  encoding: 'utf8',
});
if (migrated.status !== 0) throw new Error('Better Auth 마이그레이션에 실패했습니다. Neon 연결 설정과 DB 권한을 확인해 주세요.');

const client = new pg.Client({ connectionString: databaseUrl });
await client.connect();
try {
  await client.query('BEGIN');
  for (const name of ['schema.sql', 'event-schema.sql', 'event-bulletin-import-schema.sql', 'account-schema.sql', 'event-sync-schema.sql', 'retreat-schema.sql', 'ministry-schema.sql', 'team-news-schema.sql']) {
    await client.query(await readFile(new URL(`apps/api/db/${name}`, root), 'utf8'));
  }
  await client.query('COMMIT');
  console.log(databaseName + ' 데이터베이스의 인증·행사·동의·동기화 스키마를 적용했습니다.');
} catch (reason) {
  await client.query('ROLLBACK');
  throw reason;
} finally {
  await client.end();
}

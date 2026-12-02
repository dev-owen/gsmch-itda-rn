import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = new URL('../', import.meta.url);
const connectionString = (await readFile(new URL('./neon.itda.connection.local', import.meta.url), 'utf8')).trim();
const connection = new URL(connectionString);
if (!['postgres:', 'postgresql:'].includes(connection.protocol) || !connection.hostname.endsWith('.neon.tech')
  || connection.hostname.includes('-pooler.') || connection.pathname !== '/itda') {
  throw new Error('전용 Neon 프로젝트의 itda 데이터베이스 직접 연결 주소가 필요합니다.');
}
connection.searchParams.set('sslmode', 'verify-full');
const databaseUrl = connection.href;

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
  for (const name of ['schema.sql', 'event-schema.sql', 'account-schema.sql', 'event-sync-schema.sql', 'retreat-schema.sql', 'team-news-schema.sql']) {
    await client.query(await readFile(new URL(`apps/api/db/${name}`, root), 'utf8'));
  }
  await client.query('COMMIT');
  console.log('Neon 잇다 데이터베이스의 인증·행사·동의·동기화 스키마를 적용했습니다.');
} catch (reason) {
  await client.query('ROLLBACK');
  throw reason;
} finally {
  await client.end();
}

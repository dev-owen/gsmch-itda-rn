// Run during the signing-key cutover, after stopping writes from the previous Worker.
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { symmetricDecrypt, symmetricEncrypt } from 'better-auth/crypto';

export async function migrateCredentials(client, signingKey, revocationKey) {
  if (!signingKey || !revocationKey || revocationKey.length < 32 || signingKey === revocationKey) {
    throw new Error('기존 서명 키와 별도의 Apple 암호화 키가 필요합니다.');
  }
  await client.query('BEGIN');
  try {
    await client.query('LOCK TABLE "account" IN SHARE ROW EXCLUSIVE MODE');
    const { rows } = await client.query('SELECT id,"appleRevocationToken" AS token FROM "account" WHERE "appleRevocationToken" IS NOT NULL');
    let migrated = 0;
    for (const { id, token } of rows) {
      if (token.startsWith('v2:')) {
        await symmetricDecrypt({ key: revocationKey, data: token.slice(3) });
        continue;
      }
      const plaintext = await symmetricDecrypt({ key: 'itda:apple-revocation:v1:' + signingKey, data: token });
      const ciphertext = await symmetricEncrypt({ key: revocationKey, data: plaintext });
      await client.query('UPDATE "account" SET "appleRevocationToken"=$2 WHERE id=$1', [id, 'v2:' + ciphertext]);
      migrated++;
    }
    const result = await client.query(`UPDATE "account" SET "accessToken"=NULL,"refreshToken"=NULL,"idToken"=NULL
      WHERE "providerId" IN ('google','kakao','apple') AND
      ("accessToken" IS NOT NULL OR "refreshToken" IS NOT NULL OR "idToken" IS NOT NULL)`);
    await client.query('COMMIT');
    return { migrated, cleared: result.rowCount };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { DATABASE_URL, BETTER_AUTH_SECRET, APPLE_REVOCATION_SECRET } = process.env;
  if (!DATABASE_URL) throw new Error('DATABASE_URL이 필요합니다.');
  const client = new pg.Client({ connectionString: DATABASE_URL });
  try {
    await client.connect();
    console.log(await migrateCredentials(client, BETTER_AUTH_SECRET, APPLE_REVOCATION_SECRET));
  } catch {
    console.error('인증 정보 이전에 실패했습니다. 키와 DB 연결을 확인한 뒤 다시 실행하세요.');
    process.exitCode = 1;
  } finally { await client.end(); }
}

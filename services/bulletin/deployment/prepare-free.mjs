import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const itda = process.argv[2] === 'itda';
const configName = itda ? 'config.itda.free' : 'config.free';
const workerName = itda ? 'itda-api' : 'gsmch-youth-bulletin';
const wranglerName = itda ? 'wrangler.itda-free.jsonc' : 'wrangler.free.jsonc';
const inputPath = join(projectRoot, `deployment/${configName}.local.json`);

function fail(message) {
  console.error(`무료 배포 설정 오류: ${message}`);
  process.exit(1);
}

let config;
try { config = JSON.parse(await readFile(inputPath, 'utf8')); }
catch { fail(`deployment/${configName}.example.json을 ${configName}.local.json으로 복사해 실제 값을 채워 주세요.`); }

function httpsOrigin(value, field) {
  if (typeof value !== 'string') fail(`${field}에 실제 HTTPS 주소를 입력해 주세요.`);
  let url;
  try { url = new URL(value); }
  catch { fail(`${field}에 실제 HTTPS 주소를 입력해 주세요.`); }
  if (url.protocol !== 'https:' || url.origin !== value.replace(/\/$/, '')) {
    fail(`${field}에는 경로와 인증 정보가 없는 HTTPS 주소를 입력해 주세요.`);
  }
  return url;
}

const url = httpsOrigin(config.publicOrigin, 'publicOrigin');
if (!new RegExp(`^${workerName}\\.[a-z0-9-]+\\.workers\\.dev$`).test(url.hostname)) {
  fail(`publicOrigin은 https://${workerName}.<계정 서브도메인>.workers.dev 형식이어야 합니다.`);
}
const publicOrigin = url.origin;
const bulletinSource = itda ? httpsOrigin(config.bulletinSourceOrigin, 'bulletinSourceOrigin').origin : undefined;
if (publicOrigin === bulletinSource) fail('잇다 주소와 원본 주보 주소는 서로 달라야 합니다.');
if (typeof config.hyperdriveId !== 'string' || !/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(config.hyperdriveId) ||
    /^0+$/.test(config.hyperdriveId.replaceAll('-', ''))) fail('실제 Hyperdrive ID를 입력해 주세요.');
if (typeof config.mediaBucket !== 'string' || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(config.mediaBucket)) {
  fail('R2 버킷 이름을 확인해 주세요.');
}

const workerConfig = {
  $schema: '../../node_modules/wrangler/config-schema.json',
  name: workerName,
  main: 'src/index.ts',
  compatibility_date: '2026-10-24',
  compatibility_flags: ['nodejs_compat'],
  ...(itda ? { triggers: { crons: ['0 0 * * MON'] } } : { ai: { binding: 'AI', remote: true } }),
  workers_dev: true,
  preview_urls: false,
  upload_source_maps: true,
  observability: { enabled: true, head_sampling_rate: 1, ...(itda ? { logs: { invocation_logs: false } } : {}) },
  secrets: { required: itda ? ['BETTER_AUTH_SECRET'] : ['BETTER_AUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'] },
  vars: {
    WEB_ORIGIN: publicOrigin,
    BETTER_AUTH_URL: publicOrigin,
    PUBLIC_MEDIA_BASE_URL: `${publicOrigin}/v1/media`,
    ...(itda ? { MOBILE_APP_ORIGIN: 'itda://', BULLETIN_SOURCE_ORIGIN: bulletinSource,
      ADMIN_REGISTRATION_MODE: 'approval', APPLE_BUNDLE_ID: 'com.gsmchyouth.itda', ITDA_REQUEST_LOGS: '1' } : {}),
  },
  assets: {
    directory: '../web/dist',
    not_found_handling: 'single-page-application',
    run_worker_first: itda ? ['/api/*', '/v1/*', '/privacy', '/account-deletion'] : ['/api/*', '/v1/*'],
  },
  hyperdrive: [{ binding: 'HYPERDRIVE', id: config.hyperdriveId }],
  r2_buckets: [{ binding: 'MEDIA', bucket_name: config.mediaBucket }],
};
await writeFile(join(projectRoot, 'apps/api', wranglerName), `${JSON.stringify(workerConfig, null, 2)}\n`);
console.log(`${workerName}의 웹·API·이미지용 Wrangler 설정을 생성했습니다.`);

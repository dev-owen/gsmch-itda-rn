import { Hono } from 'hono';
import { html } from 'hono/html';
import type { Pool } from 'pg';
import type { AppEnv, Bindings } from './types.js';

export const PRIVACY_VERSION = '1';
export const PRIVACY_REQUIRED = '개인정보 처리방침을 확인하고 수집·이용에 동의해 주세요.';

export async function recordPrivacyConsent(pool: Pool, userId: string, authVersion: number) {
  const result = await pool.query(`UPDATE app_users SET privacy_policy_version=$3, privacy_consented_at=now()
    WHERE user_id=$1 AND auth_version=$2 AND status='active' AND privacy_policy_version IS DISTINCT FROM $3`,
  [userId, authVersion, PRIVACY_VERSION]);
  return result.rowCount === 1;
}

function contact(env: Bindings) {
  const email = env.PRIVACY_CONTACT_EMAIL?.trim();
  return email && /^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/.test(email) ? email : null;
}

function page(title: string, content: ReturnType<typeof html>) {
  return html`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title} · 잇다</title><style>
    body{background:#f6f5ed;color:#23392d;font:16px/1.7 system-ui,sans-serif;margin:0}main{max-width:680px;margin:auto;padding:32px 20px 48px}
    h1{line-height:1.25}h2{font-size:1.15rem;margin-top:1.6em}a{color:#254e38;overflow-wrap:anywhere}nav{margin-top:2rem}
    </style></head><body><main><h1>${title}</h1>${content}</main></body></html>`;
}

export const privacyPages = new Hono<AppEnv>();
privacyPages.get('/v1/privacy', (c) => c.json({ version: PRIVACY_VERSION, policyPath: '/privacy', deletionPath: '/account-deletion' }, 200,
  { 'Cache-Control': 'no-store' }));

privacyPages.get('/privacy', (c) => {
  const email = contact(c.env);
  return c.html(page('잇다 개인정보 처리방침', html`
    <p>방침 버전 ${PRIVACY_VERSION} · 개인정보 처리자 ${c.env.PRIVACY_OPERATOR_NAME?.trim() || '잇다 개인 운영자'}</p>
    <h2>수집 항목과 이용 목적</h2>
    <p>카카오 로그인 시 카카오 사용자 식별자, 제공된 이름·이메일·프로필 정보를 계정 확인에 이용합니다. Apple 로그인 시 Apple 사용자 식별자와 제공을 선택한 이름을 이용합니다. 로그인 세션과 인증 정보, 동의 버전·시각을 계정 보호와 동의 확인에 사용합니다.</p>
    <p>카카오 가입 시 입력한 이름·성별과 성도 여부에 따라 선택한 또래는 프로필 관리와 성도 확인에 사용합니다. 행사 신청 시 참가 이름과 신청·취소·출석 정보를 행사 운영에 사용합니다. 프로필의 연락처·또래·성별과 성도 인증 요청·결과는 프로필 관리, 참가 안내 및 행사 신청 자격 확인에 사용합니다. 별도 수련회 신청에서 입력한 출발 정보와 선택 기도제목은 해당 수련회 운영과 기도제목 전달에 사용합니다.</p>
    <h2>보유 기간과 탈퇴</h2>
    <p>계정과 성도 인증 정보는 탈퇴할 때까지 보유합니다. 탈퇴하면 계정의 프로필·로그인 연결·동의 정보 및 수련회 답변을 삭제하고 진행 중인 신청을 취소합니다. 행사 운영 기록에는 참가자 이름을 제거한 신청·출석 상태가 남을 수 있습니다.</p>
    <h2>동의 거부와 권리 행사</h2>
    <p>수집·이용에 동의하지 않아도 공개 소식과 행사를 볼 수 있습니다. 계정으로 이용하는 기능에는 동의가 필요합니다. 개인정보 열람·정정·삭제, 처리 정지와 동의 철회는 아래 문의처로 요청하거나 앱의 내 계정에서 계정 삭제를 요청할 수 있습니다.</p>
    <h2>개인정보 문의</h2>
    <p>${email ? html`<a href="mailto:${email}">${email}</a>` : '운영 문의 이메일을 준비 중입니다.'}</p>
    <nav><a href="/account-deletion">계정 및 개인정보 삭제 요청</a></nav>`));
});

privacyPages.get('/account-deletion', (c) => {
  const email = contact(c.env);
  return c.html(page('잇다 계정 삭제 요청', html`
    <p>앱에서는 <strong>내 계정 → 계정 삭제</strong>에서 본인 확인 후 탈퇴할 수 있습니다.</p>
    <h2>웹에서 삭제 요청하기</h2>
    ${email ? html`<p>아래 이메일로 신청하고, 계정 확인에 필요한 안내를 받으세요. 요청에는 사용한 로그인 수단과 회신받을 이메일을 적어 주세요. 비밀번호와 인증번호는 보내지 마세요.</p>
    <p><a href="mailto:${email}?subject=${encodeURIComponent('잇다 계정 및 개인정보 삭제 요청')}">${email}에 삭제 요청 보내기</a></p>`
    : html`<p>웹에서 삭제 요청을 받을 이메일을 준비 중입니다.</p>`}
    <p>본인 확인이 끝나면 프로필과 로그인 연결을 삭제하고 진행 중인 신청을 취소합니다. 참가자 이름을 제거한 신청·출석 기록은 행사 운영에 사용할 수 있습니다.</p>
    <nav><a href="/privacy">개인정보 처리방침 보기</a></nav>`));
});

import { Hono } from 'hono';
import { html } from 'hono/html';
import type { Pool } from 'pg';
import type { AppEnv, Bindings } from './types.js';

export const PRIVACY_VERSION = '3';
export const PRIVACY_REQUIRED = '만 14세 이상임을 확인하고 개인정보 수집·이용에 동의해 주세요.';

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
    <p>가입 때 확인하는 이름·성별과 Apple 가입 때 입력하는 연락처, 그리고 선택 입력한 셀·팀 이름은 계정과 내 정보 관리에 사용합니다. 성도 여부, 성도 확인을 위해 선택한 또래와 인증 요청·결과는 성도 확인과 성도 대상 안내에 사용합니다. 성도 정보는 가입이나 성도 인증을 요청할 때 별도로 동의받습니다.</p>
    <h2>외부 신청 안내 링크</h2>
    <p>소식과 수련회 안내에 표시되는 관련 링크는 외부 페이지로 연결됩니다. 외부 양식에 입력한 정보와 그곳에서 처리한 신청·취소 결과를 잇다가 받아 저장하지 않습니다. 신청과 취소 방법 및 개인정보 처리 내용은 해당 페이지의 안내를 확인해 주세요.</p>
    <h2>서비스 운영과 오류 진단</h2>
    <p>서비스 장애를 확인하기 위해 Cloudflare 운영 로그에 요청 종류, 처리 시간, 응답 상태와 요청별로 생성한 식별번호(요청 ID)를 기록합니다.</p>
    <p>진단 전송을 설정한 앱과 서버는 오류를 분석하고 서비스를 개선하기 위해 Sentry(Functional Software, Inc.)를 사용합니다. 앱과 기기·운영체제 정보, 오류가 발생한 위치, 로그인 방식과 실패 여부, 요청 종류·처리 시간·응답 상태·요청 ID가 진단에 포함될 수 있습니다. 앱의 진단 정보는 Sentry의 미국 수신처로 전송됩니다. 앱과 서버에서 별도로 작성하는 진단 로그에는 계정 프로필과 양식 입력값을 포함하지 않습니다. 진단 정보는 각 서비스의 로그·오류 보관 설정에 따라 삭제됩니다. <a href="https://sentry.io/privacy/">Sentry 개인정보 처리방침</a>에서 자세한 내용을 확인할 수 있습니다.</p>
    <h2>보유 기간과 탈퇴</h2>
    <p>계정과 프로필, 동의 및 성도 인증 정보는 탈퇴할 때까지 보유합니다. 탈퇴하면 프로필과 동의 정보를 지우고 로그인 연결과 세션을 삭제합니다. 계정 삭제 처리 확인에 필요한 내부 식별값과 처리 결과는 남을 수 있습니다.</p>
    <h2>동의 거부와 권리 행사</h2>
    <p>만 14세 이상인 이용자가 잇다 계정을 만들 수 있습니다. 가입할 때 만 14세 이상임을 확인하며 생년월일은 수집하지 않습니다.</p>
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
    <p>본인 확인이 끝나면 잇다의 프로필과 로그인 연결을 삭제합니다. 외부 페이지에서 제출한 신청의 취소나 제출 정보 삭제는 해당 신청 페이지의 안내를 확인해 주세요.</p>
    <nav><a href="/privacy">개인정보 처리방침 보기</a></nav>`));
});

privacyPages.get('/support', (c) => {
  const email = contact(c.env);
  return c.html(page('잇다 고객 지원', html`
    <p>잇다 앱의 로그인, 계정 삭제, 소식 표시 또는 관련 링크가 열리지 않는 문제를 문의할 수 있습니다.</p>
    <p>행사 신청 안내는 소식이나 수련회 상세의 관련 링크에서 확인할 수 있습니다. 외부 페이지에서 신청을 제출했거나 접수 상태를 확인·취소하려면 해당 신청 페이지의 안내를 확인해 주세요.</p>
    ${email ? html`<p><a href="mailto:${email}?subject=${encodeURIComponent('잇다 앱 문의')}">${email}에 문의하기</a></p>`
    : html`<p>운영 문의 이메일을 준비 중입니다.</p>`}
    <p>오류 문의에는 사용 중인 기기와 문제를 만난 화면을 알려 주세요. 비밀번호와 인증번호는 보내지 마세요.</p>
    <nav><a href="/privacy">개인정보 처리방침</a> · <a href="/account-deletion">계정 및 개인정보 삭제 요청</a></nav>`));
});

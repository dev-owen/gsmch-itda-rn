import assert from 'node:assert/strict';
import test from 'node:test';
import { formatSignupPhoneInput, hasCompletedSignup, profilePeerGroups, requiredProfileInput, signupPhoneNumber } from '../src/domain/kakao-profile.ts';
import { postLoginDestination, profileCompletionRoute, safeLoginDestination } from '../src/services/login-destination.ts';

test('a provider nickname alone cannot complete the profile', () => {
  assert.equal(hasCompletedSignup({ name: '카카오 닉네임' }), false);
  assert.equal(hasCompletedSignup({ name: '김잇다', gender: 'other', peerGroup: '  ' }), false);
  assert.equal(hasCompletedSignup({ name: '김잇다', gender: 'other', peerGroup: '97또래' }), true);
  assert.equal(hasCompletedSignup({ name: '김잇다', gender: 'female', peerGroup: null, signupCompleted: true }), true);
  assert.equal(hasCompletedSignup({ name: '김잇다', signupCompleted: true, memberInformationConsented: false }), false);
  assert.equal(hasCompletedSignup({ name: '김잇다', signupCompleted: true, memberInformationConsented: true }), true);
});

test('signup trims names, accepts the listed peer groups and only accepts male or female', () => {
  const name = '김잇다';
  const form = { name: ` ${name.normalize('NFD')} `, gender: 'male', peerGroup: '97또래', notChurchMember: false, memberInformationConsent: true };
  assert.deepEqual(requiredProfileInput(form), { ...form, name });
  assert.throws(() => requiredProfileInput({ ...form, name: ' ' }), /이름/);
  assert.throws(() => requiredProfileInput({ ...form, gender: 'other' }), /남자 또는 여자/);
  assert.throws(() => requiredProfileInput({ ...form, peerGroup: '92또래' }), /또래/);
  assert.throws(() => requiredProfileInput({ ...form, peerGroup: '09또래' }), /또래/);
  assert.throws(() => requiredProfileInput({ ...form, memberInformationConsent: false }), /별도로 동의/);
  assert.equal(profilePeerGroups.length, 18);
  assert.equal(profilePeerGroups[0], '93또래');
  assert.deepEqual(profilePeerGroups.slice(-3), ['08또래', '사역자', '기타']);
  assert.deepEqual(requiredProfileInput({ ...form, notChurchMember: true }), {
    ...form, name, peerGroup: null, notChurchMember: true,
  });
});

test('profile completion preserves an internal return path and avoids auth route loops', () => {
  const destination = '/account/merge?requestId=example';
  assert.deepEqual(profileCompletionRoute(safeLoginDestination(destination)), {
    pathname: '/auth/complete-profile', params: { returnTo: destination },
  });
  assert.equal(safeLoginDestination('/account/delete'), '/account/delete');
  for (const path of [undefined, ['/events', '/account'], '//other.example/', '/\\other.example', '/events/../auth/complete-profile']) {
    assert.equal(safeLoginDestination(path), '/account');
  }
});

test('signup formats domestic and +82 mobile numbers without truncating invalid input', () => {
  for (const input of [' 010-2345-6789 ', '01023456789', '+82 (10) 2345-6789']) {
    assert.equal(signupPhoneNumber(input), '010-2345-6789');
    assert.equal(formatSignupPhoneInput(input), '010-2345-6789');
  }
  for (const input of [null, '010-2345', '010-ABCD-6789', '011-2345-6789', '010234567890', '+1 1234567890']) {
    assert.equal(signupPhoneNumber(input), null);
  }
  assert.equal(formatSignupPhoneInput('01023456'), '010-2345-6');
  assert.equal(formatSignupPhoneInput('010-2345-'), '010-2345');
  assert.equal(formatSignupPhoneInput('010234567890'), '010234567890');
});

test('Kakao app sign-in opens News including after profile completion', () => {
  for (const returnTo of [undefined, '/account', '/registrations', '/events/example/apply', '/retreats/nehemiah-winter/apply']) {
    const destination = postLoginDestination(returnTo, 'kakao');
    assert.equal(destination, '/events');
    assert.equal(profileCompletionRoute(destination).params.returnTo, '/events');
  }
  assert.equal(postLoginDestination('/account/delete', 'kakao'), '/account/delete');
  assert.equal(postLoginDestination('/events/example/apply', 'apple'), '/events/example/apply');
});

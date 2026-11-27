import assert from 'node:assert/strict';
import test from 'node:test';
import { hasCompletedSignup, profilePeerGroups, requiredProfileInput } from '../src/domain/kakao-profile.ts';
import { profileCompletionRoute, safeLoginDestination } from '../src/services/login-destination.ts';

test('a provider nickname alone cannot complete the profile', () => {
  assert.equal(hasCompletedSignup({ name: '카카오 닉네임' }), false);
  assert.equal(hasCompletedSignup({ name: '김잇다', gender: 'other', peerGroup: '  ' }), false);
  assert.equal(hasCompletedSignup({ name: '김잇다', gender: 'other', peerGroup: '97또래' }), true);
  assert.equal(hasCompletedSignup({ name: '김잇다', gender: 'female', peerGroup: null, signupCompleted: true }), true);
});

test('signup trims names, accepts the listed peer groups and only accepts male or female', () => {
  const name = '김잇다';
  const form = { name: ` ${name.normalize('NFD')} `, gender: 'male', peerGroup: '97또래', notChurchMember: false };
  assert.deepEqual(requiredProfileInput(form), { ...form, name });
  assert.throws(() => requiredProfileInput({ ...form, name: ' ' }), /이름/);
  assert.throws(() => requiredProfileInput({ ...form, gender: 'other' }), /남자 또는 여자/);
  assert.throws(() => requiredProfileInput({ ...form, peerGroup: '92또래' }), /또래/);
  assert.throws(() => requiredProfileInput({ ...form, peerGroup: '09또래' }), /또래/);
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

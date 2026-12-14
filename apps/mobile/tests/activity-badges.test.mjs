import assert from 'node:assert/strict';
import test from 'node:test';
import { awardActivity, emptyProgress, getActivityBadges, hasConfirmedAttendance, restoreActivityProgress } from '../src/domain/activity-badges.ts';
import { getMinistryQuizProgress, isCorrectMinistryAnswer, ministryQuizzes } from '../src/domain/ministry-quizzes.ts';

const teams = Object.keys(ministryQuizzes);
const earned = (progress, attended = false) => getActivityBadges(progress, attended).filter(badge => badge.earned).map(badge => badge.id);

test('the first visit and first news read earn separate badges once', () => {
  const visit = { kind: 'team', id: 'worship' };
  const news = { kind: 'news' };
  const started = awardActivity(emptyProgress, visit);
  assert.deepEqual(earned(started), ['ministry']);
  assert.equal(awardActivity(started, visit), started);

  const withNews = awardActivity(started, news);
  assert.deepEqual(earned(withNews), ['news', 'ministry']);
  assert.equal(awardActivity(withNews, news), withNews);

  const explored = teams.reduce((progress, id) => awardActivity(progress, { kind: 'team', id }), withNews);
  assert.deepEqual(earned(explored), ['news', 'ministry', 'explorer']);
});

test('only valid, distinct short answers unlock quiz badges', () => {
  const first = awardActivity(emptyProgress, { kind: 'ministryQuiz', id: teams[0] });
  assert.deepEqual(earned(first), ['first-answer']);
  const partial = teams.slice(1, -1).reduce((progress, id) => awardActivity(progress, { kind: 'ministryQuiz', id }), first);
  assert.deepEqual(getMinistryQuizProgress([...partial.solvedMinistryQuizzes, teams[0], 'unknown']), {
    correct: 9, total: 10, complete: false,
  });
  assert.equal(awardActivity(partial, { kind: 'ministryQuiz', id: teams[0] }), partial);
  const completed = awardActivity(partial, { kind: 'ministryQuiz', id: teams.at(-1) });
  assert.deepEqual(earned(completed), ['first-answer', 'quiz-complete']);
});

test('keyword grading accepts spacing, case, Unicode variants and listed aliases only', () => {
  for (const [id, { answer, aliases = [] }] of Object.entries(ministryQuizzes)) {
    assert.equal(isCorrectMinistryAnswer(id, answer), true);
    for (const alias of aliases) assert.equal(isCorrectMinistryAnswer(id, alias), true);
    assert.equal(isCorrectMinistryAnswer(id, ''), false);
    assert.equal(isCorrectMinistryAnswer(id, `오답 ${answer}`), false);
  }
  assert.equal(isCorrectMinistryAnswer('global-missions', 'ｍ.ｓ.ｔ.'), true);
  assert.equal(isCorrectMinistryAnswer('finance', '헌금 계수.'), true);
  assert.equal(isCorrectMinistryAnswer('worship', '방 송 팀'), true);
  assert.equal(isCorrectMinistryAnswer('worship', '자막'), false);
});

test('saved visits, news and an earned quiz completion badge survive the transition from points', () => {
  const migrated = restoreActivityProgress({ points: 25, teams: ['worship', 'unknown', 'worship'],
    newsDay: 0, churchNewsDay: 10, solvedMinistryQuizzes: [...teams, 'obsolete'] });
  assert.deepEqual(migrated.teams, ['worship']);
  assert.deepEqual(migrated.solvedMinistryQuizzes, []);
  assert.deepEqual(earned(migrated), ['news', 'ministry', 'quiz-complete']);
  const newAnswer = awardActivity(migrated, { kind: 'ministryQuiz', id: 'worship' });
  assert.deepEqual(restoreActivityProgress(JSON.parse(JSON.stringify(newAnswer))), newAnswer);
  assert.deepEqual(earned(restoreActivityProgress({ points: 25, solvedMinistryQuizzes: ['worship'] })), []);
});

test('only verified attendance at a real, non-cancelled event unlocks the attendance badge', () => {
  const confirmed = { status: 'confirmed', attendanceStatus: 'present', event: { lifecycleStatus: 'completed', isDemo: false } };
  const disqualified = [
    { ...confirmed, status: 'cancelled' },
    { ...confirmed, attendanceStatus: 'unmarked' },
    { ...confirmed, attendanceStatus: 'absent' },
    { ...confirmed, event: { ...confirmed.event, isDemo: true } },
    { ...confirmed, event: { ...confirmed.event, lifecycleStatus: 'cancelled' } },
    { ...confirmed, event: undefined },
  ];
  assert.deepEqual(earned(emptyProgress, hasConfirmedAttendance(disqualified)), []);
  assert.deepEqual(earned(emptyProgress, hasConfirmedAttendance([...disqualified, confirmed])), ['attendance']);
});

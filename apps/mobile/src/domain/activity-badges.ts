import { getMinistryQuizProgress, isMinistryQuizTeam, ministryQuizBadgeName, type MinistryTeamId } from './ministry-quizzes.ts';
import type { Registration } from './types';

export type Activity = { kind: 'team' | 'ministryQuiz'; id: MinistryTeamId } | { kind: 'news' };
export type ActivityProgress = {
  version: 2;
  teams: MinistryTeamId[];
  readNews: boolean;
  solvedMinistryQuizzes: MinistryTeamId[];
  earnedLegacyQuizBadge: boolean;
};

export const emptyProgress: ActivityProgress = {
  version: 2, teams: [], readNews: false, solvedMinistryQuizzes: [], earnedLegacyQuizBadge: false,
};

function teamIds(value: unknown) {
  return Array.isArray(value)
    ? [...new Set(value.filter((id): id is MinistryTeamId => typeof id === 'string' && isMinistryQuizTeam(id)))]
    : [];
}

export function restoreActivityProgress(value: unknown): ActivityProgress {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return emptyProgress;
  const saved = value as Record<string, unknown>;
  const teams = teamIds(saved.teams);
  const solved = teamIds(saved.solvedMinistryQuizzes);
  if (saved.version === 2) {
    return { version: 2, teams, readNews: saved.readNews === true, solvedMinistryQuizzes: solved,
      earnedLegacyQuizBadge: saved.earnedLegacyQuizBadge === true };
  }
  const readNews = [saved.newsDay, saved.churchNewsDay].some(day => typeof day === 'number' && Number.isSafeInteger(day) && day > 0);
  return { ...emptyProgress, teams, readNews, earnedLegacyQuizBadge: getMinistryQuizProgress(solved).complete };
}

export function awardActivity(progress: ActivityProgress, activity: Activity): ActivityProgress {
  if (activity.kind === 'news') return progress.readNews ? progress : { ...progress, readNews: true };
  const key = activity.kind === 'team' ? 'teams' : 'solvedMinistryQuizzes';
  return progress[key].includes(activity.id) ? progress : { ...progress, [key]: [...progress[key], activity.id] };
}

export function hasConfirmedAttendance(registrations: readonly Registration[]) {
  return registrations.some(item => item.status === 'confirmed' && item.attendanceStatus === 'present'
    && item.event && !item.event.isDemo && item.event.lifecycleStatus !== 'cancelled');
}

export function getActivityBadges(progress: ActivityProgress, attended: boolean) {
  const visited = progress.teams.length;
  const quiz = getMinistryQuizProgress(progress.solvedMinistryQuizzes);
  const explored = visited === quiz.total;
  const earnedQuizBadge = quiz.complete || progress.earnedLegacyQuizBadge;
  return [
    { id: 'attendance', name: '첫 출석', earned: attended, description: '행사 출석이 처음 확인되면 받아요.' },
    { id: 'news', name: '첫 소식 확인', earned: progress.readNews, description: '앱에서 소식 상세나 교회 공지를 처음 열면 받아요.' },
    { id: 'ministry', name: '사역 첫걸음', earned: visited > 0, description: '팀 사역 소개를 처음 보면 받아요.' },
    { id: 'explorer', name: '사역 탐험가', earned: explored,
      description: explored ? '열 팀의 소개를 모두 봤어요.' : `팀 소개를 모두 보면 받아요. (${visited}/${quiz.total})` },
    { id: 'first-answer', name: '첫 정답', earned: quiz.correct > 0, description: '팀 사역 단답형 퀴즈를 처음 맞히면 받아요.' },
    { id: 'quiz-complete', name: ministryQuizBadgeName, earned: earnedQuizBadge,
      description: earnedQuizBadge ? '열 팀의 퀴즈를 모두 맞혔어요.' : `팀 사역 퀴즈를 모두 맞히면 받아요. (${quiz.correct}/${quiz.total})` },
  ] as const;
}

export type ActivityBadgeId = ReturnType<typeof getActivityBadges>[number]['id'];

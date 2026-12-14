type MinistryQuiz = {
  question: string;
  answer: string;
  aliases?: readonly string[];
};

export const ministryQuizzes = {
  worship: {
    question: '예배팀에서 현장과 온라인 예배의 영상·자막·음향을 맡는 서브팀 이름은 무엇일까요?',
    answer: '방송팀',
    aliases: ['방송'],
  },
  discipleship: {
    question: '제자팀이 리더모임과 함께 돕는 리더십 훈련 과정의 영문 약자는 무엇일까요?',
    answer: 'LTC',
  },
  'domestic-missions': {
    question: '형제교회, 선교단체, 파송 선교사를 지원하는 국내선교팀의 서브팀 이름은 무엇일까요?',
    answer: '국내지원팀',
    aliases: ['국내지원'],
  },
  'global-missions': {
    question: '해외선교팀의 청년 해외선교훈련을 부르는 영문 약자는 무엇일까요?',
    answer: 'MST',
    aliases: ['해외선교훈련', '해외선교훈련(MST)'],
  },
  newcomers: {
    question: '새가족팀이 양육 과정을 마칠 때 진행하는 예식 이름은 무엇일까요?',
    answer: '양육수료식',
    aliases: ['수료식', '새가족 양육수료식'],
  },
  prayer: {
    question: '중보기도팀이 저녁 중보기도모임을 준비하는 요일은 언제일까요?',
    answer: '화요일',
    aliases: ['화요', '화'],
  },
  service: {
    question: '봉사팀 지역섬김팀은 어느 동의 그룹홈 아이들과 매달 활동할까요?',
    answer: '은행동',
    aliases: ['은행'],
  },
  media: {
    question: '미디어팀에서 교회 이야기를 콘텐츠로 전하는 참여자를 무엇이라고 부를까요?',
    answer: '크리에이터',
    aliases: ['creator'],
  },
  finance: {
    question: '재정팀에서 드려진 헌금의 금액을 세고 확인하는 일을 무엇이라고 할까요?',
    answer: '계수',
    aliases: ['헌금 계수', '계수하기'],
  },
  'faith-adventure': {
    question: '믿음의 모험팀에서 셀 안에서 일상의 믿음을 실천하도록 돕는 서브팀 이름은 무엇일까요?',
    answer: '데일리팀',
    aliases: ['데일리'],
  },
} satisfies Record<string, MinistryQuiz>;

export type MinistryTeamId = keyof typeof ministryQuizzes;

export const ministryQuizBadgeName = '팀 사역 퀴즈 완주';
const quizIds = Object.keys(ministryQuizzes);

export function getMinistryQuizProgress(solved: readonly string[]) {
  const correct = quizIds.filter(id => solved.includes(id)).length;
  return { correct, total: quizIds.length, complete: correct === quizIds.length };
}

export function isMinistryQuizTeam(id: string): id is MinistryTeamId {
  return Object.hasOwn(ministryQuizzes, id);
}

export function normalizeQuizKeyword(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu, '');
}

export function isCorrectMinistryAnswer(teamId: MinistryTeamId, value: string) {
  const keyword = normalizeQuizKeyword(value);
  const { answer, aliases = [] }: MinistryQuiz = ministryQuizzes[teamId];
  return [answer, ...aliases].some(accepted => normalizeQuizKeyword(accepted) === keyword);
}

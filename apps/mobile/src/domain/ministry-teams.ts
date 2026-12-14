import type { MinistryTeamId } from './ministry-quizzes';

// Team names, activities, and photos follow https://www.gshappy.co.kr/83.
export type PublishedMinistryTeam = {
  id: string;
  description: string;
  subteams: [string, string][];
  applicationUrl: string | null;
  photos: { id: string; url: string; altText: string }[];
};

export type MinistryTeam = {
  id: MinistryTeamId;
  name: string;
  photo: number;
  description: string;
  subteams: readonly (readonly [name: string, description: string])[];
  applicationUrl?: string | null;
  photos?: PublishedMinistryTeam['photos'];
};

export const ministryTeams: readonly MinistryTeam[] = [
  {
    id: 'worship', name: '예배팀', photo: require('@/assets/images/ministry/worship.jpg'),
    description: '찬양과 성찬을 준비하고, 안내와 진행, 방송으로 현장과 온라인 예배를 함께 세워요.',
    subteams: [
      ['찬양팀', '노래와 악기로 예배의 찬양을 인도해요.'],
      ['워십팀', '몸으로 표현하는 워십을 준비해요.'],
      ['진행팀', '예배 순서와 현장 진행을 맡아요.'],
      ['안내팀', '예배에 오는 지체들을 맞이하고 안내해요.'],
      ['방송팀', '현장과 온라인 예배의 영상, 자막, 음향을 맡아요.'],
      ['성찬팀', '젊은이교회 주일예배의 성찬을 준비해요.'],
    ],
  },
  {
    id: 'discipleship', name: '제자팀', photo: require('@/assets/images/ministry/discipleship.jpg'),
    description: '청년들이 일상에서 예수님의 제자로 살아가도록 젊은이교회의 신앙 훈련을 기획하고 섬겨요.',
    subteams: [
      ['제자훈련팀', '상·하반기 제자훈련을 진행하고 훈련생을 위해 기도해요.'],
      ['제자학교팀', '일상에서 그리스도인으로 살아가는 데 필요한 주제와 강의를 준비해요.'],
      ['리더훈련', '리더모임과 리더십 훈련 과정(LTC)을 돕고 중보해요.'],
    ],
  },
  {
    id: 'domestic-missions', name: '국내선교팀', photo: require('@/assets/images/ministry/domestic-missions.jpg'),
    description: '국내 이웃에게 복음을 전하고, 교회와 선교단체를 지원하며 함께 기도해요.',
    subteams: [
      ['국내지원팀', '형제교회와 선교단체, 파송 선교사를 지원해요.'],
      ['전도팀', '이웃을 직접 만나 예수님의 복음을 나눠요.'],
      ['국내중앙팀', '젊은이교회의 국내선교를 기획하고 진행해요.'],
      ['북한사역팀', '북한을 위해 기도하고 관련 사역을 준비해요.'],
    ],
  },
  {
    id: 'global-missions', name: '해외선교팀', photo: require('@/assets/images/ministry/global-missions.jpg'),
    description: '세계 여러 지역을 위해 기도하고, 청년들의 해외선교 훈련과 선교사들의 현지 사역에 함께해요.',
    subteams: [
      ['해외선교훈련(MST)팀', '청년들이 선교적 삶을 배우고 현지 사역에 참여하도록 훈련을 준비해요.'],
      ['선교사지원팀', '파송·협력 선교사의 사역을 돕고 선교지와 가정을 위해 기도해요.'],
      ['선교위원회', '선교사 파송과 지원을 검토하고 교회의 선교 협력 방향을 세워요.'],
    ],
  },
  {
    id: 'newcomers', name: '새가족팀', photo: require('@/assets/images/ministry/newcomers.jpg'),
    description: '젊은이교회에 처음 온 새가족을 환대하고, 등록부터 양육까지 공동체에 적응하도록 도와요.',
    subteams: [
      ['새가족진행팀', '새가족 등록, 양육 시작기도, 양육수료식을 준비하고 진행해요.'],
    ],
  },
  {
    id: 'prayer', name: '중보기도팀', photo: require('@/assets/images/ministry/prayer.jpg'),
    description: '개인의 삶과 가정, 교회와 나라, 세계를 위해 함께 기도하는 자리를 마련해요.',
    subteams: [
      ['화요중보기도팀', '화요일 저녁에 열리는 젊은이교회 중보기도모임을 준비해요.'],
      ['새벽기도팀', '주중 새벽기도회가 열릴 수 있도록 섬겨요.'],
    ],
  },
  {
    id: 'service', name: '봉사팀', photo: require('@/assets/images/ministry/service.jpg'),
    description: '식사와 방문, 지역 활동을 통해 이웃을 만나고 예수님의 사랑을 나눠요.',
    subteams: [
      ['주목자팀', '노숙인과 홀로 지내는 어르신에게 식사를 나누고 함께 예배드려요.'],
      ['예수마을팀', '홀로 지내는 어르신을 찾아가 교제하고 함께 예배드려요.'],
      ['지역섬김팀', '은행동 그룹홈 아이들과 매달 활동하며 아이들을 위해 기도해요.'],
    ],
  },
  {
    id: 'media', name: '미디어팀', photo: require('@/assets/images/ministry/media.jpg'),
    description: '복음과 교회의 소식을 안팎으로 전해 공동체가 서로의 이야기를 나눌 수 있도록 섬겨요.',
    subteams: [
      ['크리에이터', '크리에이터로 참여해 교회의 소식과 이야기를 콘텐츠로 전해요.'],
    ],
  },
  {
    id: 'finance', name: '재정팀', photo: require('@/assets/images/ministry/finance.jpg'),
    description: '성도들이 드린 헌금을 계수하고, 교회의 재정이 필요한 사역에 쓰이도록 섬겨요.',
    subteams: [
      ['재정간사 · 재정팀장 · 재정위원', '헌금과 재정 운영을 맡아 교회의 사역을 지원해요.'],
    ],
  },
  {
    id: 'faith-adventure', name: '믿음의 모험팀', photo: require('@/assets/images/ministry/faith-adventure.jpg'),
    description: '청년들이 일상과 세상 속에서 믿음을 실천하고, 예수님의 증인으로 살아가는 여정을 도와요.',
    subteams: [
      ['데일리팀', '셀에서 일상의 믿음 실천을 시도할 수 있도록 도와요.'],
      ['어드벤처팀', '세상에 선한 영향을 전하는 믿음의 실험을 지원해요.'],
    ],
  },
];

import { createFileRoute, Link, redirect } from '@tanstack/react-router'
import type { KeyboardEvent } from 'react'
import consentImage from '../assets/guide/dm-consent.webp'
import dmImage from '../assets/guide/dm.webp'
import joinImage from '../assets/guide/join.webp'
import createImage from '../assets/guide/create.webp'
import discordCreateImage from '../assets/guide/discord-create.webp'
import discordJoinImage from '../assets/guide/discord-join.webp'
import discordCreateMobile from '../assets/guide/discord-create-mobile.webp'
import discordJoinMobile from '../assets/guide/discord-join-mobile.webp'
import timeEntryImage from '../assets/guide/time-entry.webp'
import availabilityImage from '../assets/guide/availability.webp'
import agreeImage from '../assets/guide/agree.webp'
import calendarImage from '../assets/guide/calendar.webp'
import { AppShell } from '../components/layout/app-shell'
import { Card } from '../components/ui/card'
import { getViewer } from '../server/identity.functions'

export const Route = createFileRoute('/guide')({
  validateSearch: (search: Record<string, unknown>): { tab?: 'discord' } =>
    search.tab === 'discord' ? { tab: 'discord' } : {},
  head: () => ({ meta: [{ title: '어셈블 이용 가이드' }] }),
  loader: async ({ location }) => {
    const viewer = await getViewer()
    if (!viewer) {
      const discord = new URLSearchParams(location.searchStr).get('tab') === 'discord'
      throw redirect({ to: '/login', search: { returnTo: discord ? '/guide?tab=discord' : '/guide' } })
    }
    return viewer
  },
  component: Guide,
})

type GuideImage = {
  readonly mobile?: { readonly src: string; readonly width: number; readonly height: number }
  readonly src: string
  readonly width: number
  readonly height: number
  readonly title: string
  readonly alt: string
}

const examples = {
  discordCreate: { src: discordCreateImage, width: 491, height: 56, mobile: { src: discordCreateMobile, width: 277, height: 56 }, title: '게임 이름 입력', alt: 'Discord의 /약속 만들기 명령에서 게임 입력칸에 Portal 2를 입력한 화면' },
  discordJoin: { src: discordJoinImage, width: 469, height: 103, mobile: { src: discordJoinMobile, width: 278, height: 63 }, title: '목록에서 내 참가 버튼 찾기', alt: '나에게만 보이는 Discord 응답에 ‘참가 · 3번 Portal 2’ 버튼이 표시된 화면' },
  consent: { src: consentImage, width: 768, height: 166, title: '모집 완료 후 DM 알림 선택', alt: '모집 완료 메시지 아래에 이 서버의 DM 알림 켜기와 나중에 버튼이 표시된 화면' },
  dm: { src: dmImage, width: 768, height: 170, title: '내 설정에서 DM 알림 관리', alt: 'DM 알림이 켜진 서버의 설정에서 수신 동의를 철회하거나 테스트 DM을 보낼 수 있는 화면' },
  join: { src: joinImage, width: 636, height: 716, title: '열린 모집에 참가', alt: '모집 인원 2명 중 1명이 참가한 상태에서 ‘참가하기’ 버튼이 보이는 화면' },
  create: { src: createImage, width: 742, height: 704, title: '모집 조건 선택', alt: '모집 방식과 기간 카드 아래에서 희망 인원 범위와 필요한 플레이 시간을 고르는 화면' },
  timeEntry: { src: timeEntryImage, width: 640, height: 440, title: '칠한 시간 확인과 삭제', alt: '선택한 시간의 시작·종료 시각과 시간 조정, 이 칸만 지우기, 구간 삭제 버튼' },
  availability: { src: availabilityImage, width: 800, height: 390, title: '입력한 시간 제출', alt: '추가한 시간 아래에 ‘초안 저장’과 ‘제출하기’ 버튼이 있는 화면' },
  agree: { src: agreeImage, width: 760, height: 545, title: '참가자별 응답 확인', alt: '이 시간에 동의했습니다라는 제목 아래 방장은 동의, 다른 참가자는 미응답으로 표시된 화면' },
  calendar: { src: calendarImage, width: 680, height: 242, title: '확정된 일정 확인', alt: '캘린더 목록에 12월 17일 오후 8시부터 10시까지의 Stardew Valley 약속이 표시된 화면' },
} satisfies Record<string, GuideImage>

function GuideImages({ examples: images }: { readonly examples: readonly GuideImage[] }) {
  return <div className="guide-images">
    {images.map(({ src, width, height, title, alt, mobile }) => (
      <figure className="guide-example" key={src}>
        <figcaption>{title}</figcaption>
        <a href={src} target="_blank" rel="noreferrer" aria-label={`${title} 원본 보기 (새 탭)`}>
          <picture>
            {mobile && <source media="(max-width: 600px)" srcSet={mobile.src} width={mobile.width} height={mobile.height} />}
            <img src={src} width={width} height={height} alt={alt} loading="lazy" decoding="async" />
          </picture>
        </a>
      </figure>
    ))}
  </div>
}

function DiscordRecruitmentGuide() {
  return <Card className="stack-small guide-discord" aria-labelledby="guide-discord">
    <h2 className="section-title" id="guide-discord">Discord로 모집·참가하기</h2>
    <p>서버의 어셈블 지정 채널에서 시작합니다. 처음 사용하는 서버라면 <code>/어셈블 가입</code>을 먼저 실행합니다.</p>
    <h3>방장 · 모집 만들기</h3>
    <p>채널 입력창에 <code>/약속</code>을 입력하고 <code>/약속 만들기</code>를 고릅니다. 게임 이름을 입력한 뒤 검색 결과에서 선택합니다. 둘이 Portal 2를 두 시간 할 계획이라면 방장을 포함해 ‘최소인원’과 ‘최대인원’에 각각 <strong>2</strong>, ‘소요시간’에 <strong>2</strong>를 입력합니다.</p>
    <GuideImages examples={[examples.discordCreate]} />
    <p>플레이할 기간은 ‘모집기간’에서 고릅니다. 비워 두면 일정 미정으로 시작합니다. 초대한 멤버끼리 하려면 ‘모집방식’에서 ‘초대 모집’을 고릅니다. 전송하면 내 화면에 생성 확인이 뜨고 지정 채널에는 모집 카드가 게시됩니다.</p>
    <h3>참가자 · 모집 찾아 참가하기</h3>
    <p><code>/약속 목록</code>을 실행합니다. 나에게만 보이는 목록에서 원하는 게임과 번호를 확인하고, 같은 번호의 ‘참가’ 버튼을 누릅니다. ‘모집에 참가했습니다.’가 뜨면 완료입니다.</p>
    <GuideImages examples={[examples.discordJoin]} />
    <p>초대 모집은 초대받은 회원만 참가할 수 있습니다. 버튼이 만료되면 <code>/약속 목록</code>을 다시 실행합니다. 공개 카드의 ‘모집 보기’를 누르면 웹 상세에서 참가할 수도 있습니다.</p>
    <p>참가한 약속은 <code>/약속 내일정</code>에서 확인합니다. 방장은 <code>/약속 마감</code>으로 마감할 모집을 고를 수 있습니다. 이 가이드는 <code>/약속 도움말</code>에서 다시 열 수 있습니다.</p>
  </Card>
}

function ScheduleFlow() {
  return <Card className="guide-flow" aria-labelledby="guide-flow-title">
    <h2 className="section-title" id="guide-flow-title">모집부터 일정 확정까지</h2>
    <ol className="guide-flow-track" role="list">
      <li className="guide-flow-node"><span>방장과 참가자</span><strong>모집 만들기 · 참가</strong></li>
      <li className="guide-flow-node"><span>참가자 전원</span><strong>가능한 시간 제출</strong></li>
      <li className="guide-flow-node"><span>방장</span><strong>겹치는 시간 제안</strong></li>
      <li>
        <ul className="guide-flow-outcomes" aria-label="제안에 대한 응답" role="list">
          <li><span>전원 동의</span><strong>일정 확정</strong></li>
          <li><span>한 명이라도 거절</span><Link to="/guide" hash="guide-availability" preload={false}>가능한 시간 다시 제출</Link></li>
        </ul>
      </li>
    </ol>
  </Card>
}

const questions = [
  {
    question: '초대 링크 없이 어셈블에 가입할 수 있습니까?',
    answer: <>Discord 모집 카드에서 ‘모집 보기’를 누르고 ‘Discord로 계속하기’를 선택합니다. 해당 서버의 멤버라면 처음 방문해도 가입과 로그인이 한 번에 끝납니다. 모집 참가는 별도로 선택합니다. 모집 링크가 없다면 지정 채널에서 <code>/어셈블 가입</code>을 실행합니다. 본인에게만 보이는 ‘어셈블 가입하기’를 누르고 10분 안에 같은 Discord 계정으로 로그인하면 해당 서버의 일반 회원이 됩니다.</>,
  },
  {
    question: '서버 채널에 올라온 공용 링크로 어떻게 가입합니까?',
    answer: '링크를 열고 해당 Discord 서버의 계정으로 로그인합니다. 가입 후 DM 수신에 동의하고 테스트 DM을 보내면, 받은 메시지에서 수신을 확인할 수 있습니다. DM 설정은 나중에 해도 됩니다.',
  },
  {
    question: '초대 링크를 받았습니다. 어떻게 참가합니까?',
    answer: '초대를 받은 Discord 계정으로 로그인합니다. 모집 초대 링크는 가입 후 해당 모집으로 연결됩니다. 모집 상세에서 참가를 완료합니다.',
  },
  {
    question: 'Discord에서 플레이 기간은 어떻게 입력합니까?',
    discordOnly: true,
    answer: '‘모집기간’에 12/9를 입력하면 ‘하루’와 ‘해당 주’가 표시됩니다. 특정 날짜에만 플레이하려면 ‘하루’를 선택합니다. 오늘·내일·다음 주·다음 달도 고를 수 있습니다. 비워 두면 일정 미정으로 시작합니다. 입력 오류가 뜨면 15분 안에 수정 버튼을 눌러 해당 항목만 고칠 수 있습니다.',
  },
  {
    question: '모두 함께할 수 있는 시간이 없으면 어떻게 합니까?',
    answer: '전원이 시간을 제출했는데 플레이 시간만큼 겹치는 구간이 없다면 방장이 다른 주나 달을 정할 수 있습니다. 새 기간이 정해지면 모두 가능한 시간을 다시 제출합니다.',
  },
  {
    question: '제안받은 시간에 게임을 할 수 없습니다.',
    answer: '일정 동의 화면에서 ‘거절하고 재조율’을 누르거나 Discord DM에서 ‘거절’을 선택합니다. 그러면 모두 가능한 시간을 다시 제출하고 방장이 새 시간을 제안합니다.',
  },
  {
    question: '응답 기한을 놓쳤습니다.',
    answer: '미응답으로 남으면 방장에게 연장을 요청합니다. 시간 입력과 일정 동의의 기본 기한은 각각 24시간이며, 일정 동의는 약속 시작 전까지 가능합니다.',
  },
  {
    question: '참가를 취소하면 빈자리는 어떻게 됩니까?',
    answer: '참가를 취소하면 방장에게 알림이 갑니다. 방장이 원하면 모집을 다시 열 수 있습니다. 이미 시간이 확정됐다면 새로 참가하는 친구만 그 시간에 동의하면 됩니다.',
  },
  {
    question: '방장이 빠져야 하면 어떻게 합니까?',
    answer: '모집 상세에서 다른 참가자에게 방장을 넘겨 주십시오. 상대가 방장을 맡겠다고 수락하면 내 참가를 취소할 수 있습니다. 넘겨줄 사람이 없다면 약속 전체를 취소할 수 있습니다.',
  },
]

function GuideAside({ discord = false }: { readonly discord?: boolean }) {
  return (
    <div className="stack">
      <Card className="stack-small" aria-labelledby="guide-alerts">
        <h2 className="section-title" id="guide-alerts">Discord DM 알림</h2>
        <p>첫 모집을 만들거나 참가한 뒤 ‘이 서버의 DM 알림 켜기’를 선택하면 시간 입력 요청과 일정 제안을 DM으로 받습니다. 내 설정에서 서버별로 알림을 켜거나 끄고 테스트 DM을 보낼 수 있습니다.</p>
        <GuideImages examples={[examples.consent, examples.dm]} />
        <Link className="guide-link" to="/settings">DM 수신 설정</Link>
      </Card>
      <Card className="guide-faq">
        <h2 className="section-title">자주 묻는 질문</h2>
        {questions.filter(item => discord || !item.discordOnly).map(({ question, answer }) => (
          <details key={question}>
            <summary>{question}</summary>
            <p>{answer}</p>
          </details>
        ))}
      </Card>
    </div>
  )
}

function WebGuide() {
  return <div className="stack">
    <ScheduleFlow />
    <div className="guide-layout">
      <ol className="guide-steps" role="list" aria-label="약속을 잡는 순서">
        <li><Card className="stack-small">
          <h2 className="section-title">모집에 참가하거나 만들기</h2>
          <p>웹에서 참가하려면 열린 모집에서 게임과 플레이 기간을 확인하고 ‘참가하기’를 누릅니다.</p>
          <p>직접 만들 때는 게임을 고르고 모집 방식과 플레이 기간을 선택합니다. 하루만 플레이하려면 ‘일 단위’를 눌러 날짜를 고릅니다. 희망 인원은 방장을 포함해 2~20명 사이에서 두 손잡이로 정합니다. 플레이 시간은 다섯 가지 중 하나를 선택합니다.</p>
          <GuideImages examples={[examples.join, examples.create]} />
          <p>자유 모집은 서버 회원 누구나 참가할 수 있습니다. 초대 모집은 모든 회원이 볼 수 있고 초대받은 회원만 참가합니다. 방장은 모집 상세의 ‘친구 초대하기’에서 프로필 사진을 보고 여러 명을 고를 수 있습니다. ‘서버에서 찾기’를 열면 최대 10명이 먼저 보이고, 이름이나 Discord ID를 입력하면 결과가 바뀝니다. DM을 받을 수 없는 멤버에게는 초대 링크를 직접 전달합니다.</p>
          <p>모집 중에는 방장이 상세의 ‘모집 수정’에서 게임과 모집 조건을 바꿀 수 있습니다. 새 모집은 게임 표지, 모집 설명, 플레이 기간·시간, 참가 인원과 함께 서버의 지정 Discord 채널에 게시됩니다. 정원이 차면 모집이 마감됩니다. 방장이 먼저 마감할 수도 있습니다. 기간을 미정으로 두었다면 마감 후 플레이 기간을 선택합니다.</p>
          <div className="guide-links">
            <Link className="guide-link" to="/parties">열린 모집 보기</Link>
            <Link className="guide-link" to="/parties/new">모집 만들기</Link>
          </div>
        </Card></li>
        <li><Card className="stack-small">
          <h2 className="section-title" id="guide-availability">가능한 시간 제출하기</h2>
          <p>모집이 마감되고 기간이 정해지면 ‘내 약속’이나 모집 상세에서 시간 입력을 엽니다. 방장도 함께 제출합니다.</p>
          <p>시간표에서 가능한 구간을 드래그합니다. 한 칸은 한국 시간 기준 30분입니다. 여러 날을 한 번에 칠할 수 있고, 칠한 칸을 누르면 구간을 조정하거나 삭제할 수 있습니다. 모바일에서는 밀어서 스크롤하고, 칸을 길게 누른 채 드래그해 칠합니다. 자정을 넘겨 칠하려면 같은 열의 ‘다음 날 새벽’까지 드래그합니다.</p>
          <p>플레이 시간만큼 연속으로 가능한 구간을 표시한 뒤 ‘제출하기’를 누릅니다. 가능한 날이 없으면 선택을 모두 지우고 ‘시간 없음으로 제출하기’를 선택합니다.</p>
          <GuideImages examples={[examples.timeEntry, examples.availability]} />
          <p>서버 채널에 응답 현황판이 있으면 누가 제출했는지 확인하고 시간 입력 화면을 열 수 있습니다.</p>
        </Card></li>
        <li><Card className="stack-small">
          <h2 className="section-title">일정에 응답하고 확정 시간 확인하기</h2>
          <p>모두 제출하면 방장이 전원 공통 시간표에서 시작 칸을 고릅니다. 종료 시각을 확인하고 ‘일정 제안’을 누르면 방장의 동의도 함께 기록됩니다.</p>
          <p>참가자는 일정 동의 화면에서 응답합니다. ‘참가자 응답’에서 다른 멤버의 응답도 확인할 수 있습니다. 모두 동의하면 캘린더에 일정이 표시됩니다. DM 알림을 켠 경우 약속 하루 전과 1시간 전에 알림을 받습니다.</p>
          <GuideImages examples={[examples.agree, examples.calendar]} />
          <Link className="guide-link" to="/calendar">캘린더 보기</Link>
        </Card></li>
      </ol>
      <GuideAside />
    </div>
  </div>
}

function DiscordGuide() {
  return <div className="guide-layout">
    <div className="stack">
      <DiscordRecruitmentGuide />
      <Card className="stack-small">
        <h2 className="section-title">모집 마감 후 시간 맞추기</h2>
        <p>가능한 시간은 웹 시간표에 입력합니다. Discord의 시간 입력 요청에서 링크를 열거나, 웹의 ‘내 약속’에서 모집을 선택합니다. 참가자가 모두 제출하면 방장이 웹에서 공통 시간을 골라 제안합니다.</p>
        <Link to="/guide" search={{}} hash="guide-availability" className="guide-link">웹 시간표 입력 방법</Link>
        <p>일정 제안 DM을 받으면 ‘동의’ 또는 ‘거절’을 누릅니다. 모두 동의하면 일정이 확정됩니다. DM 알림을 꺼 둔 경우에도 웹에서 응답할 수 있습니다.</p>
      </Card>
    </div>
    <GuideAside discord />
  </div>
}

const guideTabs = [{ key: 'web', label: '웹' }, { key: 'discord', label: 'Discord' }] as const

function handleTabKey(event: KeyboardEvent<HTMLAnchorElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  if (event.key === ' ') {
    event.preventDefault()
    event.currentTarget.click()
    return
  }
  const tabs = event.currentTarget.parentElement?.querySelectorAll<HTMLAnchorElement>('[role="tab"]')
  if (!tabs?.length) return
  const current = Array.from(tabs).indexOf(event.currentTarget)
  const index = { ArrowRight: (current + 1) % tabs.length, ArrowLeft: (current + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key]
  if (index === undefined) return
  event.preventDefault()
  tabs[index]?.focus()
  tabs[index]?.click()
}

function Guide() {
  const viewer = Route.useLoaderData()
  const selected = Route.useSearch().tab === 'discord' ? 'discord' : 'web'
  return <AppShell viewer={viewer}>
    <main className="page stack guide-page">
      <h1 className="page-title">어셈블 이용 가이드</h1>
      <div className="guide-tabs" role="tablist" aria-label="이용 환경">
        {guideTabs.map(({ key, label }) => (
          <Link key={key} to="/guide" search={key === 'discord' ? { tab: 'discord' } : {}}
            activeOptions={{ exact: true }} resetScroll={false} role="tab" id={`guide-tab-${key}`} aria-controls={`guide-panel-${key}`}
            aria-selected={key === selected} tabIndex={key === selected ? 0 : -1} onKeyDown={handleTabKey}>
            {label}
          </Link>
        ))}
      </div>
      {guideTabs.map(({ key }) => <div key={key} role="tabpanel" id={`guide-panel-${key}`}
        aria-labelledby={`guide-tab-${key}`} hidden={key !== selected} tabIndex={0}>
        {key === selected && (key === 'web' ? <WebGuide /> : <DiscordGuide />)}
      </div>)}
    </main>
  </AppShell>
}

import { createFileRoute, Link, redirect } from '@tanstack/react-router'
import consentImage from '../assets/guide/dm-consent.webp'
import dmImage from '../assets/guide/dm.webp'
import joinImage from '../assets/guide/join.webp'
import createImage from '../assets/guide/create.webp'
import timeEntryImage from '../assets/guide/time-entry.webp'
import availabilityImage from '../assets/guide/availability.webp'
import agreeImage from '../assets/guide/agree.webp'
import calendarImage from '../assets/guide/calendar.webp'
import { AppShell } from '../components/layout/app-shell'
import { Card } from '../components/ui/card'
import { getViewer } from '../server/identity.functions'

export const Route = createFileRoute('/guide')({
  head: () => ({ meta: [{ title: '어셈블 이용 가이드' }] }),
  loader: async () => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/guide' } })
    return viewer
  },
  component: Guide,
})

type GuideImage = {
  readonly src: string
  readonly width: number
  readonly height: number
  readonly title: string
  readonly alt: string
}

const examples = {
  consent: { src: consentImage, width: 768, height: 166, title: '모집 완료 후 DM 알림 선택', alt: '모집 완료 메시지 아래에 이 서버의 DM 알림 켜기와 나중에 버튼이 표시된 화면' },
  dm: { src: dmImage, width: 768, height: 170, title: '내 설정에서 DM 알림 관리', alt: 'DM 알림이 켜진 서버의 설정에서 수신 동의를 철회하거나 테스트 DM을 보낼 수 있는 화면' },
  join: { src: joinImage, width: 636, height: 716, title: '열린 모집에 참가', alt: '모집 인원 2명 중 1명이 참가한 상태에서 ‘참가하기’ 버튼이 보이는 화면' },
  create: { src: createImage, width: 636, height: 756, title: '모집 방식과 기간 선택', alt: '자유 모집과 초대 모집 중 하나를 고르고 기간을 미정·주·월 단위로 정하는 화면' },
  timeEntry: { src: timeEntryImage, width: 640, height: 440, title: '칠한 시간 확인과 삭제', alt: '선택한 시간의 시작·종료 시각과 시간 조정, 이 칸만 지우기, 구간 삭제 버튼' },
  availability: { src: availabilityImage, width: 800, height: 390, title: '입력한 시간 제출', alt: '추가한 시간 아래에 ‘초안 저장’과 ‘제출하기’ 버튼이 있는 화면' },
  agree: { src: agreeImage, width: 760, height: 545, title: '참가자별 응답 확인', alt: '이 시간에 동의했습니다라는 제목 아래 방장은 동의, 다른 참가자는 미응답으로 표시된 화면' },
  calendar: { src: calendarImage, width: 680, height: 242, title: '확정된 일정 확인', alt: '캘린더 목록에 12월 17일 오후 8시부터 10시까지의 Stardew Valley 약속이 표시된 화면' },
} satisfies Record<string, GuideImage>

function GuideImages({ examples: images }: { readonly examples: readonly GuideImage[] }) {
  return <div className="guide-images">
    {images.map(({ src, width, height, title, alt }) => (
      <figure className="guide-example" key={src}>
        <figcaption>{title}</figcaption>
        <a href={src} target="_blank" rel="noreferrer" aria-label={`${title} 원본 보기 (새 탭)`}>
          <img src={src} width={width} height={height} alt={alt} loading="lazy" decoding="async" />
        </a>
      </figure>
    ))}
  </div>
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
    question: 'Discord에서 플레이 기간을 고르거나 잘못된 입력을 고치려면 어떻게 합니까?',
    answer: '모집기간에서 이번 주, 다음 주, 이번 달, 다음 달을 선택하거나 12/9처럼 날짜를 입력하십시오. 날짜가 속한 주의 월요일부터 일요일까지가 플레이 기간입니다. 비워 두면 일정 미정으로 모집합니다. 오류 메시지의 수정 버튼을 15분 안에 누르면 선택한 게임과 나머지 입력을 유지한 채 고칠 수 있습니다.',
  },
  {
    question: '모두 함께할 수 있는 시간이 없으면 어떻게 합니까?',
    answer: '전원이 시간을 제출했는데 플레이 시간만큼 겹치는 구간이 없다면 방장이 다른 주나 달을 정할 수 있습니다. 새 기간이 정해지면 모두 가능한 시간을 다시 제출합니다.',
  },
  {
    question: '제안받은 시간에 게임을 할 수 없습니다.',
    answer: '웹에서 ‘거절하고 재조율’을 누르거나 Discord DM에서 ‘거절’을 선택하십시오. 한 명이라도 거절하면 참가자들이 가능한 시간을 다시 제출하고 방장이 새 시간을 제안합니다.',
  },
  {
    question: '응답 기한을 놓쳤습니다.',
    answer: '시간 입력과 일정 동의 기한은 각각 기본 24시간입니다. 동의 기한은 약속 시작 시각을 넘길 수 없습니다. 기한이 지나면 미응답으로 남습니다. 방장에게 연장을 요청하십시오. 방장은 기한을 연장하거나 모집을 취소할 수 있습니다.',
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

function Guide() {
  const viewer = Route.useLoaderData()
  return (
    <AppShell viewer={viewer}>
      <main className="page stack guide-page">
        <header className="stack-small">
          <h1 className="page-title">어셈블 이용 가이드</h1>
          <p className="support-text">하고 싶은 게임을 골라 가능한 시간을 맞춥니다. Discord 명령 채널에서 <code>/약속 도움말</code>을 입력하면 이 가이드를 다시 열 수 있습니다.</p>
          <p className="support-text">다른 서버에서 사용하려면 <a href="/install">서버에 어셈블 추가</a>에서 설치를 시작합니다. 서버마다 회원과 모집 목록을 따로 관리합니다.</p>
        </header>
        <ScheduleFlow />
        <div className="guide-layout">
          <ol className="guide-steps" role="list" aria-label="약속을 잡는 순서">
            <li><Card className="stack-small">
              <h2 className="section-title">Discord DM 받을 준비하기</h2>
              <p>처음 이용한다면 관리자의 가입 초대나 모집 방장이 보낸 내 계정 전용 링크를 열고 Discord로 로그인합니다. 방장에게 받은 링크는 가입 후 해당 모집으로 연결됩니다. 첫 모집을 만들거나 참가한 뒤 이 서버의 DM 알림을 켤 수 있습니다. 나중에 받으려면 내 약속이나 설정에서 켜십시오. 테스트 DM은 메시지가 도착하는지 확인하고 싶을 때 보낼 수 있습니다.</p>
              <GuideImages examples={[examples.consent, examples.dm]} />
              <Link className="guide-link" to="/settings">DM 수신 설정</Link>
            </Card></li>
            <li><Card className="stack-small">
              <h2 className="section-title">모집에 참가하거나 직접 모집하기</h2>
              <p>친구가 연 모집에서 게임과 플레이 시간을 보고 참가하십시오. 자리는 선착순입니다. Discord 명령 채널에서도 <code>/약속 목록</code>으로 모집을 찾을 수 있습니다.</p>
              <p>직접 모집하려면 Steam 게임, 최소·최대 인원, 연속 플레이 시간을 정하십시오. 웹과 Discord 모두 시간 단위로 입력합니다. 예를 들어 2는 2시간입니다. 방장도 인원에 포함됩니다. 기간은 주나 달로 고르거나 미정으로 둘 수 있습니다.</p>
              <GuideImages examples={[examples.join, examples.create]} />
              <p>자유 모집에는 서버 회원이 참가할 수 있습니다. 초대 모집도 모든 회원이 볼 수 있고, 방장이 초대한 친구만 참가할 수 있습니다. 방장은 모집 상세에서 Discord 서버 멤버를 찾습니다. DM 알림을 켠 친구에게는 봇이 초대를 보내고, 다른 친구에게는 방장이 링크를 전달합니다. 초대를 받은 친구가 모집 링크를 열고 참가하면 자리가 찹니다.</p>
              <p>정원이 차면 모집이 자동으로 마감됩니다. 희망 최소 인원을 못 채워도 방장이 먼저 마감할 수 있습니다. 날짜를 미정으로 두고 모집을 마감했다면 방장이 주나 달을 정한 뒤에 시간을 입력합니다.</p>
              <div className="guide-links">
                <Link className="guide-link" to="/">열린 모집 보기</Link>
                <Link className="guide-link" to="/parties/new">모집 만들기</Link>
              </div>
            </Card></li>
            <li><Card className="stack-small">
              <h2 className="section-title" id="guide-availability">가능한 시간 제출하기</h2>
              <p>모집이 마감되고 기간이 정해지면 방장을 포함한 모두에게 DM이 옵니다. DM이나 모집 홈에서 시간 입력 화면을 엽니다. 그 기간 안에서 가능한 시간을 한국 시간 기준 30분 단위로 표시해 제출하십시오.</p>
              <p>PC 시간표는 정오부터 자정까지 열립니다. 여러 날의 같은 시간대를 드래그해 한 번에 칠할 수 있습니다. 금요일 23시부터 토요일 1시까지 가능하면 ‘저녁 18시 – 다음 날 06시’ 보기에서 금요일 열의 ‘다음 날 새벽’까지 이어서 칠하십시오. 선택한 칸에서 드래그하면 그 구간을 지울 수 있습니다. 칠한 칸을 누르면 시작·종료 시각을 확인하고 구간을 조정하거나 삭제할 수 있습니다.</p>
              <p>1시간 게임이라면 적어도 한 번은 1시간 연속으로 플레이할 수 있어야 합니다. 따로 떨어진 30분씩 두 구간으로는 부족합니다. 가능한 시간이 없다면 모든 구간을 지우고 ‘가능한 시간 없음’으로 제출하십시오.</p>
              <GuideImages examples={[examples.timeEntry, examples.availability]} />
              <p>채널에 응답 현황이 올라오면 거기서도 시간 입력을 열 수 있습니다. 채널에는 누가 제출했는지만 보입니다.</p>
            </Card></li>
            <li><Card className="stack-small">
              <h2 className="section-title">제안에 동의하고 캘린더에서 확인하기</h2>
              <p>모두 시간을 제출하면 전원 공통 시간표가 열립니다. 방장은 원하는 시작 칸을 누르고 종료 시각을 확인한 뒤 ‘일정 제안’을 누릅니다. 제안과 함께 방장의 동의가 기록됩니다. 일정 동의 화면의 ‘참가자 응답’에서 누가 동의했고 누가 아직 응답하지 않았는지 확인할 수 있습니다. 다른 참가자 모두가 웹이나 Discord DM에서 동의하면 일정이 확정됩니다.</p>
              <p>확정 시간은 회원용 캘린더에서 볼 수 있습니다. 알림은 약속 하루 전과 1시간 전에 DM으로 옵니다. 약속을 확정할 때 이미 알림 시각이 지났다면 그 알림은 건너뜁니다.</p>
              <GuideImages examples={[examples.agree, examples.calendar]} />
              <Link className="guide-link" to="/calendar">캘린더 보기</Link>
            </Card></li>
          </ol>
          <Card className="guide-faq">
            <h2 className="section-title">자주 묻는 질문</h2>
            {questions.map(({ question, answer }) => (
              <details key={question}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </Card>
        </div>
      </main>
    </AppShell>
  )
}

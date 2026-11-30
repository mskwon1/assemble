import { createFileRoute, Link, redirect } from '@tanstack/react-router'
import { AppShell } from '../components/layout/app-shell'
import { Card } from '../components/ui/card'
import { getViewer } from '../server/identity.functions'

export const Route = createFileRoute('/guide')({
  head: () => ({ meta: [{ title: '게임 약속 이용 가이드' }] }),
  loader: async () => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/guide' } })
    return viewer
  },
  component: Guide,
})

const questions = [
  {
    question: '모두 함께할 수 있는 시간이 없으면 어떻게 하나요?',
    answer: '전원이 시간을 제출했는데 플레이 시간만큼 겹치는 구간이 없다면 방장이 다른 주나 달을 정할 수 있어요. 새 기간이 정해지면 모두 가능한 시간을 다시 제출해요.',
  },
  {
    question: '제안받은 시간에 게임을 할 수 없어요.',
    answer: '웹에서 ‘거절하고 재조율’을 누르거나 Discord DM에서 ‘어려워요’를 선택하세요. 한 명이라도 거절하면 참가자들이 가능한 시간을 다시 제출하고 방장이 새 시간을 제안해요.',
  },
  {
    question: '응답 기한을 놓쳤어요.',
    answer: '시간 입력과 일정 동의 기한은 각각 기본 24시간이에요. 동의 기한은 약속 시작 시각을 넘길 수 없어요. 기한이 지나면 미응답으로 남아요. 방장에게 연장을 요청하세요. 방장은 기한을 연장하거나 모집을 취소할 수 있어요.',
  },
  {
    question: '참가를 취소하면 빈자리는 어떻게 되나요?',
    answer: '참가를 취소하면 방장에게 알림이 가요. 방장이 원하면 모집을 다시 열 수 있어요. 이미 시간이 확정됐다면 새로 참가하는 친구만 그 시간에 동의하면 돼요.',
  },
  {
    question: '방장이 빠져야 하면 어떻게 하나요?',
    answer: '모집 상세에서 다른 참가자에게 방장을 넘겨 주세요. 상대가 방장을 맡겠다고 수락하면 내 참가를 취소할 수 있어요. 넘겨줄 사람이 없다면 약속 전체를 취소할 수 있어요.',
  },
]

function Guide() {
  const viewer = Route.useLoaderData()
  return (
    <AppShell viewer={viewer}>
      <main className="page stack guide-page">
        <header className="stack-small">
          <h1 className="page-title">게임 약속 이용 가이드</h1>
          <p className="support-text">하고 싶은 게임을 골라 가능한 시간을 맞춰요. 모두 동의하면 약속이 확정돼요.</p>
        </header>
        <div className="guide-layout">
          <ol className="guide-steps" role="list" aria-label="약속을 잡는 순서">
            <li><Card className="stack-small">
              <h2 className="section-title">Discord DM 받을 준비하기</h2>
              <p>처음 이용한다면 관리자의 가입 초대나 모집 방장이 보낸 내 계정 전용 링크를 열고 Discord로 로그인해요. 방장에게 받은 링크는 가입 후 해당 모집으로 연결돼요. 모집을 만들거나 참가하려면 내 설정에서 DM 수신에 동의하고 테스트 DM을 보내세요. 받은 링크를 열어 ‘수신 확인 완료’를 누르면 준비가 끝나요.</p>
              <Link className="guide-link" to="/settings">DM 수신 설정</Link>
            </Card></li>
            <li><Card className="stack-small">
              <h2 className="section-title">모집에 참가하거나 직접 모집하기</h2>
              <p>친구가 연 모집에서 게임과 플레이 시간을 보고 참가하세요. 자리는 선착순이에요. Discord 명령 채널에서도 <code>/약속 목록</code>으로 모집을 찾을 수 있어요.</p>
              <p>직접 모집하려면 Steam 게임, 최소·최대 인원, 연속 플레이 시간을 정하세요. 방장도 인원에 포함돼요. 기간은 주나 달로 고르거나 미정으로 둘 수 있어요.</p>
              <p>자유 모집에는 수신 준비를 마친 회원이 참가할 수 있어요. 초대 모집도 모든 회원이 볼 수 있고, 방장이 초대한 친구만 참가할 수 있어요. 방장은 모집 상세에서 Discord 서버 멤버를 찾아요. DM 수신을 확인한 친구에게는 봇이 초대를 보내고, 다른 친구에게는 방장이 링크를 전달해요. 초대를 받은 친구가 모집 링크를 열고 참가하면 자리가 차요.</p>
              <p>정원이 차면 모집이 자동으로 마감돼요. 희망 최소 인원을 못 채워도 방장이 먼저 마감할 수 있어요. 날짜를 미정으로 두고 모집을 마감했다면 방장이 주나 달을 정한 뒤에 시간을 입력해요.</p>
              <div className="guide-links">
                <Link className="guide-link" to="/">열린 모집 보기</Link>
                <Link className="guide-link" to="/parties/new">모집 만들기</Link>
              </div>
            </Card></li>
            <li><Card className="stack-small">
              <h2 className="section-title">가능한 시간 제출하기</h2>
              <p>모집이 마감되고 기간이 정해지면 방장을 포함한 모두에게 DM이 와요. DM이나 모집 홈에서 시간 입력 화면을 열어요. 그 기간 안에서 가능한 시간을 한국 시간 기준 30분 단위로 표시해 제출하세요.</p>
              <p>60분 게임이라면 적어도 한 번은 60분 연속으로 플레이할 수 있어야 해요. 따로 떨어진 30분씩 두 구간으로는 부족해요. 가능한 시간이 없다면 모든 구간을 지우고 ‘가능한 시간 없음’으로 제출하세요.</p>
              <p>채널에 응답 현황이 올라오면 거기서도 시간 입력을 열 수 있어요. 채널에는 누가 제출했는지만 보여요.</p>
            </Card></li>
            <li><Card className="stack-small">
              <h2 className="section-title">제안에 동의하고 캘린더에서 확인하기</h2>
              <p>모두 시간을 제출하면 방장이 겹치는 구간에서 시작 시간을 제안해요. 방장은 따로 동의 버튼을 누를 필요가 없어요. 다른 참가자 모두가 웹이나 Discord DM에서 동의하면 일정이 확정돼요.</p>
              <p>확정 시간은 회원용 캘린더에서 볼 수 있어요. 알림은 약속 하루 전과 1시간 전에 DM으로 와요. 약속을 확정할 때 이미 알림 시각이 지났다면 그 알림은 건너뛰어요.</p>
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

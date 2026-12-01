import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { Avatar } from '../components/ui/avatar'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card, CardHeader } from '../components/ui/card'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog'
import { Field, FieldGroup } from '../components/ui/field'

export const Route = createFileRoute('/ui')({ component: UiReview })

function UiReview() {
  // This deliberately remains public: it is a data-free component accessibility gallery,
  // not a product screen, and has no viewer, invitation, or service data to disclose.
  const [name, setName] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [emptyDialogOpen, setEmptyDialogOpen] = useState(false)
  const [failedAvatarSource, setFailedAvatarSource] = useState('/missing-profile-image.png')
  const [hydrated, setHydrated] = useState(false)
  const dialogTriggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => setHydrated(true), [])

  return (
    <main className="page stack" data-ui-ready={hydrated ? 'true' : 'false'}>
      <header className="stack-small">
        <p className="eyebrow">내부 검토 화면</p>
        <h1 className="page-title">공통 UI 상태</h1>
        <p className="support-text">인증·회원 데이터를 사용하지 않는 T02 검토용 화면입니다.</p>
      </header>

      <section aria-labelledby="controls-title" className="stack-small">
        <h2 className="section-title" id="controls-title">버튼과 입력</h2>
        <Card>
          <FieldGroup>
            <Field id="review-name" label="표시 이름" onChange={(event) => setName(event.target.value)} placeholder="친구에게 보일 이름" value={name} />
            <Field
              aria-describedby="review-extra-description"
              aria-invalid={false}
              className="review-input"
              error="형식을 다시 확인하십시오."
              id="review-error"
              label="오류 상태"
              readOnly
              value="잘못된 값"
            />
            <p className="support-text" id="review-extra-description">추가 안내도 오류 설명과 함께 읽습니다.</p>
            <div className="stack-small">
              <Button>저장</Button>
              <Button disabled>제출 중</Button>
              <Button variant="secondary">보조 행동</Button>
              <Button variant="destructive">취소</Button>
            </div>
          </FieldGroup>
        </Card>
      </section>

      <section aria-labelledby="states-title" className="stack-small">
        <h2 className="section-title" id="states-title">상태</h2>
        <div className="stack-small">
          <Card className="state-panel state-panel-loading">
            <span className="skeleton" />
            <span className="skeleton" style={{ width: '65%' }} />
            <p aria-live="polite" className="support-text">모집을 불러오는 중입니다.</p>
          </Card>
          <Card className="state-panel">
            <Badge>빈 결과</Badge>
            <p>표시할 모집이 없습니다.</p>
          </Card>
          <Card className="state-panel state-panel-error" role="alert">
            <Badge tone="error">오류</Badge>
            <p>정보를 가져오지 못했습니다. 다시 시도하십시오.</p>
            <Button compact variant="secondary">다시 시도</Button>
          </Card>
        </div>
      </section>

      <section aria-labelledby="profile-title" className="stack-small">
        <h2 className="section-title" id="profile-title">상태 라벨과 프로필</h2>
        <Card>
          <div style={{ alignItems: 'center', display: 'flex', gap: '12px' }}>
            <Avatar name="게임 친구" />
            <div className="stack-small">
              <strong>게임 친구</strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <Badge tone="success">일정 확정</Badge>
                <Badge tone="warning">응답 대기</Badge>
              </div>
            </div>
          </div>
          <div style={{ alignItems: 'center', display: 'flex', gap: '12px', marginTop: '12px' }}>
            <Avatar name="이미지 실패" src={failedAvatarSource} />
            <div className="stack-small">
              <p className="support-text">프로필 이미지를 불러오지 못하면 이름 이니셜로 표시합니다.</p>
              <Button compact onClick={() => setFailedAvatarSource('/missing-profile-image-retry.png')} variant="secondary">다른 이미지 주소로 다시 시도</Button>
            </div>
          </div>
        </Card>
      </section>

      <section aria-labelledby="dialog-title" className="stack-small">
        <h2 className="section-title" id="dialog-title">대화상자</h2>
        <Button onClick={() => setDialogOpen(true)} ref={dialogTriggerRef}>확인 대화상자 열기</Button>
        <Dialog
          onOpenChange={(open) => {
            setDialogOpen(open)
            if (!open) dialogTriggerRef.current?.focus()
          }}
          open={dialogOpen}
        >
          <DialogContent>
            <DialogTitle className="section-title">일정을 확인하시겠습니까?</DialogTitle>
            <DialogDescription className="support-text">확인 전에는 일정이 변경되지 않습니다.</DialogDescription>
            <div className="dialog-actions">
              <DialogClose className="button button-secondary">닫기</DialogClose>
              <DialogClose className="button button-primary">확인</DialogClose>
            </div>
          </DialogContent>
        </Dialog>
        <Button onClick={() => setEmptyDialogOpen(true)} variant="secondary">정보 대화상자 열기</Button>
        <Dialog onOpenChange={setEmptyDialogOpen} open={emptyDialogOpen}>
          <DialogContent>
            <DialogTitle className="section-title">알림</DialogTitle>
            <DialogDescription className="support-text">읽을 정보만 있는 대화상자입니다.</DialogDescription>
          </DialogContent>
        </Dialog>
      </section>

      <Card>
        <CardHeader>
          <h2 className="section-title">집중 입력 셸</h2>
          <p className="support-text">하단 탐색과 행동 영역이 겹치지 않는 화면을 확인합니다.</p>
        </CardHeader>
        <Link className="button button-secondary" to="/focus-demo">시간 입력 화면 보기</Link>
      </Card>
    </main>
  )
}

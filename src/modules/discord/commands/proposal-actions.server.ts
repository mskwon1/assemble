import type { InteractionCommand, InteractionReceipt, InteractionRegistry, InteractionStatusRegistry } from '../interactions.server.js'
import { EventError } from '../../events/internal/command.server.js'
import { answerProposal, getProposalWith, ProposalResponseExpiredError } from '../../events/proposals.js'

export const proposalActionPurposes = ['proposal.agree.v1', 'proposal.reject.v1'] as const
type ProposalActionPurpose = typeof proposalActionPurposes[number]

type ProposalPayload = Readonly<{ v: 1; eventId: string; proposalId: string; participationId: string; deliveryGeneration: number }>

function payload(value: unknown): ProposalPayload | undefined {
  if (!value || typeof value !== 'object') return undefined
  const candidate = value as Record<string, unknown>
  const deliveryGeneration = candidate.deliveryGeneration
  if (candidate.v !== 1 || typeof candidate.eventId !== 'string' || typeof candidate.proposalId !== 'string' || typeof candidate.participationId !== 'string' || typeof deliveryGeneration !== 'number' || !Number.isSafeInteger(deliveryGeneration) || deliveryGeneration < 1) return undefined
  return { v: 1, eventId: candidate.eventId, proposalId: candidate.proposalId, participationId: candidate.participationId, deliveryGeneration }
}

function purpose(value: string | null): ProposalActionPurpose | undefined {
  return proposalActionPurposes.find((item) => item === value)
}

function webLink(value: ProposalPayload): string | undefined {
  const raw = process.env.BETTER_AUTH_URL
  if (!raw) return undefined
  try {
    const origin = new URL(raw)
    if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password) return undefined
    return new URL(`/parties/${encodeURIComponent(value.eventId)}/proposals/${encodeURIComponent(value.proposalId)}`, origin.origin).toString()
  } catch { return undefined }
}

function ended(value: ProposalPayload): InteractionReceipt {
  return { version: 1, content: ['이전 제안에는 이 버튼으로 응답할 수 없습니다.', webLink(value) ?? '웹에서 최신 상태를 확인하십시오.'].join('\n') }
}

function expired(value: ProposalPayload): InteractionReceipt {
  return { version: 1, content: ['이 버튼의 응답 기한이 지났습니다. 웹에서 최신 제안을 확인하십시오.', webLink(value) ?? ''].filter(Boolean).join('\n') }
}

async function fresh(command: InteractionCommand): Promise<InteractionReceipt> {
  const value = payload(command.payload); const selected = purpose(command.bindingPurpose)
  if (!value || !selected) return { version: 1, content: '이 버튼은 더 이상 사용할 수 없습니다.', bindingTransition: { activateBindingIds: [], retireSource: false } }
  await command.client.query('SAVEPOINT discord_business')
  try {
    await answerProposal({ commandId: command.commandId, eventId: value.eventId, proposalId: value.proposalId, participationId: value.participationId, answer: selected === 'proposal.agree.v1' ? 'agree' : 'reject', expectedDeliveryGeneration: value.deliveryGeneration }, { actorMemberId: command.actorMemberId, client: command.client })
    await command.client.query('RELEASE SAVEPOINT discord_business')
  } catch (error) {
    await command.client.query('ROLLBACK TO SAVEPOINT discord_business')
    await command.client.query('RELEASE SAVEPOINT discord_business')
    if (!(error instanceof EventError)) throw error
    if (error instanceof ProposalResponseExpiredError) return { ...expired(value), bindingTransition: { activateBindingIds: [], retireSource: false } }
    return { version: 1, content: ['요청을 처리할 수 없습니다. 최신 상태를 확인하십시오.', webLink(value) ?? ''].filter(Boolean).join('\n'), bindingTransition: { activateBindingIds: [], retireSource: false } }
  }
  return { version: 1, content: ['처리했습니다.', webLink(value) ?? ''].filter(Boolean).join('\n'), bindingTransition: { activateBindingIds: [], retireSource: true } }
}

async function status(command: InteractionCommand): Promise<InteractionReceipt> {
  const value = payload(command.payload)
  if (!value || !purpose(command.bindingPurpose)) return { version: 1, content: '이 버튼은 더 이상 사용할 수 없습니다.' }
  const preference = await command.client.query<{ readonly generation: number }>('SELECT generation FROM discord_delivery_preferences WHERE member_id=$1 AND consent_at IS NOT NULL', [command.actorMemberId])
  if (preference.rows[0]?.generation !== value.deliveryGeneration) return ended(value)
  const current = await getProposalWith(command.client, command.actorMemberId, { eventId: value.eventId, proposalId: value.proposalId })
  if (!current || current.status !== 'current' || current.participationId !== value.participationId) return ended(value)
  const mine = current.participants.find((participant) => participant.participationId === value.participationId)
  if (current.phase === 'final') return { version: 1, content: ['약속 시간이 확정되었습니다.', webLink(value) ?? ''].filter(Boolean).join('\n') }
  if (mine?.answer === 'agree') return { version: 1, content: ['이미 동의했습니다. 시간을 바꾸거나 다시 조율하려면 웹에서 진행하십시오.', webLink(value) ?? ''].filter(Boolean).join('\n') }
  if (mine?.answer === 'reject') return { version: 1, content: ['참여하기 어렵다고 응답했습니다. 웹에서 최신 조율 상태를 확인하십시오.', webLink(value) ?? ''].filter(Boolean).join('\n') }
  return expired(value)
}

export const proposalActionRegistry: InteractionRegistry = new Map(proposalActionPurposes.map((item) => [item, fresh] as const))
export const proposalStatusRegistry: InteractionStatusRegistry = new Map(proposalActionPurposes.map((item) => [item, status] as const))

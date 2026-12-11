import { discordMembershipRequiredCode } from './enrollment'

const messages = {
  access_denied: 'Discord에서 로그인을 취소했습니다. 계속하려면 다시 로그인해 주세요.',
  state_mismatch: '로그인 시간이 지났거나 로그인한 브라우저가 달라졌습니다. 처음 열었던 링크에서 같은 브라우저로 다시 시작해 주세요.',
  invalid_issuer: 'Discord에서 돌아온 로그인 요청을 확인할 수 없습니다. 처음 열었던 링크에서 다시 시작해 주세요.',
  unable_to_create_session: '인증을 마쳤지만 어셈블 로그인 상태를 저장하지 못했습니다. 다시 시도해도 계속되면 서버 관리자에게 문의해 주세요.',
  auth_signup_required: 'Discord 인증을 마쳤습니다. 이 계정으로 어셈블에 가입하려면 모집 링크나 초대 링크를 열어 주세요.',
  auth_inactive_member: 'Discord 인증을 마쳤지만 어셈블 회원 자격이 비활성 상태입니다. 서버 관리자에게 활성화를 요청해 주세요.',
  auth_party_unavailable: '이 모집은 삭제되었거나 더 이상 열 수 없습니다. Discord에서 최신 모집 링크를 확인해 주세요.',
  auth_invite_unavailable: '초대 기한이 지났거나 더 이상 사용할 수 없는 링크입니다. 새 초대 링크를 요청해 주세요.',
  auth_invite_account_mismatch: '초대받은 Discord 계정과 로그인한 계정이 다릅니다. 초대받은 계정으로 전환한 뒤 다시 시도해 주세요.',
  auth_discord_lookup_failed: 'Discord 인증을 마쳤지만 지금은 서버 멤버 여부를 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.',
  [discordMembershipRequiredCode]: '이 계정은 해당 Discord 서버의 멤버가 아닙니다. 해당 Discord 서버에 먼저 가입하거나 서버에 가입한 계정으로 다시 시도해 주세요.',
  validation_failed: 'Discord 인증 후 어셈블에서 계정을 확인하지 못했습니다. 다시 시도해도 계속되면 서버 관리자에게 문의해 주세요.',
  internal_server_error: '어셈블에서 로그인 요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.',
}

// Only display our own copy. Provider text and URL parameters are untrusted.
export function loginErrorCode(value: unknown): string | undefined {
  const codes = Array.isArray(value) ? value : [value]
  const known = Object.keys(messages).find(code => codes.includes(code))
  if (!known && codes.some(code => ['state_invalid', 'state_not_found', 'invalid_code'].includes(code))) return 'state_mismatch'
  return known ?? (codes.some(code => typeof code === 'string' && code) ? 'oauth' : undefined)
}

export function loginFeedback(error: string, enrollment?: string) {
  if (error === 'auth_invite_account_mismatch' && enrollment === 'self') {
    return '가입 명령을 실행한 계정과 로그인한 계정이 다릅니다. /어셈블 가입을 실행한 Discord 계정으로 다시 시도해 주세요.'
  }
  if (error === 'auth_invite_unavailable' && enrollment === 'self') {
    return '이 가입 링크는 만료되었거나 이미 사용했습니다. 서버에서 /어셈블 가입을 다시 실행해 주세요.'
  }
  if (error === 'auth_invite_unavailable' && enrollment === 'recruitment') {
    return '이 모집 초대는 더 이상 사용할 수 없습니다. 모집이 마감되었는지 방장에게 확인해 주세요.'
  }
  if (Object.hasOwn(messages, error)) return messages[error as keyof typeof messages]
  return 'Discord 로그인이 취소되었거나 완료되지 않았습니다. 다시 시도하십시오.'
}

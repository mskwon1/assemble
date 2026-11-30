export const workspaceHeader = 'x-hanpanhaja-workspace'
export const workspaceCookie = 'hanpanhaja_workspace'

export function workspaceNumber(value: string | undefined | null): number | undefined {
  if (!value || !/^[1-9]\d{0,9}$/.test(value)) return undefined
  const id = Number(value)
  return id <= 2_147_483_647 ? id : undefined
}

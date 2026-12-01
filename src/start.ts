import { createCsrfMiddleware, createMiddleware, createStart } from '@tanstack/react-start'
import { workspaceHeader } from './lib/workspace.js'

const workspace = createMiddleware({ type: 'function' }).client(async ({ next }) => {
  // Another tab can change the preference cookie while this page is still open.
  const id = typeof document === 'undefined' ? undefined : document.querySelector<HTMLElement>('[data-workspace-id]')?.dataset.workspaceId
  return next(id ? { headers: { [workspaceHeader]: id } } : {})
})

const csrf = createCsrfMiddleware({ filter: context => context.handlerType === 'serverFn' })
export const startInstance = createStart(() => ({ requestMiddleware: [csrf], functionMiddleware: [workspace] }))

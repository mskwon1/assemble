import { createCsrfMiddleware, createMiddleware, createStart } from '@tanstack/react-start'
import { workspaceHeader } from './lib/workspace.js'

const workspace = createMiddleware({ type: 'function' }).client(async ({ next }) => {
  // Another tab can change the preference cookie while this page is still open.
  const id = typeof document === 'undefined' ? undefined : document.querySelector<HTMLElement>('[data-workspace-id]')?.dataset.workspaceId
  return next(id ? { headers: { [workspaceHeader]: id } } : {})
}).server(async ({ next, serverFnMeta }) => {
  const { identifyFunction, recordRequestCause } = await import('./observability/request.server.js')
  identifyFunction(serverFnMeta.name)
  try { return await next() }
  catch (error) {
    if (!(error instanceof Response && error.status < 400)) recordRequestCause(error)
    throw error
  }
})

const csrf = createCsrfMiddleware({ filter: context => context.handlerType === 'serverFn' })
export const startInstance = createStart(() => ({ requestMiddleware: [csrf], functionMiddleware: [workspace] }))

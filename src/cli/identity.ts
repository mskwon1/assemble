import { createInvitation, listActiveMembers, promoteAdministrator } from '../modules/identity/service.js'

import { workspaceNumber } from '../lib/workspace.js'

const [command, scope, argument] = process.argv.slice(2)

async function main(): Promise<void> {
  const workspaceId = workspaceNumber(scope)
  if (!workspaceId) throw new Error('Specify the numeric workspace ID after the identity command.')
  if (command === 'bootstrap-invite') {
    const invitation = await createInvitation({ bootstrap: true, workspaceId })
    process.stdout.write(`${invitation.token}\n`)
    return
  }
  if (command === 'list-members') {
    const members = await listActiveMembers(workspaceId)
    for (const member of members) process.stdout.write(`${member.discordSubject}\t${member.displayName}\t${member.role}\n`)
    return
  }
  if (command === 'promote' && argument) {
    await promoteAdministrator(argument, workspaceId)
    process.stdout.write('Administrator promoted.\n')
    return
  }
  throw new Error('Usage: identity <bootstrap-invite|list-members|promote> WORKSPACE_ID [DISCORD_SUBJECT]')
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'Identity command failed.'}\n`)
  process.exitCode = 1
})

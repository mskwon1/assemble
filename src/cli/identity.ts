import { createInvitation, listActiveMembers, promoteAdministrator } from '../modules/identity/service.js'

const [command, argument] = process.argv.slice(2)

async function main(): Promise<void> {
  if (command === 'bootstrap-invite') {
    const invitation = await createInvitation({ bootstrap: true })
    process.stdout.write(`${invitation.token}\n`)
    return
  }
  if (command === 'list-members') {
    const members = await listActiveMembers()
    for (const member of members) process.stdout.write(`${member.discordSubject}\t${member.displayName}\t${member.role}\n`)
    return
  }
  if (command === 'promote' && argument) {
    await promoteAdministrator(argument)
    process.stdout.write('Administrator promoted.\n')
    return
  }
  throw new Error('Usage: identity <bootstrap-invite|list-members|promote DISCORD_SUBJECT>')
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'Identity command failed.'}\n`)
  process.exitCode = 1
})

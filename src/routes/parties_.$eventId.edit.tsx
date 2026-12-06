import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { RecruitmentForm } from '../components/parties/recruitment-form'
import { kstPeriodDefaults } from '../components/parties/party-date'
import { getRecruitmentEvent } from '../server/events.functions'
import { getViewer } from '../server/identity.functions'

export const Route = createFileRoute('/parties_/$eventId/edit')({
  preloadStaleTime: 0,
  loader: {
    staleReloadMode: 'blocking',
    handler: async ({ params }) => {
      const viewer = await getViewer()
      if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/parties/' + params.eventId + '/edit' } })
      const result = await getRecruitmentEvent({ data: { eventId: params.eventId } })
      if (!result.ok) throw new Error(result.message)
      const party = result.value
      if (!party) throw notFound()
      if (viewer.id !== party.host.id || party.recruitmentStatus !== 'open' || party.phase !== 'uncoordinated') {
        throw redirect({ to: '/parties/$eventId', params })
      }
      return { viewer, editing: party, defaults: kstPeriodDefaults(new Date()) }
    },
  },
  component: EditParty,
})

function EditParty() {
  const data = Route.useLoaderData()
  return <RecruitmentForm key={data.editing.id + data.viewer.id} {...data} />
}

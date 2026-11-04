# T07a backend findings

## Public handoff contract

- Commands are exported from `src/modules/events/service.ts`: `createEvent`, `joinEvent`, `leaveEvent`, `closeEvent`, and `cancelEvent`.
- Every command takes an authenticated `actorMemberId` and may receive the caller's `PoolClient`, so a Discord inbox worker can include its receipt and the business change in one transaction.
- Create accepts a local Steam app ID, KST week/month period, minimum/capacity, 30-minute duration, and an ASCII command ID. The command result is `{ eventId, phase, recruitmentStatus }`.
- Queries return only event, game, participant, and action-state DTOs: `listEvents`, `listMyEvents`, and `getEventDetail`. They do not return session, Discord subject, consent, or outbox data.

## Boundaries kept

- T07a introduces only `uncoordinated`, `availability`, and `cancelled` behavior.
- Delivery handlers resolve current database state in the worker; commands enqueue rows but never call Discord HTTP.
- Web server functions, routes, settings, and UI remain for T07b.

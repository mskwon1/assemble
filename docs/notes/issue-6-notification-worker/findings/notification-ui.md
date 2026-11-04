# Notification UI findings

- The settings loader must retrieve the active viewer's recent outbox failure through an authenticated server function; the browser route must not import notification or `pg` modules.
- The outbox service returns only a safe failure code and timestamp. The screen maps codes to Korean guidance and never renders the code, payload, Discord subject, or job identifier.
- A recent delivery failure is independent of the Discord readiness preference. A member may remain `ready` while seeing the separate failure card.
- Browser proof is in `tests/e2e/notifications.spec.ts`: signed real-PostgreSQL fixtures verify own-member filtering, private-field absence, anonymous redirect, and a 390px viewport without horizontal overflow.

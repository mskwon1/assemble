# Notification implementation findings

## Confirmed implementation evidence

- The outbox is inserted through a caller-provided `PoolClient`; it does not create a transaction or pool and uses `(kind, semantic_key, recipient_key)` uniqueness.
- The production notification registry is empty. Worker-only tests and future product features must inject or register their own supported handler.
- The worker claims due work with `FOR UPDATE SKIP LOCKED`, stores a sixty-second lease, resolves readiness in a short transaction, and performs Discord HTTP only after that transaction commits.
- The delivery nonce is a 25-character prefix of the specified hash and uses Discord's `enforce_nonce` request flag.

## Initial implementation constraints (historical)

- The new CLI currently provides `notifications reset-provider`; a supported-kind requeue command should be added together with the first production notification kind, because T06 deliberately has no production kind to requeue.
- The T04 direct confirmation flow still uses its existing client directly. Its provider-control persistence needs a follow-up integration before the shared-control claim can be considered fully demonstrated.

These were initial implementation gaps. The final source adds `requeue` with kind/current-recipient/readiness/expiry/cycle checks, and T04 now calls the shared provider-control gate and failure recorder. The production registry remains intentionally empty. Final independent execution evidence is recorded in `../VERIFICATION.md`.

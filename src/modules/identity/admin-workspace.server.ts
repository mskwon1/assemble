import type { PoolClient } from 'pg'

export async function adminWorkspace(client: PoolClient, actor: string): Promise<number> {
  const row = await client.query<{ workspaceId: number }>(`SELECT m.workspace_id AS "workspaceId" FROM members m
    WHERE m.id=$1 AND m.status='active' AND m.role='admin' FOR SHARE OF m`, [actor])
  if (!row.rowCount) throw new Error('An active administrator is required.')
  return row.rows[0]!.workspaceId
}

import { and, eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhAdmin } from '@/db/schema'
import { STATUS_NORMAL } from '@/lib/admin/constants'

const STATUS_OPEN = 0 // is_lock=0 未冻结

// 对齐 AdminController::getAdminSelectList → { admin_id: nickname }
export async function getAdminSelectList(): Promise<Record<string, string>> {
  const rows = await db
    .select({ adminId: mhAdmin.adminId, nickname: mhAdmin.nickname })
    .from(mhAdmin)
    .where(and(eq(mhAdmin.isLock, STATUS_OPEN), eq(mhAdmin.status, STATUS_NORMAL)))

  const list: Record<string, string> = {}
  for (const r of rows) {
    list[String(r.adminId)] = r.nickname ?? ''
  }
  return list
}

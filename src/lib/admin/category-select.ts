import { and, asc, desc, eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhCategory } from '@/db/schema'

const STATUS_NORMAL = 0

// 对齐 CategoryModel::getSelectList → array_column(name → category_id)
export async function getCategorySelectMap(pid: number): Promise<Record<string, number>> {
  const rows = await db
    .select({
      categoryId: mhCategory.categoryId,
      name: mhCategory.name,
    })
    .from(mhCategory)
    .where(and(eq(mhCategory.pid, pid), eq(mhCategory.status, STATUS_NORMAL)))
    .orderBy(desc(mhCategory.weigh), asc(mhCategory.categoryId))

  const map: Record<string, number> = {}
  for (const row of rows) {
    map[row.name] = row.categoryId
  }
  return map
}

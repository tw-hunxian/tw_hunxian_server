import { and, desc, eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhCategory } from '@/db/schema'
import { getFullPath, getSourceDomainName } from '@/lib/client/format'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/global/categoryList — 1:1 迁移自 GlobalController::categoryList
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const pid = Number(params.get('pid'))

  if (!Number.isInteger(pid) || pid < 1) return fail('玩法分類參數錯誤')

  const rows = await db
    .select({
      category_id: mhCategory.categoryId,
      name: mhCategory.name,
      icon: mhCategory.icon,
    })
    .from(mhCategory)
    // 与旧库 CategoryModel::getCategoryListByPid 一致：按玩法编号精确筛选
    .where(and(eq(mhCategory.pid, pid), eq(mhCategory.status, 0)))
    .orderBy(desc(mhCategory.weigh), desc(mhCategory.categoryId))

  const domain = await getSourceDomainName()
  return ok(rows.map(item => ({ ...item, icon: getFullPath(item.icon, domain) })))
}

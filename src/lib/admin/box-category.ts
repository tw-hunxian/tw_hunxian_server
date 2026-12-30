import { and, count, desc, eq, like, ne } from 'drizzle-orm'
import { db } from '@/db'
import {
  mhBoundless,
  mhCasing,
  mhCategory,
  mhGoldenkey,
  mhKing,
  mhLimited,
  mhStages,
  mhTouch,
} from '@/db/schema'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { formatTs } from '@/lib/admin/roll-shared'

export class BoxCategoryAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BoxCategoryAdminError'
  }
}

const STATUS_NORMAL = 0
const STATUS_DELETE = 1

// 对齐 CategoryModel::getList
export async function getCategoryList(pid: number, page: number, limit: number, name: string) {
  const p = page > 0 ? page : 1
  const l = limit > 0 ? limit : 20
  const offset = (p - 1) * l
  const nameTrim = name.trim()

  const where = nameTrim
    ? and(eq(mhCategory.pid, pid), eq(mhCategory.status, STATUS_NORMAL), like(mhCategory.name, `%${nameTrim}%`))
    : and(eq(mhCategory.pid, pid), eq(mhCategory.status, STATUS_NORMAL))

  const [totalRow] = await db.select({ total: count() }).from(mhCategory).where(where)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select({
      categoryId: mhCategory.categoryId,
      name: mhCategory.name,
      weigh: mhCategory.weigh,
      icon: mhCategory.icon,
      createTime: mhCategory.createTime,
      updateTime: mhCategory.updateTime,
    })
    .from(mhCategory)
    .where(where)
    .orderBy(desc(mhCategory.weigh))
    .limit(l)
    .offset(offset)

  const list = rows.map((r) => ({
    category_id: r.categoryId,
    name: r.name,
    weigh: r.weigh,
    icon_str: r.icon,
    create_time: r.createTime ? formatTs(r.createTime) : null,
    update_time: r.updateTime ? formatTs(r.updateTime) : null,
  }))

  return { total, page: p, limit: l, list }
}

// 对齐 CategoryController::addCategory
export async function addCategory(input: {
  pid: number
  name: string
  status?: number
  weigh?: number
  icon_str?: string
}) {
  const name = input.name.trim()
  const [exists] = await db
    .select({ id: mhCategory.categoryId })
    .from(mhCategory)
    .where(and(
      eq(mhCategory.name, name),
      eq(mhCategory.status, STATUS_NORMAL),
      eq(mhCategory.pid, input.pid),
    ))
    .limit(1)
  if (exists) throw new BoxCategoryAdminError('分类名称已经存在')

  const now = getHongKongNow()
  await db.insert(mhCategory).values({
    pid: input.pid,
    name,
    status: input.status ?? STATUS_NORMAL,
    weigh: input.weigh ?? 0,
    icon: input.icon_str ?? '',
    createTime: now,
    updateTime: now,
  })
}

// 对齐 CategoryController::updateCategory
export async function updateCategory(input: {
  category_id: number
  pid: number
  name: string
  weigh: number
  icon_str?: string
}) {
  const [first] = await db
    .select()
    .from(mhCategory)
    .where(eq(mhCategory.categoryId, input.category_id))
    .limit(1)
  if (!first) throw new BoxCategoryAdminError('数据未找到')

  const name = input.name.trim()
  const iconStr = (input.icon_str ?? '').trim()
  const [dup] = await db
    .select({ id: mhCategory.categoryId })
    .from(mhCategory)
    .where(and(
      eq(mhCategory.name, name),
      ne(mhCategory.categoryId, first.categoryId),
      eq(mhCategory.status, STATUS_NORMAL),
      eq(mhCategory.pid, input.pid),
    ))
    .limit(1)
  if (dup) throw new BoxCategoryAdminError('分类名称已经存在')

  await db
    .update(mhCategory)
    .set({
      name,
      weigh: input.weigh,
      icon: iconStr || first.icon, // 空串保留原 icon
      updateTime: getHongKongNow(),
    })
    .where(eq(mhCategory.categoryId, input.category_id))
}

// 对齐 CategoryController::getPidModel — pid 1~7 对应各玩法表
async function categoryHasBox(pid: number, categoryId: number): Promise<boolean> {
  switch (pid) {
    case 1: {
      const [r] = await db.select({ id: mhBoundless.boundlessId }).from(mhBoundless)
        .where(and(eq(mhBoundless.categoryId, categoryId), eq(mhBoundless.status, STATUS_NORMAL))).limit(1)
      return !!r
    }
    case 2: {
      const [r] = await db.select({ id: mhLimited.limitedId }).from(mhLimited)
        .where(and(eq(mhLimited.categoryId, categoryId), eq(mhLimited.status, STATUS_NORMAL))).limit(1)
      return !!r
    }
    case 3: {
      const [r] = await db.select({ id: mhStages.stagesId }).from(mhStages)
        .where(and(eq(mhStages.categoryId, categoryId), eq(mhStages.status, STATUS_NORMAL))).limit(1)
      return !!r
    }
    case 4: {
      const [r] = await db.select({ id: mhCasing.casingId }).from(mhCasing)
        .where(and(eq(mhCasing.categoryId, categoryId), eq(mhCasing.status, STATUS_NORMAL))).limit(1)
      return !!r
    }
    case 5: {
      const [r] = await db.select({ id: mhGoldenkey.goldenkeyId }).from(mhGoldenkey)
        .where(and(eq(mhGoldenkey.categoryId, categoryId), eq(mhGoldenkey.status, STATUS_NORMAL))).limit(1)
      return !!r
    }
    case 6: {
      const [r] = await db.select({ id: mhKing.kingId }).from(mhKing)
        .where(and(eq(mhKing.categoryId, categoryId), eq(mhKing.status, STATUS_NORMAL))).limit(1)
      return !!r
    }
    case 7: {
      const [r] = await db.select({ id: mhTouch.touchId }).from(mhTouch)
        .where(and(eq(mhTouch.categoryId, categoryId), eq(mhTouch.status, STATUS_NORMAL))).limit(1)
      return !!r
    }
    default:
      return true // 未知 pid 禁止删
  }
}

// 对齐 CategoryController::deleteCategory
export async function delCategory(categoryId: number) {
  const [first] = await db
    .select()
    .from(mhCategory)
    .where(eq(mhCategory.categoryId, categoryId))
    .limit(1)
  if (!first) throw new BoxCategoryAdminError('数据未找到')
  if (first.status === STATUS_DELETE) throw new BoxCategoryAdminError('数据已删除')

  if (await categoryHasBox(first.pid, first.categoryId)) {
    throw new BoxCategoryAdminError('该分类下有关联盲盒')
  }

  await db
    .update(mhCategory)
    .set({ status: STATUS_DELETE, updateTime: getHongKongNow() })
    .where(eq(mhCategory.categoryId, categoryId))
}

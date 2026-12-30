import { and, count, desc, eq, like, ne } from 'drizzle-orm'
import { db } from '@/db'
import { mhGoods, mhGoodsCategory } from '@/db/schema'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { formatTs } from '@/lib/admin/roll-shared'

export class GoodsCategoryAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GoodsCategoryAdminError'
  }
}

const STATUS_NORMAL = 0
const STATUS_DELETE = 1

// 对齐 GoodsCategoryModel::getList
export async function getGoodsCategoryList(page: number, limit: number, name: string) {
  const p = page > 0 ? page : 1
  const l = limit > 0 ? limit : 20
  const offset = (p - 1) * l
  const nameTrim = name.trim()

  const where = nameTrim
    ? and(eq(mhGoodsCategory.status, STATUS_NORMAL), like(mhGoodsCategory.name, `%${nameTrim}%`))
    : eq(mhGoodsCategory.status, STATUS_NORMAL)

  const [totalRow] = await db.select({ total: count() }).from(mhGoodsCategory).where(where)
  const total = Number(totalRow?.total ?? 0)

  const rows = await db
    .select()
    .from(mhGoodsCategory)
    .where(where)
    .orderBy(desc(mhGoodsCategory.weigh))
    .limit(l)
    .offset(offset)

  const list = rows.map((r) => ({
    goods_category_id: r.goodsCategoryId,
    name: r.name,
    weigh: r.weigh,
    status: r.status,
    create_time: r.createTime ? formatTs(r.createTime) : null,
    update_time: r.updateTime ? formatTs(r.updateTime) : null,
  }))

  return { total, page: p, limit: l, list }
}

// 对齐 GoodsCategoryController::addGoodsCategory
export async function addGoodsCategory(input: { name: string, status?: number, weigh?: number }) {
  const name = input.name.trim()
  const [exists] = await db
    .select({ id: mhGoodsCategory.goodsCategoryId })
    .from(mhGoodsCategory)
    .where(and(eq(mhGoodsCategory.name, name), eq(mhGoodsCategory.status, STATUS_NORMAL)))
    .limit(1)
  if (exists) throw new GoodsCategoryAdminError('分类名称已经存在')

  const now = getHongKongNow()
  await db.insert(mhGoodsCategory).values({
    name,
    status: input.status ?? STATUS_NORMAL,
    weigh: input.weigh ?? 0,
    createTime: now,
    updateTime: now,
  })
}

// 对齐 GoodsCategoryController::updateGoodsCategory
export async function editGoodsCategory(input: {
  goods_category_id: number
  name: string
  status: number
  weigh: number
}) {
  const [first] = await db
    .select()
    .from(mhGoodsCategory)
    .where(eq(mhGoodsCategory.goodsCategoryId, input.goods_category_id))
    .limit(1)
  if (!first) throw new GoodsCategoryAdminError('数据未找到')

  const name = input.name.trim()
  const [dup] = await db
    .select({ id: mhGoodsCategory.goodsCategoryId })
    .from(mhGoodsCategory)
    .where(and(
      eq(mhGoodsCategory.name, name),
      eq(mhGoodsCategory.status, STATUS_NORMAL),
      ne(mhGoodsCategory.goodsCategoryId, first.goodsCategoryId),
    ))
    .limit(1)
  if (dup) throw new GoodsCategoryAdminError('分类名称已经存在')

  await db
    .update(mhGoodsCategory)
    .set({
      name,
      status: input.status,
      weigh: input.weigh,
      updateTime: getHongKongNow(),
    })
    .where(eq(mhGoodsCategory.goodsCategoryId, input.goods_category_id))
}

// 对齐 GoodsCategoryController::deleteGoodsCategory
export async function delGoodsCategory(goodsCategoryId: number) {
  const [first] = await db
    .select()
    .from(mhGoodsCategory)
    .where(eq(mhGoodsCategory.goodsCategoryId, goodsCategoryId))
    .limit(1)
  if (!first) throw new GoodsCategoryAdminError('数据未找到')

  const [goods] = await db
    .select({ id: mhGoods.goodsId })
    .from(mhGoods)
    .where(and(eq(mhGoods.goodsCategoryId, goodsCategoryId), eq(mhGoods.status, STATUS_NORMAL)))
    .limit(1)
  if (goods) throw new GoodsCategoryAdminError('该分类有关联商品正在使用')

  await db
    .update(mhGoodsCategory)
    .set({ status: STATUS_DELETE, updateTime: getHongKongNow() })
    .where(eq(mhGoodsCategory.goodsCategoryId, goodsCategoryId))
}

import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { getRecordsGoodsBoxOpenGoods } from '@/lib/admin/goods-box-open'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const goodsId = Number(searchParams.get('goods_id'))
  const sourceId = Number(searchParams.get('source_id'))
  if (!Number.isInteger(goodsId) || goodsId < 1) return fail('商品ID不能为空')
  if (![7, 10, 19, 21, 22, 24].includes(sourceId)) return fail('来源参数错误')

  const uidRaw = searchParams.get('uid')
  const uid = uidRaw ? Number(uidRaw) : 0
  const adminIdRaw = searchParams.get('admin_id')
  const adminId = adminIdRaw ? Number(adminIdRaw) : 0
  const numRaw = searchParams.get('num')
  const num = numRaw ? Number(numRaw) : 0
  const extendIdRaw = searchParams.get('extend_id')
  const extendId = extendIdRaw ? Number(extendIdRaw) : 0

  const result = await getRecordsGoodsBoxOpenGoods({
    goodsId,
    sourceId,
    extendId,
    uid,
    startDate: searchParams.get('start_date') || '',
    endDate: searchParams.get('end_date') || '',
    adminId,
    num,
    createTime: searchParams.get('create_time') || '',
  })
  if (!result.ok) return fail(result.msg)
  return ok(result.data)
}

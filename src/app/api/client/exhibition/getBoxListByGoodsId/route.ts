import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhUser } from '@/db/schema'
import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { ExhibitionError, getBoxListByGoodsId } from '@/lib/client/exhibition'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

const ALLOWED_SOURCE = [3, 4, 6, 7, 9, 10, 11]
const ALLOWED_CHANNELS = [0, 1, 2, 4, 8, 16, 32, 63]

// GET /api/client/exhibition/getBoxListByGoodsId
export async function GET(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  const sp = new URL(request.url).searchParams
  const page = Number(sp.get('page') ?? 1)
  const pageSize = Number(sp.get('page_size') ?? 10)
  const channel = Number(sp.get('channel') ?? 31)
  const goodsId = Number(sp.get('goods_id'))
  const sourceId = Number(sp.get('source_id'))

  if (!Number.isInteger(page) || page < 1) return fail('頁碼參數錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) return fail('每頁條數參數錯誤')
  if (!ALLOWED_CHANNELS.includes(channel)) return fail('渠道參數錯誤')
  if (!Number.isInteger(goodsId) || goodsId < 1) return fail('商品參數錯誤')
  if (!ALLOWED_SOURCE.includes(sourceId)) return fail('來源參數錯誤')

  try {
    const [user] = await db
      .select({ vipLevel: mhUser.vipLevel })
      .from(mhUser)
      .where(eq(mhUser.uid, uid))
      .limit(1)
    const data = await getBoxListByGoodsId({
      goodsId,
      sourceId,
      page,
      pageSize,
      vipLevel: user?.vipLevel ?? 0,
      channel,
    })
    return ok(data)
  }
  catch (error) {
    if (error instanceof ExhibitionError) return fail(error.message)
    console.error('[exhibition/getBoxListByGoodsId]', error)
    return fail('系統繁忙,請稍後重試')
  }
}

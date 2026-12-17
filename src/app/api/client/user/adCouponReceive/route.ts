import { receiveAdCoupon } from '@/lib/client/ad'
import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { readJsonBody } from '@/lib/client/request-body'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (err) {
    if (err instanceof ClientAuthError) return fail(err.message, err.code, 401)
    throw err
  }

  const body = await readJsonBody(request)
  const adId = Number(body.ad_id)
  if (!Number.isInteger(adId) || adId < 1) return fail('廣告 ID 參數錯誤')

  const res = await receiveAdCoupon(uid, adId)
  if (!res.ok) return fail(res.msg)
  return ok(null)
}

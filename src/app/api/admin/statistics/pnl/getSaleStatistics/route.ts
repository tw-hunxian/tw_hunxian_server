import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { getSale } from '@/lib/admin/pnl'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const startDate = (searchParams.get('start_date') || '').trim()
  const endDate = (searchParams.get('end_date') || '').trim()
  if (!startDate || !endDate) {
    return fail('开始时间不能为空')
  }

  const uidRaw = (searchParams.get('uid') || '').trim()
  const uid = uidRaw ? Number(uidRaw) : ''
  if (uidRaw && (!Number.isInteger(uid) || (uid as number) < 1)) {
    return fail('uid 参数错误')
  }

  const code = (searchParams.get('code') || '').trim()
  const phone = (searchParams.get('phone') || '').trim()

  const userIdentityRaw = searchParams.get('user_identity')
  const userIdentity = userIdentityRaw === null || userIdentityRaw === '' ? 0 : Number(userIdentityRaw)
  if (![0, 1, 2].includes(userIdentity)) {
    return fail('用户身份参数错误')
  }

  const data = await getSale({
    uid: uid === '' ? '' : (uid as number),
    startDate,
    endDate,
    code,
    userIdentity,
    phone,
  })
  return ok(data)
}

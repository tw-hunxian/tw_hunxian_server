import { fail, ok } from '@/lib/response'
import { requireAdminAuth } from '@/lib/admin/auth'
import { getIntegralGiveList } from '@/lib/admin/integral-give-statistics'

export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const page = Number(searchParams.get('page') || 0)
  const limit = Number(searchParams.get('limit') || 0)
  if (!page || page < 1) return fail('页码参数错误')
  if (!limit || limit < 1) return fail('每页数量参数错误')

  const senderCode = (searchParams.get('sender_code') || '').trim()
  const recipientCode = (searchParams.get('recipient_code') || '').trim()
  const startTime = (searchParams.get('start_time') || '').trim()
  const endTime = (searchParams.get('end_time') || '').trim()

  const data = await getIntegralGiveList(page, limit, {
    senderCode,
    recipientCode,
    startTime: startTime || undefined,
    endTime: endTime || undefined,
  })
  return ok(data)
}

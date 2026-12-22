import { getApiMonopolyDetail } from '@/lib/client/monopoly'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

export async function GET() {
  const res = await getApiMonopolyDetail()
  if (!res.ok) {
    console.error('[monopoly/lists]', res.msg) // 业务失败原因写入终端，便于排查
    return fail(res.msg)
  }
  return ok(res.data)
}

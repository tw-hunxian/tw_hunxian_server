import { getApiMonopolyDetail } from '@/lib/client/monopoly'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

export async function GET() {
  const res = await getApiMonopolyDetail()
  if (!res.ok) return fail(res.msg)
  return ok(res.data)
}

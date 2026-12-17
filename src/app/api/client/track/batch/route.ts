import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { readJsonBody } from '@/lib/client/request-body'
import { batchTrack } from '@/lib/client/track'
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
  const res = await batchTrack(body, uid)
  if (!res.ok) return fail(res.msg)
  return ok({ accepted: res.accepted })
}

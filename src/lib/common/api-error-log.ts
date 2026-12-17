import 'server-only'
import { db } from '@/db'
import { mhApiErrorLog } from '@/db/schema'
import { getHongKongNow } from '@/lib/common/hong-kong-time'

// 非业务异常：打终端 + 落 mh_api_error_log；写库失败不抛，避免干扰接口返回
export async function logApiError(args: {
  route: string
  error: unknown
  uid?: number
}) {
  const err = args.error
  const message = err instanceof Error ? err.message : String(err)
  const stack = err instanceof Error ? (err.stack ?? '') : ''
  console.error(`[${args.route}]`, err)
  try {
    await db.insert(mhApiErrorLog).values({
      route: args.route,
      message,
      stack,
      uid: args.uid ?? 0,
      createTime: getHongKongNow(),
    })
  }
  catch (writeErr) {
    console.error('[logApiError] write failed', writeErr)
  }
}

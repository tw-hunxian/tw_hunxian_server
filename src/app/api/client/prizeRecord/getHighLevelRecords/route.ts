import { inArray } from 'drizzle-orm'
import { db } from '@/db'
import { mhUser } from '@/db/schema'
import { getFullPath, getSourceDomainName } from '@/lib/client/format'
import { logApiError } from '@/lib/common/api-error-log'
import { buildRedisKey, getRedis } from '@/lib/common/redis'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

const HIGH_LEVEL_PRIZE_RECORD_KEY = 'high_level_prize_records' // 与 PrizeRecordService::HIGH_LEVEL_PRIZE_RECORD_KEY 一致
const SORT_BY_TIME = 'time'
const SORT_BY_LEVEL_KEY = 'level_key'

type PrizeRecord = Record<string, unknown>

// 比较两个字段值：数字按数值比较，其他按字符串比较，近似 PHP 的 <=>
function compareValues(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  const sa = String(a ?? '')
  const sb = String(b ?? '')
  return sa < sb ? -1 : sa > sb ? 1 : 0
}

// 只对当前页的记录排序（与旧版一致：Redis 分页取出后再 usort，不影响翻页边界）；sort_by 不认识的值不排序
function sortRecords(records: PrizeRecord[], sortBy: string, sortOrder: 'asc' | 'desc'): PrizeRecord[] {
  const field = sortBy === SORT_BY_LEVEL_KEY ? SORT_BY_LEVEL_KEY : sortBy === SORT_BY_TIME ? SORT_BY_TIME : null
  if (!field) return records
  return [...records].sort((a, b) => (sortOrder === 'asc'
    ? compareValues(a[field], b[field])
    : compareValues(b[field], a[field])))
}

// 按记录中的 uid 批量查 mh_user.avatar，并补全图片域名；无 uid 的记录不处理（与旧版 isset 判断一致）
async function attachAvatars(records: PrizeRecord[]): Promise<void> {
  const targets = records.filter(record => record.uid !== undefined && record.uid !== null)
  if (targets.length === 0) return

  const uids = [...new Set(targets.map(record => Number(record.uid)))]
  const avatarByUid = new Map<number, string>()
  try {
    const [domain, users] = await Promise.all([
      getSourceDomainName(),
      db.select({ uid: mhUser.uid, avatar: mhUser.avatar }).from(mhUser).where(inArray(mhUser.uid, uids)),
    ])
    for (const user of users) avatarByUid.set(user.uid, getFullPath(user.avatar, domain))
  }
  catch (error) {
    // 头像查询失败不应拖垮整个列表，落库后头像统一置空
    await logApiError({ route: '/api/client/prizeRecord/getHighLevelRecords', error })
  }

  for (const record of targets) {
    record.avatar = avatarByUid.get(Number(record.uid)) ?? '' // 用户不存在或头像为空时为空串
  }
}

// GET /api/client/prizeRecord/getHighLevelRecords — 1:1 迁移自 PrizeRecordController::getHighLevelRecords
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const page = Number(params.get('page') ?? 1)
  const pageSize = Number(params.get('page_size') ?? 20)
  const sortBy = params.get('sort_by') ?? SORT_BY_TIME // 默认按时间排序
  const sortOrder = params.get('sort_order') ?? 'desc' // 默认降序

  if (!Number.isInteger(page) || page < 1) return fail('頁碼參數錯誤')
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) return fail('每頁條數參數錯誤')
  if (sortOrder !== 'asc' && sortOrder !== 'desc') return fail('排序參數錯誤')

  const start = (page - 1) * pageSize
  const end = start + pageSize - 1

  try {
    const redis = getRedis()
    const key = buildRedisKey(HIGH_LEVEL_PRIZE_RECORD_KEY)
    const [rawList, total] = await Promise.all([
      redis.lrange(key, start, end),
      redis.llen(key),
    ])
    const records = rawList
      .map((item) => {
        try {
          return JSON.parse(item) as PrizeRecord
        }
        catch {
          return null
        }
      })
      .filter((item): item is PrizeRecord => item !== null)

    await attachAvatars(records)
    const list = sortRecords(records, sortBy, sortOrder)

    return ok({ list, total, page, page_size: pageSize })
  }
  catch {
    // 本地 Redis 未启动时返回空列表，与原 PrizeRecordService catch 返回 [] 一致
    return ok({ list: [], total: 0, page, page_size: pageSize })
  }
}

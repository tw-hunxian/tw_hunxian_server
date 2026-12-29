import { requireAdminAuth } from '@/lib/admin/auth'
import {
  assertEditMonopolyAllowed,
  editMonopoly,
  MonopolyAdminError,
  parseActivityDayRange,
  type GridItem,
  type MonopolyTaskItem,
} from '@/lib/admin/monopoly'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

const BOX_TYPES = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 101])
const TASK_REWARD_TYPES = new Set([0, 4])

function parseMonopolyGrids(raw: unknown): GridItem[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null
  const list: GridItem[] = []
  for (const item of raw) {
    const row = item as Record<string, unknown>
    const gridNum = Number(row.grid_num)
    const coverPic = typeof row.cover_pic === 'string' ? row.cover_pic : ''
    if (!Number.isInteger(gridNum)) return null
    if (!Array.isArray(row.reward_list)) return null
    const rewardList = []
    for (const r of row.reward_list as Record<string, unknown>[]) {
      const type = Number(r.type)
      const num = Number(r.num)
      if (!Number.isInteger(type) || type < 0 || type > 9) return null
      if (r.reward_value == null || Number.isNaN(Number(r.reward_value))) return null
      if (!Number.isInteger(num)) return null
      rewardList.push({ type, reward_value: r.reward_value as number | string, num })
    }
    list.push({ grid_num: gridNum, cover_pic: coverPic, reward_list: rewardList })
  }
  return list
}

function parseTasks(raw: unknown): MonopolyTaskItem[] | null {
  if (raw == null) return []
  if (!Array.isArray(raw)) return null
  const list: MonopolyTaskItem[] = []
  for (const item of raw) {
    const row = item as Record<string, unknown>
    if (typeof row.task_name !== 'string' || !row.task_name) return null
    if (typeof row.icon !== 'string' || !row.icon) return null
    const taskCategory = Number(row.task_category)
    const taskType = Number(row.task_type)
    const conditionType = Number(row.condition_type)
    const boxType = Number(row.box_type)
    const boxLevel = Number(row.box_level)
    if (![1, 2].includes(taskCategory)) return null
    if (![1, 2].includes(taskType)) return null
    if (![0, 1, 2, 3].includes(conditionType)) return null
    if (!BOX_TYPES.has(boxType)) return null
    if (!Number.isInteger(boxLevel)) return null
    if (row.condition_value == null || Number.isNaN(Number(row.condition_value))) return null
    if (row.introduce != null && typeof row.introduce !== 'string') return null
    if (!Array.isArray(row.reward_list) || row.reward_list.length === 0) return null

    const rewardList = []
    for (const r of row.reward_list as Record<string, unknown>[]) {
      const rewardType = Number(r.reward_type)
      const num = Number(r.num)
      if (!TASK_REWARD_TYPES.has(rewardType)) return null
      if (r.reward_value == null || Number.isNaN(Number(r.reward_value))) return null
      if (!Number.isInteger(num)) return null
      rewardList.push({
        reward_type: rewardType,
        reward_value: r.reward_value as number | string,
        num,
      })
    }

    list.push({
      task_id: row.task_id != null ? Number(row.task_id) : undefined,
      task_name: row.task_name,
      icon: row.icon,
      task_category: taskCategory,
      task_type: taskType,
      condition_type: conditionType,
      condition_value: row.condition_value as number | string,
      box_type: boxType,
      box_level: boxLevel,
      introduce: typeof row.introduce === 'string' ? row.introduce : '',
      reward_list: rewardList,
    })
  }
  return list
}

// POST /api/admin/operate/marketing/editMonopoly — 对齐 MonopolyController::editMonopoly
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const title = typeof body.title === 'string' ? body.title : ''
  const startTimeRaw = typeof body.start_time === 'string' ? body.start_time : ''
  const endTimeRaw = typeof body.end_time === 'string' ? body.end_time : ''
  const isLoop = Number(body.is_loop)
  const introduce = typeof body.introduce === 'string' ? body.introduce : ''

  if (!title) return fail('标题格式不正确')
  if (!startTimeRaw) return fail('start_time 格式错误')
  if (!endTimeRaw) return fail('end_time 格式错误')
  if (!Number.isInteger(isLoop) || isLoop < 0) return fail('是否循環格式錯誤')
  if (!introduce) return fail('说明不能为空')

  const monopoly = parseMonopolyGrids(body.monopoly)
  if (!monopoly) return fail('赏品列表格式不正确')
  const task = parseTasks(body.task)
  if (task == null) return fail('任务类型格式有误')

  const monopolyIdRaw = body.monopoly_id
  const monopolyId = monopolyIdRaw == null || monopolyIdRaw === ''
    ? undefined
    : Number(monopolyIdRaw)
  if (monopolyId != null && (!Number.isInteger(monopolyId) || monopolyId < 0)) {
    return fail('monopoly_id不能為空')
  }

  try {
    const { startTime, endTime } = parseActivityDayRange(startTimeRaw, endTimeRaw)
    await assertEditMonopolyAllowed(monopolyId, startTime, endTime)
    await editMonopoly(
      {
        monopoly_id: monopolyId,
        title,
        introduce,
        is_loop: isLoop,
        monopoly,
        task,
      },
      startTime,
      endTime,
      auth.admin.admin_id,
    )
    return ok(null)
  } catch (e) {
    if (e instanceof MonopolyAdminError) return fail(e.message)
    console.error('[editMonopoly]', e)
    return fail('失败')
  }
}

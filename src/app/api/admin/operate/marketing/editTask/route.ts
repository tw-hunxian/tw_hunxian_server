import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhTask } from '@/db/schema'
import { requireAdminAuth } from '@/lib/admin/auth'
import { editTask, IS_RELEASE_HIDE, STATUS_NORMAL, TASK_TYPE_WEEK } from '@/lib/admin/task-admin'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

const BOX_TYPES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 101]
const CONDITION_TYPES = [0, 1, 2, 3]
const REWARD_TYPES = [0, 4]

// POST /api/admin/operate/marketing/editTask — 对齐 TaskController::editTask
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return fail('参数有误')
  }

  const taskId = Number(body.task_id)
  const taskName = typeof body.task_name === 'string' ? body.task_name : ''
  const icon = typeof body.icon === 'string' ? body.icon : ''
  const taskCategory = Number(body.task_category)
  const taskType = Number(body.task_type)
  const conditionType = Number(body.condition_type)
  const conditionValue = body.condition_value
  const boxType = Number(body.box_type)
  const boxLevel = Number(body.box_level)
  const isRelease = Number(body.is_release)
  const rewardList = body.reward_list

  if (!Number.isInteger(taskId)) return fail('任务ID格式不正确')
  if (!taskName) return fail('任务名称格式有误')
  if (!icon) return fail('icon 格式不正确')
  if (!Number.isInteger(taskCategory) || ![1, 2].includes(taskCategory)) return fail('任务分类格式有误')
  // PHP edit 仅允许 task_type in:1,2
  if (!Number.isInteger(taskType) || ![1, 2].includes(taskType)) return fail('任务类型格式有误')
  if (!Number.isInteger(conditionType) || !CONDITION_TYPES.includes(conditionType)) {
    return fail('任务条件类型格式有误')
  }
  if (conditionValue == null || Number.isNaN(Number(conditionValue))) return fail('任务条件值格式有误')
  if (!Number.isInteger(boxType) || !BOX_TYPES.includes(boxType)) return fail('盒子类型格式不正确')
  if (!Number.isInteger(boxLevel)) return fail('盒子等级格式有误')
  if (body.introduce != null && typeof body.introduce !== 'string') return fail('描述格式有误')
  if (body.expand_id != null) {
    const expandId = Number(body.expand_id)
    if (!Number.isInteger(expandId) || expandId < 0) return fail('扩展绑定ID格式有误')
  }
  if (!Number.isInteger(isRelease) || ![0, 1].includes(isRelease)) return fail('显示状态格式不正确')
  if (!Array.isArray(rewardList) || rewardList.length === 0) return fail('奖励列表格式不正确')

  for (const item of rewardList) {
    const row = item as Record<string, unknown>
    const rewardType = Number(row.reward_type)
    const rewardValue = row.reward_value
    const num = Number(row.num)
    if (!Number.isInteger(rewardType) || !REWARD_TYPES.includes(rewardType)) return fail('奖励列表格式不正确')
    if (rewardValue == null || Number.isNaN(Number(rewardValue))) return fail('奖励列表格式不正确')
    if (!Number.isInteger(num)) return fail('奖励列表格式不正确')
  }

  if (taskType === TASK_TYPE_WEEK) {
    const startDate = body.start_date
    const endDate = body.end_date
    if (!startDate || !endDate) return fail('參數錯誤')
  }

  const types = rewardList.map((item) => Number((item as Record<string, unknown>).reward_type))
  if (new Set(types).size !== types.length) return fail('每種類型的獎品只能有一種')

  const [taskModel] = await db
    .select()
    .from(mhTask)
    .where(eq(mhTask.taskId, taskId))
    .limit(1)
  if (!taskModel || taskModel.status !== STATUS_NORMAL) return fail('數據不存在')
  if (taskModel.isRelease !== IS_RELEASE_HIDE) return fail('数据未下架')

  const result = await editTask(taskId, {
    task_name: taskName,
    icon,
    task_category: taskCategory,
    task_type: taskType,
    condition_type: conditionType,
    condition_value: conditionValue as number | string,
    box_type: boxType,
    box_level: boxLevel,
    introduce: typeof body.introduce === 'string' ? body.introduce : '',
    expand_id: body.expand_id == null ? 0 : Number(body.expand_id),
    start_date: body.start_date == null ? null : String(body.start_date),
    end_date: body.end_date == null ? null : String(body.end_date),
    is_release: isRelease,
    reward_list: rewardList.map((item) => {
      const row = item as Record<string, unknown>
      return {
        reward_type: Number(row.reward_type),
        reward_value: row.reward_value as number | string,
        num: Number(row.num),
      }
    }),
  })

  if (!result) return fail('失败')
  return ok(null)
}

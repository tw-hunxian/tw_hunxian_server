import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhConfig } from '@/db/schema'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

export class ConfigSettingsError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ConfigSettingsError'
  }
}

// 对齐 ConfigService::dataHandle（仅 season_auto_create_template 档位按 min_price 升序）
function dataHandle(list: Array<Record<string, unknown>>) {
  return list.map((value) => {
    if (value.name === 'season_auto_create_template' && value.value) {
      try {
        const data = JSON.parse(String(value.value)) as { reward_list?: Array<{ min_price?: number }> }
        if (Array.isArray(data.reward_list)) {
          data.reward_list.sort((a, b) => Number(a.min_price ?? 0) - Number(b.min_price ?? 0))
        }
        return { ...value, value: JSON.stringify(data) }
      } catch {
        return value
      }
    }
    return value
  })
}

// 对齐 ConfigModel::getGroupLists + ConfigService::dataHandle
export async function getConfigLists(group?: string) {
  const rows = group
    ? await db.select().from(mhConfig).where(eq(mhConfig.group, group))
    : await db.select().from(mhConfig)

  const list = rows.map((r) => ({
    config_id: r.configId,
    name: r.name,
    group: r.group,
    title: r.title,
    tip: r.tip,
    type: r.type,
    value: r.value,
    content: r.content,
    extend: r.extend,
  }))

  return dataHandle(list)
}

// 对齐 ConfigService::editHandle
export async function editConfig(config: Record<string, unknown>) {
  const profitArr = ['diy_profit_rate']
  const redis = getRedis()

  try {
    await db.transaction(async (tx) => {
      for (const [name, value] of Object.entries(config)) {
        const [configModel] = await tx
          .select()
          .from(mhConfig)
          .where(eq(mhConfig.name, name))
          .limit(1)
        if (!configModel) continue

        // PHP: !$value || $value < 1 || $value > 100
        if (profitArr.includes(name)) {
          const n = Number(value)
          if (!value || n < 1 || n > 100) {
            throw new ConfigSettingsError(`${configModel.group}必须在1-100之间`)
          }
        }

        if (name === 'season_auto_create_template' && value) {
          try {
            const data = JSON.parse(String(value)) as { reward_list?: unknown[] }
            if (Array.isArray(data.reward_list)) {
              const keys = data.reward_list.map((item) => {
                const row = item as { min_price?: unknown }
                return String(row.min_price ?? '')
              })
              // 对齐 array_column(..., null, 'min_price') 后 count 去重校验
              if (new Set(keys).size !== data.reward_list.length) {
                throw new ConfigSettingsError('不能存在消费金相同的档位')
              }
            }
          } catch (e) {
            if (e instanceof ConfigSettingsError) throw e
          }
        }

        await tx
          .update(mhConfig)
          .set({ value: value == null ? '' : String(value) })
          .where(eq(mhConfig.name, name))
      }
    })

    for (const name of Object.keys(config)) {
      try {
        await redis.del(buildRedisKey(`config:${name}`))
      } catch {
        // 缓存删除失败不阻断
      }
    }
  } catch (e) {
    if (e instanceof ConfigSettingsError) throw e
    throw new ConfigSettingsError('更新失败')
  }
}

// 对齐 ConfigModel::getTitleValueByName
export async function getConfigData(name: string) {
  const [row] = await db
    .select({
      config_id: mhConfig.configId,
      name: mhConfig.name,
      title: mhConfig.title,
      type: mhConfig.type,
      value: mhConfig.value,
    })
    .from(mhConfig)
    .where(eq(mhConfig.name, name))
    .limit(1)
  return row ?? {}
}

import 'server-only'
import { asc, eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhVipRule } from '@/db/schema'
import { getFullPath, getSourceDomainName } from '@/lib/client/format'

const STATUS_NORMAL = 0

export type VipLevelListItem = {
  vip_level_id: number
  vip_level: number
  icon: string
}

// 对齐 VipController::getLevelList → VipRuleModel::getCustomList
export async function getVipLevelList(): Promise<VipLevelListItem[]> {
  const rows = await db
    .select({
      vipLevelId: mhVipRule.vipLevelId,
      vipLevel: mhVipRule.vipLevel,
      icon: mhVipRule.icon,
    })
    .from(mhVipRule)
    .where(eq(mhVipRule.status, STATUS_NORMAL))
    .orderBy(asc(mhVipRule.vipLevel))

  const domain = await getSourceDomainName()
  return rows.map(row => ({
    vip_level_id: Number(row.vipLevelId),
    vip_level: Number(row.vipLevel ?? 0),
    icon: getFullPath(row.icon || '', domain),
  }))
}

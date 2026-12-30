import { and, eq, notInArray, sql } from 'drizzle-orm'
import { db } from '@/db'
import { mhBoutique, mhBoutiqueWinningLotteryAnimation } from '@/db/schema'
import { getHongKongNow } from '@/lib/common/hong-kong-time'

function num(v: unknown): number {
  return Number(v ?? 0)
}

export class BoutiqueAdminError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BoutiqueAdminError'
  }
}

export type BoutiqueListFilter = {
  page: number
  limit: number
  levelCategoryKey: string
  filterLevel: string
}

// 对齐 BoutiqueModel::getList + BoutiqueService::dataHandle（animation 可空数组）
export async function getBoutiqueList(f: BoutiqueListFilter) {
  const page = f.page > 0 ? f.page : 1
  const limit = f.limit > 0 ? f.limit : 20
  const offset = (page - 1) * limit

  const parts = [sql`TRUE`]
  if (f.levelCategoryKey) {
    parts.push(sql`level_category_key = ${f.levelCategoryKey}`)
  }
  // 一番特殊过滤：排除 13–16
  if (f.levelCategoryKey === 'limited' && f.filterLevel === 'special') {
    parts.push(sql`level_key NOT IN (13, 14, 15, 16)`)
  }
  const whereSql = sql.join(parts, sql` AND `)

  const countRows = await db.execute(sql`
    SELECT COUNT(*)::int AS total
    FROM mh_boutique
    WHERE ${whereSql}
  `)
  const total = num((countRows.rows[0] as { total?: unknown } | undefined)?.total)

  const listRows = await db.execute(sql`
    SELECT
      boutique_id,
      level_category_key,
      level_category_value,
      level_key,
      level_name,
      level_icon,
      create_time,
      update_time
    FROM mh_boutique
    WHERE ${whereSql}
    ORDER BY boutique_id ASC
    LIMIT ${limit} OFFSET ${offset}
  `)

  const boutiqueIds = listRows.rows.map((r) => num((r as { boutique_id?: unknown }).boutique_id)).filter((id) => id > 0)

  // 批量取动画，对齐 dataHandle 挂 animation
  const animByBoutique = new Map<number, { animation_id: number, animation_url: string }[]>()
  if (boutiqueIds.length > 0) {
    const animRows = await db.execute(sql`
      SELECT
        boutique_id,
        boutique_winning_lottery_animation_id AS animation_id,
        animation_url
      FROM mh_boutique_winning_lottery_animation
      WHERE boutique_id IN (${sql.join(boutiqueIds.map((id) => sql`${id}`), sql`, `)})
      ORDER BY boutique_winning_lottery_animation_id ASC
    `)
    for (const raw of animRows.rows) {
      const r = raw as Record<string, unknown>
      const bid = num(r.boutique_id)
      const list = animByBoutique.get(bid) ?? []
      list.push({
        animation_id: num(r.animation_id),
        animation_url: r.animation_url != null ? String(r.animation_url) : '',
      })
      animByBoutique.set(bid, list)
    }
  }

  const list = listRows.rows.map((raw) => {
    const r = raw as Record<string, unknown>
    const boutiqueId = num(r.boutique_id)
    return {
      boutique_id: boutiqueId,
      level_category_key: r.level_category_key != null ? String(r.level_category_key) : '',
      level_category_value: r.level_category_value != null ? String(r.level_category_value) : '',
      level_key: num(r.level_key),
      level_name: r.level_name != null ? String(r.level_name) : '',
      level_icon: r.level_icon != null ? String(r.level_icon) : '',
      create_time: r.create_time ?? null,
      update_time: r.update_time ?? null,
      animation: animByBoutique.get(boutiqueId) ?? [],
    }
  })

  return { total, page, limit, list }
}

// 对齐 BoutiqueController::getBoutique — 按玩法 key 分组下拉
export async function getBoutiqueSelect() {
  const rows = await db
    .select({
      level_category_key: mhBoutique.levelCategoryKey,
      level_category_value: mhBoutique.levelCategoryValue,
    })
    .from(mhBoutique)
    .groupBy(mhBoutique.levelCategoryKey, mhBoutique.levelCategoryValue)

  return rows.map((r) => ({
    level_category_key: r.level_category_key,
    level_category_value: r.level_category_value,
  }))
}

export type BoutiqueAnimationInput = {
  animation_id?: number
  animation_url?: string
}

// 对齐 BoutiqueController::editBoutique
export async function editBoutique(input: {
  boutique_id: number
  level_name?: string
  animation?: BoutiqueAnimationInput[]
}) {
  const [first] = await db
    .select()
    .from(mhBoutique)
    .where(eq(mhBoutique.boutiqueId, input.boutique_id))
    .limit(1)
  if (!first) throw new BoutiqueAdminError('数据未找到')

  const now = getHongKongNow()
  const levelName = (input.level_name ?? '').trim()
  const newAnimation = input.animation ?? []

  try {
    await db.transaction(async (tx) => {
      if (levelName && levelName !== first.levelName) {
        await tx
          .update(mhBoutique)
          .set({ levelName, updateTime: now })
          .where(eq(mhBoutique.boutiqueId, input.boutique_id))
      }

      // 不在提交列表中的动画物理删除
      const keepIds = newAnimation
        .map((a) => num(a.animation_id))
        .filter((id) => id > 0)
      if (keepIds.length) {
        await tx
          .delete(mhBoutiqueWinningLotteryAnimation)
          .where(and(
            eq(mhBoutiqueWinningLotteryAnimation.boutiqueId, input.boutique_id),
            notInArray(mhBoutiqueWinningLotteryAnimation.boutiqueWinningLotteryAnimationId, keepIds),
          ))
      } else {
        await tx
          .delete(mhBoutiqueWinningLotteryAnimation)
          .where(eq(mhBoutiqueWinningLotteryAnimation.boutiqueId, input.boutique_id))
      }

      for (const anim of newAnimation) {
        const animId = num(anim.animation_id)
        const url = anim.animation_url ?? ''
        if (animId) {
          const [animation] = await tx
            .select()
            .from(mhBoutiqueWinningLotteryAnimation)
            .where(eq(mhBoutiqueWinningLotteryAnimation.boutiqueWinningLotteryAnimationId, animId))
            .limit(1)
          if (animation && animation.animationUrl !== url) {
            await tx
              .update(mhBoutiqueWinningLotteryAnimation)
              .set({ animationUrl: url, updateTime: now })
              .where(eq(mhBoutiqueWinningLotteryAnimation.boutiqueWinningLotteryAnimationId, animId))
          }
        } else {
          await tx.insert(mhBoutiqueWinningLotteryAnimation).values({
            boutiqueId: input.boutique_id,
            animationUrl: url,
            createTime: now,
          })
        }
      }
    })
  } catch (e) {
    if (e instanceof BoutiqueAdminError) throw e
    throw new BoutiqueAdminError(e instanceof Error ? e.message : '编辑失败')
  }
}

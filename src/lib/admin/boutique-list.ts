import { sql } from 'drizzle-orm'
import { db } from '@/db'

function num(v: unknown): number {
  return Number(v ?? 0)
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

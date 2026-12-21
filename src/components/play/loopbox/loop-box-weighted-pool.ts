/** 未分级或未知等级时，按「普通」处理 */
const COMMON_SORT_ORDER = 5

export interface PoolItem {
  id: string | number
  level: number
  level_name: string
  name?: string
  cover_pic: string
  theme: string
}

function resolveSortOrder(item: PoolItem): number {
  // 越稀有的奖品（level越大），sortOrder越小，使其排序靠前
  // 业务中的大奖一般是 level 较大的赏（比如 Level 6/7/SP 等）。
  // 我们根据 level 的数值来返回权重等级。
  // 在 H5 child-open-loopbox.vue 中，level 是 1-7。
  // 我们希望 level 越大，其 sortOrder 越小（最稀有的jackpot的sortOrder最小）。
  const level = Number(item.level)
  if (level >= 6) return 1 // 超神/通关
  if (level === 5) return 2 // 欧皇
  if (level === 4) return 3 // 钻石
  return COMMON_SORT_ORDER // 4 以下为普通款
}

/** 稀有等级的最大填充数量，防止铺满轨道 */
function maxCountForSort(sortOrder: number, fillerCount: number): number {
  if (sortOrder === 1) return Math.min(2, fillerCount) // 超神最多2格
  if (sortOrder === 2) return Math.min(3, fillerCount) // 欧皇最多3格
  return fillerCount
}

/** 「差一点就中大奖」触发概率 */
const NEAR_MISS_CHANCE = 0.6

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = arr[i]!
    arr[i] = arr[j]!
    arr[j] = tmp
  }
  return arr
}

function pickWeightedSortOrder(
  buckets: Array<{ sortOrder: number; weight: number; remaining: number }>,
): number | null {
  const available = buckets.filter((bucket) => bucket.remaining > 0)
  if (available.length === 0) return null
  const total = available.reduce((sum, bucket) => sum + bucket.weight, 0)
  let cursor = Math.random() * total
  for (const bucket of available) {
    cursor -= bucket.weight
    if (cursor <= 0) return bucket.sortOrder
  }
  return available[available.length - 1]!.sortOrder
}

function collectByRarity<T extends PoolItem>(items: T[]) {
  const jackpotSort = Math.min(...items.map(resolveSortOrder))
  return {
    jackpotSort,
    jackpots: items.filter((item) => resolveSortOrder(item) === jackpotSort),
    others: items.filter((item) => resolveSortOrder(item) > jackpotSort),
  }
}

/**
 * 60%：把当前箱子最高档放到中奖格相邻一侧，制造「差一点」。
 * 其余 40%：清掉相邻最高档，避免无意近失把概率抬高。
 * 若本身已抽中最高档则跳过。
 */
function applyNearMiss<T extends PoolItem>(
  list: T[],
  items: T[],
  targetIndex: number,
  target: T | undefined,
) {
  if (!target || items.length === 0) return
  const { jackpotSort, jackpots, others } = collectByRarity(items)
  if (jackpots.length === 0) return
  if (resolveSortOrder(target) === jackpotSort) return

  const neighbors = [targetIndex - 1, targetIndex + 1].filter(
    (index) => index >= 0 && index < list.length,
  )
  if (neighbors.length === 0) return

  if (Math.random() < NEAR_MISS_CHANCE) {
    const chosenIndex = pickRandom(neighbors)
    list[chosenIndex] = pickRandom(jackpots)
    return
  }

  if (others.length === 0) return
  for (const index of neighbors) {
    if (resolveSortOrder(list[index]!) === jackpotSort) {
      list[index] = pickRandom(others)
    }
  }
}

/** 停靠微偏移方向：-1 靠左邻、1 靠右邻，让指针更贴近旁边的大奖 */
export function getLoopBoxNearMissBias<T extends PoolItem>(
  list: T[],
  targetIndex: number,
): -1 | 0 | 1 {
  const target = list[targetIndex]
  if (!target) return 0
  const targetOrder = resolveSortOrder(target)
  const left = list[targetIndex - 1]
  const right = list[targetIndex + 1]
  const leftOrder = left ? resolveSortOrder(left) : Number.POSITIVE_INFINITY
  const rightOrder = right ? resolveSortOrder(right) : Number.POSITIVE_INFINITY
  const leftIsMiss = leftOrder < targetOrder
  const rightIsMiss = rightOrder < targetOrder
  if (leftIsMiss && !rightIsMiss) return -1
  if (rightIsMiss && !leftIsMiss) return 1
  if (leftIsMiss && rightIsMiss) return Math.random() < 0.5 ? -1 : 1
  return 0
}

/**
 * 滚动带视觉赏池：指数衰减（最高档相对权重 1，下一档 2、4、8…）
 * + 最高档至少 1 格 + 超神/欧皇封顶。中奖格不计入随机配额。
 */
export function buildWeightedLoopDisplayItems<T extends PoolItem>(input: {
  items: T[]
  totalItems: number
  targetIndex: number
  centerIndex: number
  targetId?: string | number | null
  /** 直接放入中奖格，避免 id 对不上时停错卡片 */
  targetItem?: T | null
  initId?: string | number | null
}): T[] {
  const { items, totalItems, targetIndex, centerIndex, targetId, targetItem, initId } = input
  if (items.length === 0)
    return targetItem ? Array.from({ length: totalItems }, () => targetItem) : []

  const reserved = new Map<number, T>()
  if (targetItem) {
    reserved.set(targetIndex, targetItem)
  }
  else if (targetId !== null && targetId !== undefined && targetId !== '') {
    const target = items.find((item) => String(item.id) === String(targetId))
    if (target) reserved.set(targetIndex, target)
  }
  if (initId !== null && initId !== undefined && initId !== '' && !reserved.has(centerIndex)) {
    const init = items.find((item) => String(item.id) === String(initId))
    if (init) reserved.set(centerIndex, init)
  }

  const fillerCount = Math.max(0, totalItems - reserved.size)
  const useWeighted = items.some((item) => item.level >= 4) // 当有高稀有度奖品时使用加权

  const fillUniform = () => {
    const filler: T[] = []
    for (let i = 0; i < fillerCount; i += 1) {
      filler.push(pickRandom(items))
    }
    return filler
  }

  const fillWeighted = () => {
    const groups = new Map<number, T[]>()
    for (const item of items) {
      const order = resolveSortOrder(item)
      const group = groups.get(order)
      if (group) group.push(item)
      else groups.set(order, [item])
    }

    const sortOrders = [...groups.keys()].sort((a, b) => a - b)
    const minSort = sortOrders[0]!
    const buckets = sortOrders.map((sortOrder) => ({
      sortOrder,
      weight: 2 ** Math.max(0, sortOrder - minSort),
      remaining: maxCountForSort(sortOrder, fillerCount),
    }))

    const filler: T[] = []
    const rarest = buckets[0]!
    const rarestGroup = groups.get(rarest.sortOrder)
    if (rarestGroup && rarest.remaining > 0 && fillerCount > 0) {
      filler.push(pickRandom(rarestGroup))
      rarest.remaining -= 1
    }

    while (filler.length < fillerCount) {
      const picked =
        pickWeightedSortOrder(buckets) ??
        buckets.reduce((best, bucket) =>
          bucket.sortOrder > best.sortOrder ? bucket : best,
        ).sortOrder
      const group = groups.get(picked)
      const bucket = buckets.find((item) => item.sortOrder === picked)
      if (!group || !bucket) {
        filler.push(pickRandom(items))
        continue
      }
      filler.push(pickRandom(group))
      if (bucket.remaining > 0) bucket.remaining -= 1
    }

    return shuffleInPlace(filler)
  }

  const filler = useWeighted ? fillWeighted() : fillUniform()
  const list: T[] = []
  let fillerIndex = 0
  for (let i = 0; i < totalItems; i += 1) {
    const reservedItem = reserved.get(i)
    if (reservedItem) {
      list.push(reservedItem)
    } else {
      list.push(filler[fillerIndex] ?? pickRandom(items))
      fillerIndex += 1
    }
  }

  if (useWeighted) {
    applyNearMiss(list, items, targetIndex, reserved.get(targetIndex))
  }

  return list
}

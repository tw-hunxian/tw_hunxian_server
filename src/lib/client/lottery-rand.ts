// 对齐旧版 PayNotify\Notification::getRand / loop；一番赏库存递减版在 LimitedNotification::loop

export type LotteryWeightItem = {
  probability: number
}

// 对齐 Notification::getRand：按权重递减抽一发，返回下标；全 0 返回 -1
export function pickByProbability(proArr: number[]): number {
  // 对齐 PHP 整型权重（库内千分位整数），避免小数/脏值拉歪分布
  const weights = proArr.map(v => {
    const n = Math.trunc(Number(v || 0))
    return Number.isFinite(n) && n > 0 ? n : 0
  })
  let proSum = weights.reduce((sum, v) => sum + v, 0)
  if (proSum <= 0) return -1

  for (let k = 0; k < weights.length; k++) {
    const v = weights[k]!
    const randNum = Math.floor(Math.random() * proSum) + 1 // 对齐 mt_rand(1, proSum)
    if (randNum <= v) return k
    proSum -= v
  }

  // 异常兜底：取最大权重项
  let maxIdx = 0
  let maxVal = weights[0] ?? 0
  for (let i = 1; i < weights.length; i++) {
    const n = weights[i]!
    if (n > maxVal) {
      maxVal = n
      maxIdx = i
    }
  }
  return maxIdx
}

// 对齐基类 Notification::loop：可放回抽样，不改库存
export function drawWithoutStock<T extends LotteryWeightItem>(prizeData: T[], num: number): T[] {
  const result: T[] = []
  if (prizeData.length === 0 || num <= 0) return result
  for (let i = 0; i < num; i++) {
    const key = pickByProbability(prizeData.map(p => p.probability))
    if (key < 0) break
    result.push(prizeData[key]!)
  }
  return result
}

// 对齐 LimitedNotification::loop：抽中后 stock-1，≤0 移出奖池
export function drawWithStock<T extends LotteryWeightItem & { stock: number }>(
  prizeData: T[],
  num: number,
): T[] {
  const pool = prizeData.map(p => ({ ...p }))
  const result: T[] = []
  if (pool.length === 0 || num <= 0) return result

  for (let i = 0; i < num; i++) {
    if (pool.length === 0) break
    const key = pickByProbability(pool.map(p => p.probability))
    if (key < 0) break
    const picked = pool[key]!
    result.push({ ...picked })
    if (picked.stock - 1 <= 0) {
      pool.splice(key, 1)
    }
    else {
      picked.stock -= 1
    }
  }
  return result
}

// 赏袋勾选商品跨页传递（对齐旧 uni 路由 query.goods_data）
export type BagGoodsPayload = {
  goods_id: number
  name: string
  cover_pic: string
  recovery_price: number
  change_num: number
  num: number
  is_presale?: number
}

const KEY = 'hx_bag_goods_data'

export function saveBagGoodsData(list: BagGoodsPayload[]) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(list))
  }
  catch {
    // ignore
  }
}

export function readBagGoodsData(): BagGoodsPayload[] {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as BagGoodsPayload[]
    return Array.isArray(parsed) ? parsed : []
  }
  catch {
    return []
  }
}

export function clearBagGoodsData() {
  try {
    sessionStorage.removeItem(KEY)
  }
  catch {
    // ignore
  }
}

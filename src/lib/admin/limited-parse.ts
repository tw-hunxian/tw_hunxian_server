import type { LimitedWriteParams, PrizeInput } from '@/lib/admin/limited-shared'

export function parsePrizeList(raw: unknown): PrizeInput[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null
  const list: PrizeInput[] = []
  for (const p of raw) {
    const row = p as Record<string, unknown>
    const goodsId = Number(row.goods_id)
    const level = Number(row.level)
    const num = Number(row.num)
    if (!Number.isInteger(goodsId) || !Number.isInteger(level) || !Number.isInteger(num)) return null
    list.push({ goods_id: goodsId, level, num })
  }
  return list
}

export function parseWriteBody(body: Record<string, unknown>): { ok: true, data: LimitedWriteParams } | { ok: false, msg: string } {
  const channel = Number(body.channel)
  const categoryId = Number(body.category_id)
  const name = body.name != null ? String(body.name) : ''
  const coverPic = body.cover_pic != null ? String(body.cover_pic) : ''
  const bigPic = body.big_pic != null ? String(body.big_pic) : ''
  const price = Number(body.price)
  const vipLevel = Number(body.vip_level)
  const num = Number(body.num)
  const weigh = Number(body.weigh)
  const newUser = Number(body.new_user)
  const recommend = Number(body.recommend)
  const discountsRate = Number(body.discounts_rate)

  if (!Number.isInteger(channel)) return { ok: false, msg: '可见平台格式不正确' }
  if (!Number.isInteger(categoryId) || categoryId < 1) return { ok: false, msg: '分类格式不正确' }
  if (!name) return { ok: false, msg: '名称格式不正确' }
  if (!coverPic) return { ok: false, msg: '封面格式不正确' }
  if (!bigPic) return { ok: false, msg: '内部大图格式不正确' }
  if (!Number.isInteger(price)) return { ok: false, msg: '售价格式不正确' }
  if (!Number.isInteger(vipLevel)) return { ok: false, msg: 'VIP等级格式不正确' }
  if (!Number.isInteger(num)) return { ok: false, msg: '箱子数量格式不正确' }
  if (!Number.isInteger(weigh)) return { ok: false, msg: '权重格式不正确' }
  if (body.new_user != null && body.new_user !== '' && !Number.isInteger(newUser)) {
    return { ok: false, msg: '新人格式不正确' }
  }
  if (body.recommend != null && body.recommend !== '' && !Number.isInteger(recommend)) {
    return { ok: false, msg: '推荐值格式不正确' }
  }
  if (body.discounts_rate != null && body.discounts_rate !== '') {
    if (!Number.isInteger(discountsRate) || discountsRate < 0 || discountsRate > 9) {
      return { ok: false, msg: '折扣格式不正确' }
    }
  }

  if (body.limit_num != null && body.limit_num !== '' && !Number.isInteger(Number(body.limit_num))) {
    return { ok: false, msg: '限购数不正确' }
  }
  if (body.hot_value != null && body.hot_value !== '' && !Number.isInteger(Number(body.hot_value))) {
    return { ok: false, msg: '热度值格式不正确' }
  }
  if (body.tag_text != null && String(body.tag_text).length > 10) {
    return { ok: false, msg: '标签文案格式不正确' }
  }
  if (body.tag_color != null && String(body.tag_color).length > 16) {
    return { ok: false, msg: '标签文字颜色格式不正确' }
  }
  if (body.tag_bg_color != null && String(body.tag_bg_color).length > 16) {
    return { ok: false, msg: '标签背景色格式不正确' }
  }

  const prizeList = parsePrizeList(body.prize_list)
  if (!prizeList) return { ok: false, msg: '赏品列表格式不正确' }

  return {
    ok: true,
    data: {
      channel,
      category_id: categoryId,
      name,
      cover_pic: coverPic,
      big_pic: bigPic,
      price,
      vip_level: vipLevel,
      num,
      limit_num: body.limit_num != null && body.limit_num !== '' ? Number(body.limit_num) : 0,
      hot_value: body.hot_value != null && body.hot_value !== '' ? Number(body.hot_value) : 0,
      tag_text: body.tag_text != null ? String(body.tag_text) : '',
      tag_color: body.tag_color != null ? String(body.tag_color) : '',
      tag_bg_color: body.tag_bg_color != null ? String(body.tag_bg_color) : '',
      new_user: Number.isInteger(newUser) ? newUser : 0,
      recommend: Number.isInteger(recommend) ? recommend : 0,
      discounts_rate: Number.isInteger(discountsRate) ? discountsRate : 0,
      weigh,
      global_data: Array.isArray(body.global_data) ? body.global_data as LimitedWriteParams['global_data'] : undefined,
      first_data: body.first_data && typeof body.first_data === 'object' ? body.first_data as LimitedWriteParams['first_data'] : undefined,
      pressure_data: body.pressure_data && typeof body.pressure_data === 'object' ? body.pressure_data as LimitedWriteParams['pressure_data'] : undefined,
      last_data: body.last_data && typeof body.last_data === 'object' ? body.last_data as LimitedWriteParams['last_data'] : undefined,
      prize_list: prizeList,
    },
  }
}

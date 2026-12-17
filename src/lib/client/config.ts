import 'server-only'
import { eq, inArray } from 'drizzle-orm'
import { db } from '@/db'
import { mhConfig, mhUser, mhVisitorRecords } from '@/db/schema'
import { getFullPath, getSourceDomainName } from '@/lib/client/format'
import { getHongKongNow } from '@/lib/common/hong-kong-time'

const AREA_CODE_HONG_KONG = '852' // 与旧库 AreaCode::HONG_KONG 一致

const INIT_CONFIG_KEYS = [
  'app_pay_channel',
  'app_hk_pay_channel',
  'diy_profit_rate',
  'kefu',
  'kefu_time',
  'recharge_switch',
  'soul_switch',
  'give_switch',
  'give_vip_change_value',
  'decompose_switch',
  'vip_change_value',
  'is_open_wish',
  'wish_visible_level',
  'is_open_red_packet',
  'red_packet_visible_level',
  'is_open_season',
  'season_visible_level',
  'is_show_open_roll',
  'is_open_roll',
  'roll_visible_level',
  'is_open_share_coupon',
  'pending_sale_delivery_address',
  'is_sign_in',
  'sign_in_level',
  'is_monopoly_switch',
  'box_coin_switch',
  'red_packet_coin_type',
  'milk_subsidy_coin_type',
  'platform_integral',
  'platform_points',
  'platform_box_coin',
  'mining_poll_visible_level',
  'platform_game_coin',
  'boundless_interval_switch',
  'king_interval_switch',
  'casing_interval_switch',
  'limited_interval_switch',
  'stages_interval_switch',
] as const

export async function getConfigMap(keys: readonly string[]): Promise<Map<string, string>> {
  if (keys.length === 0) return new Map()
  const rows = await db
    .select({ name: mhConfig.name, value: mhConfig.value })
    .from(mhConfig)
    .where(inArray(mhConfig.name, [...keys]))
  return new Map(rows.map(r => [r.name, r.value]))
}

function getVal<T extends string | number>(map: Map<string, string>, name: string, fallback: T): string | T {
  const v = map.get(name)
  return v !== undefined && v !== '' ? v : fallback // 与旧库 ConfigModel::getConfigValByName 一致：空值回退默认
}

export async function getInitConfig(uid: number, clientIp: string) {
  const [configMap, domain] = await Promise.all([
    getConfigMap(INIT_CONFIG_KEYS),
    getSourceDomainName(),
  ])

  let appPayChannel = getVal(configMap, 'app_pay_channel', 'lv_jie')
  if (uid > 0) {
    const [user] = await db
      .select({ areaCode: mhUser.areaCode })
      .from(mhUser)
      .where(eq(mhUser.uid, uid))
      .limit(1)
    if (user && user.areaCode === AREA_CODE_HONG_KONG) {
      appPayChannel = getVal(configMap, 'app_hk_pay_channel', appPayChannel) // 香港用户切香港支付渠道
    }
  }
  else {
    // 未登录访问记录访客 IP，失败不阻塞初始化配置返回
    try {
      await db.insert(mhVisitorRecords).values({
        ip: clientIp,
        createTime: getHongKongNow(),
      })
    }
    catch {
      // 忽略访客日志写入异常
    }
  }

  return {
    diy_profit_rate: getVal(configMap, 'diy_profit_rate', 26),
    kefu: getFullPath(String(getVal(configMap, 'kefu', '')), domain),
    kefu_time: getVal(configMap, 'kefu_time', ''),
    app_pay_channel: appPayChannel,
    is_open_tx: 1, // 0关 1开
    is_open_integralgive: 0, // 赠送积分开关 0关 1开
    recharge_switch: getVal(configMap, 'recharge_switch', 0),
    soul_switch: getVal(configMap, 'soul_switch', 0),
    give_switch: getVal(configMap, 'give_switch', 0),
    give_vip_change_value: getVal(configMap, 'give_vip_change_value', 0),
    decompose_switch: getVal(configMap, 'decompose_switch', 0),
    vip_change_value: getVal(configMap, 'vip_change_value', 0),
    is_open_wish: getVal(configMap, 'is_open_wish', 0),
    wish_visible_level: getVal(configMap, 'wish_visible_level', 0),
    is_open_red_packet: getVal(configMap, 'is_open_red_packet', 0),
    red_packet_visible_level: getVal(configMap, 'red_packet_visible_level', 0),
    is_open_season: getVal(configMap, 'is_open_season', 0),
    season_visible_level: getVal(configMap, 'season_visible_level', 0),
    is_show_open_roll: getVal(configMap, 'is_show_open_roll', 0),
    is_open_roll: getVal(configMap, 'is_open_roll', 0),
    roll_visible_level: getVal(configMap, 'roll_visible_level', 0),
    share_coupon_switch: getVal(configMap, 'is_open_share_coupon', 0),
    pending_sale_delivery_address: getVal(configMap, 'pending_sale_delivery_address', ''),
    client_host: process.env.GOEASY_CLIENT_HOST || 'hangzhou.goeasy.io',
    client_key: process.env.GOEASY_CLIENT_KEY || 'PC-f8498217517b443da05bae0aeb575af6',
    is_sign_in: getVal(configMap, 'is_sign_in', 0),
    sign_in_visible_level: getVal(configMap, 'sign_in_level', 0),
    is_monopoly_switch: getVal(configMap, 'is_monopoly_switch', 0),
    box_coin_switch: getVal(configMap, 'box_coin_switch', 0),
    red_packet_coin_type: getVal(configMap, 'red_packet_coin_type', 1),
    milk_subsidy_coin_type: getVal(configMap, 'milk_subsidy_coin_type', 1),
    integral_name: getVal(configMap, 'platform_integral', '平台币'),
    points_name: getVal(configMap, 'platform_points', '积分'),
    box_coin_name: getVal(configMap, 'platform_box_coin', '盲盒币'),
    mining_poll_visible_level: getVal(configMap, 'mining_poll_visible_level', 1),
    game_coin_name: getVal(configMap, 'platform_game_coin', '游戏币'),
    boundless_interval_switch: getVal(configMap, 'boundless_interval_switch', 0),
    king_interval_switch: getVal(configMap, 'king_interval_switch', 0),
    casing_interval_switch: getVal(configMap, 'casing_interval_switch', 0),
    limited_interval_switch: getVal(configMap, 'limited_interval_switch', 0),
    stages_interval_switch: getVal(configMap, 'stages_interval_switch', 0),
  }
}

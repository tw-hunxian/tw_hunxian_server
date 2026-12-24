// 首页数据类型，字段名与 tw_user_frontend 的接口返回保持一致，方便后续替换为真实接口

/** 玩法类型，对应 tw_user_frontend 中 box_type / 卡片 mode */
export type BoxMode = 'BOUNDLESS' | 'LIMITED' | 'STAGES' | 'CASING' | 'KING' | 'TOUCH'

/** 盒套卡片数据 */
export interface BoxItem {
  id: number
  /** 一级玩法 pid：1无限 2一番 3闯关 4盒中盒 6魔王 7对对碰 */
  pid: number
  mode: BoxMode
  name: string
  cover_pic: string
  price: number
  /** 折扣价，有值且有折扣率时展示原价划线 */
  real_price?: number
  discounts_rate?: number
  tag_text?: string
  tag_bg_color?: string
  tag_color?: string
  hot_value: number
  /** 1 表示售罄 */
  is_finish: 0 | 1
  category_id: number
  /** 一番赏：剩余 / 总数 */
  stock?: number
  total_num?: number
  /** 无限 / 魔王 / 盒中盒：最高等级名称与概率 */
  level_name?: string
  level_key?: string
  max_level_probability?: number
  /** 距上次出货（抽数） */
  last_interval?: number
  /** 心愿进度 */
  is_wish_exhibition?: boolean
  light_up_num?: number
  select_goods_total?: number
}

/** 一级玩法分类（带图标三态：未选中灰度 / 选中静态 / 选中动图） */
export interface FirstClassTab {
  name: string
  pid: number
  image_u: string
  image_static: string
  image_active: string
  /** 为 true 时仅跳转不高亮（DIY 入口） */
  skipActive?: boolean
}

/** 二级分类 */
export interface CategoryTab {
  category_id: number
  name: string
}

/** 轮播图 */
export interface BannerItem {
  banner_id: number
  cover_pic: string
}

/** 弹幕：高级中奖记录 */
export interface DanmuItem {
  nickname: string
  avatar: string
  goods_image: string
  level_key: string
}

/** 首页近期热门推荐（recommendList） */
export interface RecommendItem {
  id: number
  box_type: number // 1无限 2一番 3闯关 4盒中盒
  name: string
  cover_pic: string
  price: number
  new_user: number
  weigh?: number
  discounts_rate: number
  real_price: number
}

/** 排序值：default 默认 / desc 价格从高到低 / asc 价格从低到高 */
export type SortValue = 'default' | 'desc' | 'asc'

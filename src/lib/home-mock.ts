// 首页 mock 数据：仅用于还原视觉与布局，后续接入真实接口时整体替换
// 图片均指向 public/static，与 tw_user_frontend 的静态资源路径一致
import type {
  BannerItem,
  BoxItem,
  CategoryTab,
  DanmuItem,
  FirstClassTab,
  RecommendItem,
} from '@/types/home'

/** 平台货币单位（对应 tw_user_frontend 的 PLATFORM_COIN，mock 值） */
export const COIN_UNIT = '幣'

/** 客服在线时间（mock） */
export const KEFU_TIME = '10:00-22:00'

const COVER = '/static/images/home-tab-limited.png'

// 使用有视觉内容的静态图，避免空白背景图造成轮播区域发白
export const bannerList: BannerItem[] = [
  { banner_id: 1, cover_pic: '/static/images/vip-upgrade-banner.png' },
  { banner_id: 2, cover_pic: '/static/images/agentSales-banner.png' },
  { banner_id: 3, cover_pic: '/static/images/vip-bannar-mini.webp' },
]

export const danmuList: DanmuItem[] = [
  { nickname: 'Lucky Kid', avatar: '/static/images/user-default-avatar.png', goods_image: '/static/images/wish.png', level_key: 'A' },
  { nickname: '小魚兒', avatar: '/static/images/user-default-avatar.png', goods_image: '/static/images/wish.png', level_key: 'B' },
  { nickname: 'Mochi', avatar: '/static/images/user-default-avatar.png', goods_image: '/static/images/wish.png', level_key: 'C' },
]

export const hotList: RecommendItem[] = [
  { id: 1, box_type: 2, name: '一番賞示例', cover_pic: '/static/images/home-tab-limited.png', price: 99, new_user: 0, discounts_rate: 0, real_price: 99 },
  { id: 2, box_type: 1, name: '無限賞示例', cover_pic: '/static/images/home-tab-boundless.png', price: 199, new_user: 0, discounts_rate: 0, real_price: 199 },
  { id: 3, box_type: 3, name: '闖關賞示例', cover_pic: '/static/images/home-tab-stages.png', price: 88, new_user: 0, discounts_rate: 0, real_price: 88 },
]

/** 一级玩法，顺序与 tw_user_frontend/src/pages/switch-tab/home/home.vue 一致 */
export const firstClassTabs: FirstClassTab[] = [
  { name: '一番賞', pid: 2, image_u: '/static/images/home-tab-limited-uu.png', image_static: '/static/images/home-tab-limited.png', image_active: '/static/images/home-tab-limited.webp' },
  { name: '魔王賞', pid: 6, image_u: '/static/images/home-tab-mw-uu.png', image_static: '/static/images/home-tab-mw.png', image_active: '/static/images/home-tab-mw.webp' },
  { name: '無限賞', pid: 1, image_u: '/static/images/home-tab-boundless-uu.png', image_static: '/static/images/home-tab-boundless.png', image_active: '/static/images/home-tab-boundless.webp' },
  { name: '闖關賞', pid: 3, image_u: '/static/images/home-tab-stages-uu.png', image_static: '/static/images/home-tab-stages.png', image_active: '/static/images/home-tab-stages.webp' },
  { name: '盒中盒', pid: 4, image_u: '/static/images/home-tab-casing-uu.png', image_static: '/static/images/home-tab-casing.png', image_active: '/static/images/home-tab-casing.webp' },
  { name: '對對碰', pid: 7, image_u: '/static/images/home-tab-ddp-uu.png', image_static: '/static/images/home-tab-ddp.png', image_active: '/static/images/home-tab-ddp.webp' },
]

/** VIP 用户可见的 DIY 入口，插在对对碰之后（对应 syncFirstClassTabs 的逻辑） */
export const diyFirstClassTab: FirstClassTab = {
  name: 'DIY',
  pid: 0,
  image_u: '/static/images/home-tab-diy-uu.png',
  image_static: '/static/images/home-tab-diy.png',
  image_active: '/static/images/home-tab-diy.webp',
  skipActive: true,
}

/** 二级分类：每个一级玩法下共用，首项「全部」由页面补充 */
export const categoryTabs: CategoryTab[] = [
  { category_id: 11, name: '角色' },
  { category_id: 12, name: '手辦' },
  { category_id: 13, name: '周邊' },
]

export const boxList: BoxItem[] = [
  { id: 1, pid: 2, mode: 'LIMITED', name: '魔法少女 一番賞 第一彈', cover_pic: COVER, price: 128, hot_value: 1280, is_finish: 0, category_id: 11, tag_text: 'NEW', tag_bg_color: '#FF4D4F', tag_color: '#FFFFFF', stock: 18, total_num: 30, light_up_num: 3, select_goods_total: 10, is_wish_exhibition: true },
  { id: 2, pid: 1, mode: 'BOUNDLESS', name: '無限賞 星塵系列', cover_pic: COVER, price: 268, real_price: 238, discounts_rate: 0.9, hot_value: 860, is_finish: 0, category_id: 12, level_name: 'SSR', max_level_probability: 1.2, last_interval: 36 },
  { id: 3, pid: 3, mode: 'STAGES', name: '闖關賞 龍之冒險', cover_pic: COVER, price: 88, hot_value: 640, is_finish: 0, category_id: 11, last_interval: 12 },
  { id: 4, pid: 6, mode: 'KING', name: '魔王賞 深淵王座', cover_pic: COVER, price: 999, hot_value: 2100, is_finish: 1, category_id: 13, level_name: 'KING', max_level_probability: 0.5, last_interval: 88 },
  { id: 5, pid: 4, mode: 'CASING', name: '盒中盒 午夜限定', cover_pic: COVER, price: 188, hot_value: 510, is_finish: 0, category_id: 12, level_name: '隱藏', max_level_probability: 2, last_interval: 5 },
  { id: 6, pid: 7, mode: 'TOUCH', name: '對對碰 夏日派對', cover_pic: COVER, price: 58, hot_value: 330, is_finish: 0, category_id: 13 },
  { id: 7, pid: 2, mode: 'LIMITED', name: '一番賞 甜點小鎮', cover_pic: COVER, price: 98, real_price: 78, discounts_rate: 0.8, hot_value: 410, is_finish: 0, category_id: 12, stock: 4, total_num: 20 },
  { id: 8, pid: 3, mode: 'STAGES', name: '闖關賞 機械大戰', cover_pic: COVER, price: 168, hot_value: 720, is_finish: 0, category_id: 13, last_interval: 20 },
  { id: 9, pid: 1, mode: 'BOUNDLESS', name: '無限賞 月光花園', cover_pic: COVER, price: 188, hot_value: 390, is_finish: 0, category_id: 13, level_name: 'SR', max_level_probability: 3.5, last_interval: 9 },
  { id: 10, pid: 6, mode: 'KING', name: '魔王賞 烈焰之心', cover_pic: COVER, price: 666, real_price: 588, discounts_rate: 0.88, hot_value: 1520, is_finish: 0, category_id: 12, level_name: 'KING', max_level_probability: 0.8, last_interval: 41 },
  { id: 11, pid: 4, mode: 'CASING', name: '盒中盒 雪國童話', cover_pic: COVER, price: 128, hot_value: 260, is_finish: 0, category_id: 11, level_name: '稀有', max_level_probability: 6, last_interval: 3 },
  { id: 12, pid: 7, mode: 'TOUCH', name: '對對碰 海底世界', cover_pic: COVER, price: 36, hot_value: 180, is_finish: 0, category_id: 11 },
]

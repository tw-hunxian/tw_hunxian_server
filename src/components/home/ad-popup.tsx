'use client'

import type { ApiResult } from '@/lib/response'
import { useEffect, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'

// 首屏弹层广告，对应 tw_user_frontend 的 pages/components/ad/ad.vue

// 「今日不再弹出」记录：按设备本地日期整体过期，跨天自动失效（对应旧版 checkAndResetTodayNoShowAds）
const TODAY_HIDE_KEY = 'hx-ad-today-no-show'
const ATTR_TYPE_COUPON = 2
const ATTR_TYPE_ALL_PLAY = 100
const PLAY_BOX_TAG: Record<number, string> = {
  1: '無限賞',
  2: '一番賞',
  5: '闖關賞',
  6: '盒中盒',
  8: '魔王賞',
  9: '對對碰',
}

interface AdCouponItem {
  coupon_id: number
  name: string
  attr_type: number
  attr_value: number | string
  min_price: number
  num: number
}

interface AdPlayItem {
  id: number
  box_type: number
  name: string
  cover_pic: string
  price: number
  real_price: number
  discounts_rate: number
}

export interface AdItem {
  ad_id: number
  platform: string
  title: string
  cover_pic: string
  attr_type: number
  attr_value: string
  new_user: number
  attr_value_data: AdCouponItem[] | AdPlayItem[]
}

function readTodayHidden(): number[] {
  try {
    const raw = window.localStorage.getItem(TODAY_HIDE_KEY)
    if (!raw)
      return []
    const saved = JSON.parse(raw) as { date: string, ids: number[] }
    return saved.date === new Date().toDateString() ? saved.ids : []
  }
  catch {
    return []
  }
}

function addTodayHidden(adId: number) {
  try {
    const ids = readTodayHidden()
    if (!ids.includes(adId))
      ids.push(adId)
    window.localStorage.setItem(TODAY_HIDE_KEY, JSON.stringify({ date: new Date().toDateString(), ids }))
  }
  catch {
    // 隐私模式禁止写入时忽略，不影响弹层展示
  }
}

// 领取优惠券：与旧版一致，不等待结果就关闭弹层，仅成功时提示
function claimCoupon(adId: number, onToast: (msg: string) => void) {
  const token = getStoredToken()
  void fetch('/api/client/user/adCouponReceive', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ ad_id: adId }),
    cache: 'no-store',
  })
    .then(res => res.json() as Promise<ApiResult<null>>)
    .then((body) => {
      if (body.code === 0)
        onToast('您已成功領取優惠券')
    })
    .catch(() => {})
}

// 优惠券与新人玩法共用的三段式底图（老版 ad-newp-body-*）；PWA 端由外层 .is-pwa class 在 CSS 里换成 -pwa 切图
function AdFrameBg() {
  return (
    <div className="hx-ad-coupon-bg" aria-hidden="true">
      <div className="hx-ad-coupon-bg-top" />
      <div className="hx-ad-coupon-bg-center" />
      <div className="hx-ad-coupon-bg-bottom" />
    </div>
  )
}

// 复刻 wot 的 wd-icon close-circle（字体 \e72b）：空心圆 + 中间实心 ×，颜色 #bfbfbf
function AdCloseIcon() {
  return (
    <svg viewBox="0 -896 1024 1024" aria-hidden="true">
      <path transform="scale(1 -1)" fill="#bfbfbf" d="M960 384Q960 262 899 158Q839 57 738 -3Q634 -64 512.0 -64.0Q390 -64 286 -3Q185 57 125 158Q64 262 64.0 384.0Q64 506 125 610Q185 711 286 771Q390 832 512.0 832.0Q634 832 738 771Q839 711 899 610Q960 506 960 384ZM512 0Q616 0 706 52Q793 103 844 190Q896 280 896.0 384.0Q896 488 844 578Q793 665 706 716Q616 768 512.0 768.0Q408 768 318 716Q231 665 180 578Q128 488 128.0 384.0Q128 280 180 190Q231 103 318 52Q408 0 512 0ZM364 191 319 236 467 384 319 532 364 577 512 429 660 577 705 532 557 384 705 236 660 191 512 339Z" />
    </svg>
  )
}

// 复刻 wd-checkbox shape="square"：16px 方框、2px #dcdcdc 边框、4px 圆角；选中为主题色 #FFE809 底 + 白色对勾（字体 \e652）
function AdCheckbox({ checked, onChange }: { checked: boolean, onChange: (value: boolean) => void }) {
  return (
    <label className="hx-ad-check">
      <input className="hx-ad-check-input" type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span className={`hx-ad-check-shape${checked ? ' is-checked' : ''}`}>
        {checked && (
          <svg className="hx-ad-check-icon" viewBox="0 -896 1024 1024" aria-hidden="true">
            <path transform="scale(1 -1)" fill="currentColor" d="M860 531ZM860 531 465 136Q449 121 428 117L420 116H412Q385 118 366 136L169 334Q150 354 150.5 382.5Q151 411 170.5 431.0Q190 451 218.5 451.5Q247 452 268 432L416 285L761 630Q781 650 810.0 650.0Q839 650 859.5 629.5Q880 609 880.0 580.5Q880 552 860 531Z" />
          </svg>
        )}
      </span>
      <span className="hx-ad-check-txt">今日不再彈出</span>
    </label>
  )
}

export function AdPopup({ onNeedLogin, onToast, onDone }: {
  onNeedLogin: () => void
  onToast: (message: string) => void
  /** 新人券领取或新人玩法「去參與」后触发，由首页切回一番賞（对应旧版 dosomething） */
  onDone: () => void
}) {
  const [list, setList] = useState<AdItem[]>([])
  const [current, setCurrent] = useState(0)
  const [visible, setVisible] = useState(false)
  const [todayHide, setTodayHide] = useState(false)

  useEffect(() => {
    let ignore = false
    const token = getStoredToken()
    // 带 token 时后端会排除该用户已领取的优惠券广告
    fetch('/api/client/global/adList?type=1&page=1&page_size=20', {
      cache: 'no-store',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then(res => res.json() as Promise<ApiResult<{ list: AdItem[] }>>)
      .then((body) => {
        if (ignore || body.code !== 0)
          return
        const hidden = readTodayHidden()
        const next = (body.data?.list ?? []).filter(item => !hidden.includes(item.ad_id))
        setList(next)
        setCurrent(0)
        setVisible(next.length > 0)
      })
      .catch(() => {})
    return () => {
      ignore = true
    }
  }, [])

  const ad = list[current]

  // 对应旧版 handleAdClose：勾选「今日不再弹出」或领券后记入当天隐藏，再切到队列下一条
  function closeCurrent(markHidden: boolean) {
    if (markHidden && ad)
      addTodayHidden(ad.ad_id)
    setTodayHide(false)
    if (current < list.length - 1) {
      setCurrent(current + 1)
      return
    }
    setVisible(false)
  }

  // 对应旧版 handleNewUserCouponClose：新人券与新人玩法关闭后整个队列都不再展示
  function closeAll() {
    if (ad)
      addTodayHidden(ad.ad_id)
    setTodayHide(false)
    setVisible(false)
    onDone()
  }

  function handleCouponClaim() {
    if (!ad)
      return
    // 未登录先弹登录，不关闭广告，登录后可再次点击领取
    if (!getStoredToken()) {
      onNeedLogin()
      return
    }
    claimCoupon(ad.ad_id, onToast)
    if (ad.attr_type === ATTR_TYPE_COUPON && ad.new_user === 1)
      closeAll()
    else
      closeCurrent(true)
  }

  if (!visible || !ad)
    return null

  const isCoupon = ad.attr_type === ATTR_TYPE_COUPON
  const isAllPlay = ad.attr_type === ATTR_TYPE_ALL_PLAY
  // 老版 isPWA：仅优惠券弹层区分宽度与底图，玩法弹层固定 674rpx
  const isPwa = ad.platform === 'pwa'

  // 优惠券弹层不套白色卡片，整体用老版三段切图拼成的底图
  if (isCoupon) {
    const coupons = ad.attr_value_data as AdCouponItem[]
    // 老版规则：恰好 4 张券用 2 列，其余 3 列
    const couponCols = coupons.length === 4 ? 2 : 3
    return (
      <div className="hx-ad-overlay">
        <div className={`hx-ad-coupon-frame${isPwa ? ' is-pwa' : ''}`}>
          <AdFrameBg />
          <div className="hx-ad-coupon-tip">領取後，您將在有效期內暢享如下優惠</div>
          <div className="hx-ad-coupon-scroll">
            <div className={`hx-ad-coupon-list is-cols-${couponCols}`}>
              {coupons.map((coupon, index) => (
                <div key={`${coupon.coupon_id}-${index}`} className="hx-ad-coupon-item">
                  {/* 券面底图 newfl-coupon.png 按 112% 高宽比撑开，上 62.5% 为面额，下 37.5% 为门槛 */}
                  <div className="hx-ad-coupon-face">
                    <div className="hx-ad-coupon-top">
                      <div className="hx-ad-coupon-value">
                        {coupon.attr_type === 1 && 'NT$'}
                        <span className="hx-ad-coupon-num">{Number(coupon.attr_value)}</span>
                        {coupon.attr_type === 2 && '折'}
                      </div>
                      <div className="hx-ad-coupon-name">{coupon.name}</div>
                    </div>
                    <div className="hx-ad-coupon-bottom">
                      <div className="hx-ad-coupon-min">
                        滿
                        {Number(coupon.min_price)}
                        可用
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <button type="button" className="hx-ad-coupon-btn" onClick={handleCouponClaim}>領取</button>
          <button type="button" className="hx-ad-coupon-close" aria-label="關閉" onClick={() => closeCurrent(false)}>
            <AdCloseIcon />
          </button>
        </div>
      </div>
    )
  }

  // 新人玩法：与优惠券同一套三段底图，674rpx 宽，无提示语；底部「去參與」为切图按钮
  if (isAllPlay) {
    return (
      <div className="hx-ad-overlay">
        <div className="hx-ad-coupon-frame hx-ad-play-frame">
          <AdFrameBg />
          <div className="hx-ad-play-scroll">
            <div className="hx-ad-play-grid">
              {(ad.attr_value_data as AdPlayItem[]).map((play, index) => (
                <div key={`${play.box_type}-${play.id}-${index}`} className="hx-ad-play-item" onClick={() => onToast('賞品詳情頁尚未接入')}>
                  <div className="hx-ad-play-cover">
                    <img src={play.cover_pic} alt="" />
                    {PLAY_BOX_TAG[play.box_type] && <span className="hx-ad-play-tag">{PLAY_BOX_TAG[play.box_type]}</span>}
                  </div>
                  <div className="hx-ad-play-body">
                    <div className="hx-ad-play-name">{play.name}</div>
                    {Boolean(play.price) && (
                      <div className="hx-ad-play-price-row">
                        <span className="hx-ad-play-unit">NT$</span>
                        <span className="hx-ad-play-price">{Number(play.real_price)}</span>
                        {play.discounts_rate > 0 && <span className="hx-ad-play-origin">{`NT$${Number(play.price)}`}</span>}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <button type="button" className="hx-ad-play-go" onClick={closeAll}>
            <img src="/static/images/newfl-go.png" alt="去參與" />
          </button>
          <button type="button" className="hx-ad-coupon-close" aria-label="關閉" onClick={() => closeCurrent(todayHide)}>
            <AdCloseIcon />
          </button>
        </div>
      </div>
    )
  }

  // 普通图片广告：无白卡片，整屏居中展示，底部「今日不再弹出」与关闭图标
  return (
    <div className="hx-ad-overlay">
      <div className="hx-ad-image-page">
        <div className="hx-ad-image-wrap">
          {/* 活动页尚未迁移，点击先给提示 */}
          <img className="hx-ad-image" src={ad.cover_pic} alt="" onClick={() => onToast('活動頁面尚未接入')} />
        </div>
        <AdCheckbox checked={todayHide} onChange={setTodayHide} />
        <button type="button" className="hx-ad-close-gray" aria-label="關閉" onClick={() => closeCurrent(todayHide)}>
          <AdCloseIcon />
        </button>
      </div>
    </div>
  )
}

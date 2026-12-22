'use client'

import type { ApiResult } from '@/lib/response'
import type { BannerItem } from '@/types/home'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import { BottomTabbar } from '@/components/home/bottom-tabbar'
import { MediaSwiper } from '@/components/home/media-swiper'

const r = (value: number) => `calc(${value} * var(--rpx))` // 设计稿 750 基准换算
// 与旧版 com-navbar :height="60" + content-box 一致（padding 不吃进 60）
const NAV_CONTENT_HEIGHT = 60

interface InitConfig {
  is_show_open_roll: number | string
  is_monopoly_switch: number | string
}

interface BenefitEntry {
  title: string
  icon: string
  /** 有值时按 initConfig 开关显隐，与旧版 usePermission 一致 */
  permission?: 'ROLL_ENTER' | 'MONOPOLY_SWITCH'
  /** 已迁子页路径；无则 toast 占位 */
  url?: string
}

// 入口顺序与切图对齐旧版 benefit.vue；已迁子页走 url，其余仍 toast
const BENEFIT_LIST: BenefitEntry[] = [
  { title: 'Roll房', icon: '/static/images/benefit-roll.png', permission: 'ROLL_ENTER', url: '/roll/list' },
  { title: '每日紅利', icon: '/static/images/benefit-mrhl.png', url: '/rebate' },
  { title: '優惠券', icon: '/static/images/benefit-yhq.png', url: '/coupon' },
  { title: '積分小屋', icon: '/static/images/benefit-jfxw.png', url: '/vip/points' },
  { title: '大富翁', icon: '/static/images/benefit-dfw.png', permission: 'MONOPOLY_SWITCH' },
  { title: '積分商城', icon: '/static/images/benefit-jfsc.png', url: '/vip/mall' },
]

async function fetchClientApi<T>(path: string, headers?: Record<string, string>): Promise<T | null> {
  try {
    const res = await fetch(path, { cache: 'no-store', headers })
    const body = (await res.json()) as ApiResult<T>
    return body.code === 0 ? body.data : null
  }
  catch {
    return null
  }
}

export function BenefitPage() {
  const router = useRouter()
  const [banners, setBanners] = useState<BannerItem[]>([])
  const [initConfig, setInitConfig] = useState<InitConfig | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [loginOpen, setLoginOpen] = useState(false)
  // PC 壳 iframe 内给导航加左右 padding，对应旧版 com-navbar 的 isPc → px-4
  const [inPcShell, setInPcShell] = useState(false)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const monopolyLock = useRef(false) // 防止连点重复请求 lists

  useEffect(() => {
    setInPcShell(globalThis.frameElement?.tagName === 'IFRAME')
  }, [])

  useEffect(() => {
    fetchClientApi<{ list: BannerItem[] }>('/api/client/global/bannerList?position_id=6&channel=16')
      .then((data) => { if (data?.list) setBanners(data.list) })
    fetchClientApi<InitConfig>('/api/client/global/initConfig')
      .then((data) => { if (data) setInitConfig(data) })
  }, [])

  const visibleList = useMemo(() => {
    return BENEFIT_LIST.filter((item) => {
      if (!item.permission) return true
      if (!initConfig) return false // 配置未到前不展示带开关的入口，避免闪一下再消失
      if (item.permission === 'ROLL_ENTER')
        return Number(initConfig.is_show_open_roll) === 1
      if (item.permission === 'MONOPOLY_SWITCH')
        return Number(initConfig.is_monopoly_switch) === 1
      return true
    })
  }, [initConfig])

  function showToast(message: string) {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 1500)
  }

  // 大富翁：先登录，再调 lists 校验活动；成功后进 /monopoly
  async function handleMonopoly() {
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    if (monopolyLock.current) return
    monopolyLock.current = true
    try {
      const res = await fetch('/api/client/monopoly/lists', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      })
      const body = (await res.json()) as ApiResult<unknown>
      if (body.code === 0) {
        router.push('/monopoly')
        return
      }
      // 开关关闭 / 无活动时不跳转，把后端文案提示出来
      showToast(body.msg || '活動未開啟')
    }
    catch {
      showToast('系統繁忙,請稍後重試')
    }
    finally {
      monopolyLock.current = false
    }
  }

  function handleMenuClick(item: BenefitEntry) {
    if (item.permission === 'MONOPOLY_SWITCH') {
      void handleMonopoly()
      return
    }
    if (item.url) {
      router.push(item.url)
      return
    }
    showToast(`${item.title}頁尚未接入`)
  }

  return (
    <div className="hx-shell" style={{ backgroundColor: '#f4f3f3' }}>
      {/* 对齐旧版 com-navbar：transparent、height=60、safeAreaInsetTop、content-box */}
      <header
        className="relative shrink-0"
        style={{
          boxSizing: 'content-box',
          height: NAV_CONTENT_HEIGHT,
          paddingTop: 'env(safe-area-inset-top)',
          paddingLeft: inPcShell ? 16 : 0,
          paddingRight: inPcShell ? 16 : 0,
        }}
      >
        <div
          className="flex h-full items-center"
          style={{ gap: r(20), paddingLeft: 15, paddingRight: 15 }}
        >
          {/* w-20% + widthFix：定宽按比例出高度，与旧版 image mode=widthFix 一致 */}
          <img
            src="/static/images/logo.png"
            alt="魂限一番"
            style={{ width: '20%', height: 'auto', flexShrink: 0 }}
          />
        </div>
      </header>

      <div className="hx-scroll">
        {/* 福利轮播比例为 44%，与首页 83% 不同，不用 hx-swiper-wrap */}
        <div className="relative w-full" style={{ paddingBottom: '44%' }}>
          <div className="absolute inset-0">
            <MediaSwiper list={banners} onClick={() => showToast('活動頁面尚未接入')} />
          </div>
        </div>

        <div
          className="grid grid-cols-2"
          style={{
            gap: `${r(26)} ${r(16)}`,
            padding: r(24),
            paddingBottom: 54,
          }}
        >
          {visibleList.map(item => (
            <div
              key={item.title}
              className="relative w-full cursor-pointer"
              style={{ paddingBottom: '54.7%' }}
              onClick={() => handleMenuClick(item)}
            >
              <img
                className="absolute inset-0 size-full object-contain"
                src={item.icon}
                alt={item.title}
              />
            </div>
          ))}
        </div>
      </div>

      <BottomTabbar active="benefit" />

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => setLoginOpen(false)}
      />

      {toast && <div className="hx-toast">{toast}</div>}
    </div>
  )
}

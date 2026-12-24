'use client'

import type { CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { BottomTabbar } from '@/components/home/bottom-tabbar'
import type { ClientUserInfo } from '@/components/auth/login-modal'
import { fetchUserInfo, getStoredToken, LoginModal } from '@/components/auth/login-modal'
import { RechargeModal } from '@/components/pay/recharge-modal'
import { COIN_UNIT } from '@/lib/home-mock'
import type { ApiResult } from '@/lib/response'

// 平台积分名称（对应 configStore.platformConfig.POINTS），接入配置接口后替换
const POINTS_NAME = '積分'
// 游客不展示的权限入口（对应 usePermission），接入配置后替换；当前按开启展示
const PERM = { RECHARGE_SWITCH: true, GIVE: true }

// VIP 进度尚未迁移（依赖 VIP 接口），暂用 mock 数据；仅 vip_level 取自真实用户信息
const MOCK_VIP = {
  exist_next_level: 1,
  upgrade_points: 5000,
  upgrade_vip_level: 3,
  points: 3200,
  vip_level: 2,
}

const r = (value: number) => `calc(${value} * var(--rpx))` // 设计稿 750 基准换算
const formatNumber = (value: number) => value.toLocaleString('en-US') // 对应 numeral '0,0'
const fontOutfit: CSSProperties = { fontFamily: 'var(--font-outfit)' }

const ORDER_LIST = [
  { name: '全部', icon: '/static/images/my-order-2.png', href: '/order?status=0' },
  { name: '待發貨', icon: '/static/images/my-order-3.png', href: '/order?status=1' },
  { name: '已發貨', icon: '/static/images/my-order-4.png', href: '/order?status=2' },
  { name: '已完成', icon: '/static/images/my-order-1.png', href: '/order?status=3' },
]

const SERVICE_LIST = [
  { name: '贈送記錄', icon: '/static/images/my-other-1.png', permission: 'GIVE' as const, href: '/give/record' },
  { name: '收貨地址', icon: '/static/images/my-other-2.png', href: '/address' },
  { name: '兌換碼', icon: '/static/images/my-other-3.png', action: 'exchange' as const },
  { name: '優惠券', icon: '/static/images/my-other-4.png', href: '/coupon' },
  { name: '流水排行', icon: '/static/images/my-other-5.png', href: '/rank' },
  { name: '心願訂單', icon: '/static/images/my-other-6.png', href: '/wish/order' },
]

const VIP_TABS = [
  { name: '升級有禮', icon: '/static/images/my-viptab-1.png', href: '/vip/upgrade' },
  { name: `${POINTS_NAME}小屋`, icon: '/static/images/my-viptab-2.png', href: '/vip/points' },
  { name: '我的勛章', icon: '/static/images/my-viptab-3.png', href: '/vip/medal' },
  { name: `${POINTS_NAME}商城`, icon: '/static/images/my-viptab-4.png', href: '/vip/mall' },
  { name: '展館', icon: '/static/images/my-viptab-5.png', href: '/exhibition' },
]

export function MyPage() {
  const router = useRouter()
  const [exchangeOpen, setExchangeOpen] = useState(false)
  const [exchangeCode, setExchangeCode] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const [loginOpen, setLoginOpen] = useState(false)
  const [rechargeOpen, setRechargeOpen] = useState(false)
  const [userInfo, setUserInfo] = useState<ClientUserInfo | null>(null)
  const [unreadCount, setUnreadCount] = useState(0) // 对齐 settingStore.unreadMsgCount

  // 页面加载时用本地 token 恢复登录态（对应旧版 userStore.updateUserInfo）
  useEffect(() => {
    const token = getStoredToken()
    if (!token) return
    fetchUserInfo(token).then(setUserInfo).catch(() => setUserInfo(null))
    // 未读数：对齐旧版我的页铃铛角标；未登录接口返回 0
    fetch('/api/client/global/unreadMsgCount', {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(res => res.json() as Promise<ApiResult<{ unread_count: number }>>)
      .then(body => setUnreadCount(body.code === 0 ? (body.data?.unread_count ?? 0) : 0))
      .catch(() => setUnreadCount(0))
  }, [])

  const user = userInfo ? { ...userInfo, avatar: userInfo.avatar || '/static/images/user-default-avatar.png' } : null
  const vip = { ...MOCK_VIP, vip_level: user ? user.vip_level : MOCK_VIP.vip_level }
  // 距离下一级还需经验值：升级点数大于当前点数时才显示差额
  const stillNeeded = vip.upgrade_points > vip.points ? vip.upgrade_points - vip.points : 0

  function showToast(message: string) {
    setToast(message)
    setTimeout(() => setToast(null), 1500)
  }

  // 未登录时点击入口不做任何操作（与旧版一致，仅登录后可用）
  function handleServiceClick(item: (typeof SERVICE_LIST)[number]) {
    if (!user) return
    if (item.action === 'exchange') {
      setExchangeOpen(true)
      return
    }
    if (item.href) router.push(item.href)
  }

  // 对齐旧 handleUserInfo：已登录进個人資料，未登录弹登录
  function handleUserInfo() {
    if (!user) {
      setLoginOpen(true)
      return
    }
    router.push('/user')
  }

  function handleCopyCode() {
    if (!user?.code) return
    navigator.clipboard?.writeText(user.code).then(() => showToast('複製成功')).catch(() => showToast('複製失敗'))
  }

  // 对齐旧 handleRecharge：打开储值弹窗（第三方支付暂未接入）
  function handleRecharge() {
    if (!user) {
      setLoginOpen(true)
      return
    }
    setRechargeOpen(true)
  }

  async function handleExchange() {
    if (!exchangeCode.trim()) {
      showToast('請輸入兌換碼')
      return
    }
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    try {
      const res = await fetch('/api/client/user/bindInviteCode', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ invite_code: exchangeCode.trim() }),
        cache: 'no-store',
      })
      const json = (await res.json()) as { code: number, msg?: string }
      if (json.code === 0) {
        showToast('兌換成功')
        setExchangeOpen(false)
        setExchangeCode('')
      }
      else {
        showToast(json.msg || '兌換失敗')
      }
    }
    catch {
      showToast('兌換失敗')
    }
  }

  return (
    <div
      className="hx-shell"
      style={{
        backgroundColor: '#F8F8F8',
        backgroundImage: "url('/static/images/my-bg-new.png')",
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
      }}
    >
      {/* 顶部：消息 + 设置；对齐旧 my.vue com-navbar #right */}
      <header className="flex shrink-0 items-center justify-end px-[15px]" style={{ height: 60, gap: r(40) }}>
        <div className="hx-bell" onClick={() => router.push('/notice')} role="button" tabIndex={0}>
          <img src="/static/images/my-notic.png" alt="消息" />
          {unreadCount > 0 && <span className="hx-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>}
        </div>
        <img
          src="/static/images/my-option.png"
          alt="設置"
          style={{ width: r(38), height: r(38), cursor: 'pointer' }}
          onClick={() => router.push('/options')}
        />
      </header>

      <div className="hx-scroll">
        <div className="box-border" style={{ paddingBottom: 54 }}>
          {/* 用户信息区：对齐旧 my.vue 头像/ID复制/VIP規則 */}
          <div className="flex items-end" style={{ paddingBottom: r(20), paddingLeft: r(30) }}>
            <div className="relative flex flex-col items-center" style={{ cursor: 'pointer' }} onClick={handleUserInfo}>
              {user && user.vip_level > 0 && (
                <img src="/static/images/my-crown.png" alt="" style={{ width: r(90), height: r(68), marginBottom: r(-20) }} />
              )}
              <img
                src={user ? user.avatar : '/static/images/user-default-avatar.png'}
                alt=""
                className="rounded-full border-2 border-black bg-white object-cover"
                style={{ width: r(145), height: r(145) }}
              />
            </div>

            {user
              ? (
                  <div className="flex flex-1 flex-col" style={{ gap: r(10), paddingLeft: r(30), paddingRight: r(30) }}>
                    <div className="flex items-end" style={{ gap: r(12) }}>
                      <div className="line-clamp-1 break-all font-semibold" style={{ fontSize: r(36), lineHeight: 1 }}>
                        {user.nickname}
                      </div>
                      {/* 对齐 wd-text + file-copy：点整段复制 */}
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: r(6),
                          marginLeft: r(20),
                          padding: 0,
                          border: 'none',
                          background: 'transparent',
                          cursor: 'pointer',
                          fontSize: r(20),
                          fontWeight: 600,
                          color: '#000',
                          lineHeight: 1,
                        }}
                      >
                        {`ID: ${user.code} `}
                        <svg width="11" height="11" viewBox="0 0 24 24" aria-hidden style={{ flexShrink: 0 }}>
                          <path fill="#000" d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z" />
                        </svg>
                      </button>
                    </div>
                    <div className="flex flex-col" style={{ gap: r(10) }}>
                      <div className="flex items-end justify-between" style={{ marginTop: r(6) }}>
                        <div className="hx-vip-stroke" data-text={`VIP ${vip.vip_level}`} style={{ fontSize: r(32), lineHeight: 1, fontFamily: 'var(--font-title)' }}>
                          {`VIP ${vip.vip_level}`}
                        </div>
                        <button
                          type="button"
                          onClick={() => router.push('/article?id=22')}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: r(10),
                            padding: 0,
                            border: 'none',
                            background: 'transparent',
                            cursor: 'pointer',
                            fontSize: r(24),
                            fontWeight: 600,
                            color: '#000',
                          }}
                        >
                          VIP規則
                          <img src="/static/images/my-arrow.png" alt="" style={{ width: r(34), height: r(26) }} />
                        </button>
                      </div>
                      <div className="overflow-hidden rounded-full bg-[#fff7db]" style={{ marginTop: r(6), height: r(10) }}>
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#fc9b00] to-[#030201] transition-all duration-300"
                          style={{
                            width: `${(vip.exist_next_level === 0 ? 1 : vip.points / vip.upgrade_points) * 100}%`,
                          }}
                        />
                      </div>
                      <div style={{ ...fontOutfit, fontSize: r(24) }}>
                        {vip.exist_next_level === 1
                          ? `需要${stillNeeded}經驗值 升級到VIP${vip.upgrade_vip_level}`
                          : '恭喜您，已達到最高等級'}
                      </div>
                    </div>
                  </div>
                )
              : (
                  <div className="flex flex-1 cursor-pointer self-center" style={{ paddingLeft: r(30), paddingRight: r(30) }} onClick={handleUserInfo}>
                    <div className="font-bold" style={{ fontSize: r(36) }}>點擊登錄</div>
                  </div>
                )}
          </div>

          {/* 余额卡片（仅登录后展示，对应 v-if userInfo.token） */}
          {user && (
            <div className="relative mx-auto" style={{ height: r(223), width: r(689) }}>
              <img
                src="/static/images/my-balance-bg-mini.png"
                alt=""
                className="size-full"
                style={{ objectFit: 'fill' }}
              />
              <div className="absolute" style={{ left: r(30), top: r(60) }}>
                <div className="font-semibold text-white" style={{ fontSize: r(28) }}>
                  {`我的${COIN_UNIT}數量`}
                </div>
                <img
                  src="/static/images/custom-tab-line.png"
                  alt=""
                  className="absolute left-1/2 -translate-x-1/2"
                  style={{ width: r(82), height: r(18), bottom: -6 }}
                />
              </div>
              <div
                className="absolute bottom-0 left-0 box-border flex w-full items-center justify-between"
                style={{ paddingLeft: r(30), paddingRight: r(30), paddingBottom: r(24) }}
              >
                <div className="flex items-center text-white" style={{ ...fontOutfit, fontSize: r(50), lineHeight: 1, gap: r(10) }}>
                  {formatNumber(user.integral)}
                </div>
                <div className="grid grid-cols-2 font-semibold text-black" style={{ gap: r(20), fontSize: r(24) }}>
                  <div
                    className="cursor-pointer rounded-full bg-white text-center"
                    style={{ width: r(150), paddingTop: r(16), paddingBottom: r(16) }}
                    onClick={() => router.push('/rebate')}
                  >
                    每日紅利
                  </div>
                  {PERM.RECHARGE_SWITCH && (
                    <div
                      className="cursor-pointer rounded-full bg-[#FFEA4B] text-center"
                      style={{ paddingTop: r(16), paddingBottom: r(16) }}
                      onClick={handleRecharge}
                    >
                      儲值
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 已登录后的 VIP 快捷入口（对应 v-if userInfo.token 下的 5 格入口） */}
          {user && (
            <div className="grid grid-cols-5 justify-between" style={{ marginTop: r(30), paddingLeft: r(30), paddingRight: r(30), fontSize: r(24) }}>
              {VIP_TABS.map(item => (
                <div
                  key={item.name}
                  className="flex flex-col items-center"
                  style={{ gap: r(10) }}
                  onClick={() => {
                    // 未接入口保持空；我的勛章跳转对齐旧 my.vue
                    if (item.href) router.push(item.href)
                  }}
                >
                  <img src={item.icon} alt="" style={{ width: r(100), height: r(100) }} />
                  <div>{item.name}</div>
                </div>
              ))}
            </div>
          )}

          {/* 我的订单 */}
          <div className="relative bg-white" style={{ margin: `${r(30)} ${r(30)} 0`, borderRadius: r(22) }}>
            <div className="flex items-center" style={{ padding: r(30) }}>
              <div className="font-bold text-[#001B2E]" style={{ fontSize: r(30) }}>我的訂單</div>
            </div>
            <div className="grid grid-cols-4" style={{ gap: r(40), padding: `${r(10)} ${r(30)} ${r(30)}` }}>
              {ORDER_LIST.map(item => (
                <div
                  key={item.name}
                  className="flex flex-col items-center"
                  onClick={() => router.push(item.href)} // 对齐旧 my.vue status=0..3
                >
                  <img src={item.icon} alt="" style={{ width: r(53), height: r(53) }} />
                  <div className="font-medium text-[#001B2E]" style={{ marginTop: r(10), fontSize: r(22) }}>{item.name}</div>
                </div>
              ))}
            </div>
          </div>

          {/* 其他服务 */}
          <div className="relative bg-white" style={{ margin: `${r(30)} ${r(30)} 0`, borderRadius: r(22) }}>
            <div className="flex items-center" style={{ padding: r(30) }}>
              <div className="font-bold text-[#001B2E]" style={{ fontSize: r(30) }}>其他服務</div>
            </div>
            <div className="grid grid-cols-4" style={{ gap: r(40), padding: `${r(10)} ${r(30)} ${r(30)}` }}>
              {SERVICE_LIST
                .filter(item => !item.permission || PERM[item.permission])
                .map(item => (
                  <div key={item.name} className="flex flex-col items-center" onClick={() => handleServiceClick(item)}>
                    <img src={item.icon} alt="" style={{ width: r(53), height: r(53) }} />
                    <div className="font-medium text-[#001B2E]" style={{ marginTop: r(10), fontSize: r(22) }}>{item.name}</div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </div>

      {/* 兑换码底部弹层（对齐旧 my.vue + layouts theme：buttonPrimaryBgColor #FFCB10） */}
      {exchangeOpen && (
        <div className="hx-overlay" style={{ alignItems: 'flex-end' }} onClick={() => setExchangeOpen(false)}>
          <div
            className="w-full bg-white"
            style={{
              paddingBottom: r(60),
              borderTopLeftRadius: r(24),
              borderTopRightRadius: r(24),
            }}
            onClick={e => e.stopPropagation()}
          >
            <div className="text-center font-bold" style={{ padding: r(24), fontSize: r(24), color: '#000' }}>
              兌換碼
            </div>
            <div className="flex flex-col" style={{ gap: r(40), padding: r(24) }}>
              {/* 对齐旧 wd-input：仅底部分割线 #dadada，无四周边框 */}
              <input
                value={exchangeCode}
                onChange={e => setExchangeCode(e.target.value)}
                placeholder="請輸入兌換碼"
                className="w-full outline-none"
                style={{
                  appearance: 'none',
                  WebkitAppearance: 'none',
                  boxSizing: 'border-box',
                  height: r(68),
                  padding: 0,
                  margin: 0,
                  border: 'none',
                  borderRadius: 0,
                  borderBottom: '1px solid #dadada',
                  boxShadow: 'none',
                  background: 'transparent',
                  fontSize: r(28),
                  color: '#000',
                  lineHeight: 1,
                }}
              />
              <button
                type="button"
                onClick={handleExchange}
                style={{
                  appearance: 'none',
                  width: '100%',
                  height: r(80),
                  border: 'none',
                  borderRadius: 999,
                  background: '#FFCB10', // 旧 wd-button primary
                  color: '#000000',
                  fontSize: r(28),
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                確認兌換
              </button>
            </div>
            {/* 对齐 .welfare-tips / .tips-content：16rpx + gap 10rpx */}
            <div style={{ padding: r(20), color: '#a1a1a1' }}>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: r(10),
                  alignItems: 'center',
                  fontSize: r(16),
                  lineHeight: 1.5,
                }}
              >
                <div>憑兌換碼可以兌換專屬福利</div>
                <div>最終解釋權為官方所有</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 登录弹层（对应旧版 uni.$u.showLogin 全屏弹层） */}
      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={(loggedUser) => {
          setUserInfo(loggedUser)
          setLoginOpen(false)
        }}
      />

      <RechargeModal
        open={rechargeOpen}
        unit={COIN_UNIT}
        onClose={() => setRechargeOpen(false)}
        onNeedLogin={() => {
          setRechargeOpen(false)
          setLoginOpen(true)
        }}
        onToast={showToast}
      />

      {toast && <div className="hx-toast">{toast}</div>}

      <BottomTabbar active="my" />
    </div>
  )
}

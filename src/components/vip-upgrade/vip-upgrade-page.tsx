'use client'

import type { CSSProperties, ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import { CardVip } from '@/components/vip-points/card-vip'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`
const POINTS_NAME = '積分'
const fontOutfit: CSSProperties = { fontFamily: 'var(--font-outfit)' }

type LevelReward = {
  vip_level_reward_id: number
  reward_type: number
  reward_value: number
  num: number
  name?: string
}

type VipTaskItem = {
  vip_level_id: number
  vip_level: number
  consume_lower: number
  icon: string
  upgrade_status: number // 0不可 1可升级 2积分不足 3已完成
  level_reward: LevelReward[]
}

async function authJson<T>(path: string, init?: RequestInit) {
  const token = getStoredToken()
  const res = await fetch(path, {
    ...init,
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  })
  if (res.status === 401) return { ok: false, unauthorized: true as const, data: null as T | null, msg: '請先登入' }
  const body = (await res.json()) as ApiResult<T>
  return { ok: body.code === 0, unauthorized: false as const, data: body.code === 0 ? body.data : null, msg: body.msg }
}

// 对齐旧 font-stroke：底层描边层 + 上层实心字，避免 WebkitTextStroke 吃字心
function StrokeText({
  text,
  strokeWidth = 2,
  strokeColor = '#000',
  color,
  fontSize,
  fontWeight = 900,
  style,
  className,
}: {
  text: string
  strokeWidth?: number
  strokeColor?: string
  color: string
  fontSize?: string
  fontWeight?: number | string
  style?: CSSProperties
  className?: string
}) {
  const textStyle: CSSProperties = {
    fontSize,
    fontWeight,
    lineHeight: 1,
    whiteSpace: 'nowrap',
  }
  return (
    <span
      className={className}
      style={{ position: 'relative', display: 'inline-grid', zIndex: 0, ...style }}
    >
      <span
        aria-hidden
        style={{
          ...textStyle,
          gridArea: '1 / 1',
          color: 'transparent',
          WebkitTextStroke: `${strokeWidth}px ${strokeColor}`,
          pointerEvents: 'none',
        }}
      >
        {text}
      </span>
      <span style={{ ...textStyle, gridArea: '1 / 1', position: 'relative', zIndex: 1, color }}>
        {text}
      </span>
    </span>
  )
}

// 对齐旧 CustomAutoScroll：内容超出时横向无缝滚动
function AutoScroll({
  children,
  speed = 40,
  gap = 50,
  fontSize,
}: {
  children: ReactNode
  speed?: number
  gap?: number // rpx
  fontSize?: string
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const measureRef = useRef<HTMLDivElement>(null)
  const [scroll, setScroll] = useState<{ duration: number, contentWidth: number, gapPx: number } | null>(null)

  const checkScroll = useCallback(() => {
    const container = containerRef.current
    const measure = measureRef.current
    if (!container || !measure) return
    const containerWidth = container.clientWidth
    const contentWidth = measure.scrollWidth
    if (contentWidth > containerWidth) {
      // --rpx = 100vw/750，用视口宽度换算 gap（rpx → px）
      const gapPx = (document.documentElement.clientWidth / 750) * gap
      setScroll({
        duration: (contentWidth + gapPx) / speed,
        contentWidth,
        gapPx,
      })
    }
    else {
      setScroll(null)
    }
  }, [gap, speed])

  useLayoutEffect(() => {
    checkScroll()
    const id = window.setTimeout(checkScroll, 50)
    window.addEventListener('resize', checkScroll)
    return () => {
      window.clearTimeout(id)
      window.removeEventListener('resize', checkScroll)
    }
  }, [checkScroll, children])

  return (
    <div style={{ overflow: 'hidden', width: '100%', fontSize }}>
      <div ref={containerRef} style={{ width: '100%', display: 'flex', alignItems: 'center', overflow: 'hidden', position: 'relative' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'nowrap',
            position: 'relative',
            ...(scroll
              ? ({
                  animation: `hx-vip-upgrade-scroll ${scroll.duration}s linear infinite`,
                  ['--vip-scroll-x' as string]: `-${scroll.contentWidth + scroll.gapPx}px`,
                } as CSSProperties)
              : {}),
          }}
        >
          <div
            ref={measureRef}
            style={{ display: 'flex', alignItems: 'center', whiteSpace: 'nowrap', flexShrink: 0 }}
          >
            {children}
          </div>
          {scroll && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                whiteSpace: 'nowrap',
                flexShrink: 0,
                paddingLeft: scroll.gapPx,
              }}
            >
              {children}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function ImgBtn({
  src,
  label,
  width,
  height,
  fontSize,
  onClick,
  disabled,
  paddingBottom,
}: {
  src: string
  label: string
  width: string
  height: string
  fontSize: string
  onClick?: () => void
  disabled?: boolean
  paddingBottom?: string
}) {
  const style: CSSProperties = {
    position: 'relative',
    boxSizing: 'border-box',
    width,
    height,
    border: 'none',
    background: 'transparent',
    padding: 0,
    paddingBottom,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: onClick && !disabled ? 'pointer' : 'default',
    flexShrink: 0,
    opacity: disabled ? 0.7 : 1,
  }
  const inner = (
    <>
      <img src={src} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
      <span style={{ position: 'relative', textAlign: 'center', fontSize, fontWeight: 900, color: '#000' }}>
        {label}
      </span>
    </>
  )
  if (onClick) {
    return (
      <button type="button" disabled={disabled} onClick={onClick} style={style}>
        {inner}
      </button>
    )
  }
  return <div style={style}>{inner}</div>
}

export function VipUpgradePage() {
  const router = useRouter()
  const [loginOpen, setLoginOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [list, setList] = useState<VipTaskItem[]>([])
  const [loading, setLoading] = useState(false)
  const [upgradeItem, setUpgradeItem] = useState<VipTaskItem | null>(null)
  const [busy, setBusy] = useState(false)
  const [successMsg, setSuccessMsg] = useState<string | null>(null) // 对齐旧 message.show

  function showToast(message: string) {
    setToast(message)
    window.setTimeout(() => setToast(null), 1800)
  }

  const loadList = useCallback(async () => {
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    setLoading(true)
    try {
      const res = await authJson<{ list: VipTaskItem[] }>('/api/client/vip/lists?page=1&page_size=100')
      if (res.unauthorized) {
        setLoginOpen(true)
        return
      }
      if (!res.ok || !res.data) {
        showToast(res.msg || '加載失敗')
        return
      }
      setList(res.data.list ?? [])
    }
    catch {
      showToast('系統繁忙,請稍後重試')
    }
    finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadList()
  }, [loadList])

  function handleCancel() {
    setUpgradeItem(null)
  }

  async function handleUpgrade() {
    if (!upgradeItem || busy) return
    setBusy(true)
    showToast('升級中...')
    try {
      const up = await authJson<null>('/api/client/vip/upgrade', {
        method: 'POST',
        body: JSON.stringify({ vip_level_id: upgradeItem.vip_level_id }),
      })
      if (up.unauthorized) {
        setLoginOpen(true)
        return
      }
      if (!up.ok) {
        showToast(up.msg || '升級失敗')
        return
      }

      showToast('領取獎勵中...')
      const reward = await authJson<Array<{ reward_type: number, reward_value: number, name?: string }>>(
        '/api/client/vip/receiveLevelReward',
        {
          method: 'POST',
          body: JSON.stringify({ vip_level: upgradeItem.vip_level }),
        },
      )
      if (!reward.ok) {
        showToast(reward.msg || '領取獎勵失敗')
        await loadList()
        return
      }

      // 对齐旧版：积分 / 商品 / 优惠券分桶后 join
      const points: string[] = []
      const goods: string[] = []
      const coupon: string[] = []
      for (const item of reward.data ?? []) {
        if (item.reward_type === 0) points.push(`${item.reward_value}${POINTS_NAME}`)
        else if (item.reward_type === 1) goods.push(item.name || '')
        else if (item.reward_type === 2) coupon.push(item.name || '')
      }
      const msg = [...points, ...goods, ...coupon].filter(Boolean).join(',')
      setSuccessMsg(msg ? `升級成功，獲得${msg}` : '升級成功')
      await loadList()
    }
    catch {
      showToast('系統繁忙,請稍後重試')
    }
    finally {
      setBusy(false)
      handleCancel()
    }
  }

  return (
    <div
      className="hx-shell"
      style={{
        backgroundColor: '#ffe079',
        backgroundImage: 'url(/static/images/vip-bg.png)',
        backgroundSize: '100% auto',
        backgroundRepeat: 'no-repeat',
        display: 'flex',
        flexDirection: 'column',
        minHeight: '100%',
      }}
    >
      <style>{`
        @keyframes hx-vip-upgrade-scroll {
          0% { transform: translate3d(0, 0, 0); }
          100% { transform: translate3d(var(--vip-scroll-x), 0, 0); }
        }
      `}</style>
      <div
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 10,
          height: 60,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'transparent',
        }}
      >
        <button
          type="button"
          onClick={() => router.back()}
          style={{
            position: 'absolute',
            left: 12,
            border: 'none',
            background: 'transparent',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 4,
            cursor: 'pointer',
            padding: 0,
          }}
        >
          <img src="/static/images/roll-back.png" alt="" style={{ width: 30, height: 30 }} />
          <span style={{ fontSize: 12, fontWeight: 600, lineHeight: 1 }}>返回</span>
        </button>
        <div style={{ fontSize: 16, fontWeight: 700 }}>升級有禮</div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', paddingBottom: r(30) }}>
        <div style={{ height: r(310), display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
          <div style={{ position: 'relative' }}>
            <img
              src="/static/images/vip-upgrade-banner.png"
              alt=""
              style={{ display: 'block', margin: '0 auto', width: r(700), height: r(295), objectFit: 'fill' }}
            />
            <div
              style={{
                position: 'absolute',
                left: '18%',
                top: r(10),
                transform: 'rotate(-8deg)',
              }}
            >
              <StrokeText text="VIP升級" color="#fff" fontSize={r(56)} strokeWidth={4} />
            </div>
            <div
              style={{
                position: 'absolute',
                right: '17%',
                top: 0,
                display: 'flex',
                alignItems: 'flex-end',
                gap: 2,
                transform: 'rotate(8deg)',
              }}
            >
              <StrokeText text="福利" color="#E4F52D" fontSize={r(64)} strokeWidth={4} />
              <StrokeText text="回饋" color="#fff" fontSize={r(56)} strokeWidth={4} />
            </div>
            <div
              style={{
                position: 'absolute',
                bottom: r(30),
                left: '50%',
                transform: 'translateX(-50%)',
                fontSize: r(24),
                paddingRight: r(10),
                whiteSpace: 'nowrap',
              }}
            >
              升級后自動發放到用戶餘額
            </div>
          </div>
        </div>

        <CardVip style={{ marginLeft: 'auto', marginRight: 'auto' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: r(20) }}>
            {/* 旧版列表空时不展示占位文案，仅渲染条目 */}
            {!loading && list.map(item => (
              <div
                key={item.vip_level_id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: r(20),
                  borderRadius: 16,
                  background: '#fff',
                  padding: r(24),
                }}
              >
                <div
                  style={{
                    position: 'relative',
                    width: r(102),
                    height: r(102),
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: '#fff9e6' }} />
                  <img
                    src={item.icon || '/static/images/my-viptab-1.png'}
                    alt=""
                    style={{ position: 'relative', width: r(70), height: r(70), objectFit: 'contain' }}
                  />
                </div>
                <div style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
                  <AutoScroll fontSize={r(24)} speed={40}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: r(20) }}>
                      <span style={{ fontWeight: 900 }}>{`VIP${item.vip_level}獎勵`}</span>
                      {item.level_reward?.map(reward => {
                        if (reward.reward_type === 0) {
                          return (
                            <span key={reward.vip_level_reward_id} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                              <img src="/static/images/monopoly-jl-3.png" alt="" style={{ width: r(32), height: r(32) }} />
                              <StrokeText
                                text={`${reward.reward_value}`}
                                color="#FFE957"
                                strokeWidth={2}
                                fontWeight={700}
                                style={fontOutfit}
                              />
                              {POINTS_NAME}
                            </span>
                          )
                        }
                        if (reward.reward_type === 1) {
                          return (
                            <span key={reward.vip_level_reward_id} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                              <img src="/static/images/monopoly-jl-5.png" alt="" style={{ width: r(32), height: r(32) }} />
                              {reward.name}
                            </span>
                          )
                        }
                        if (reward.reward_type === 2) {
                          return (
                            <span key={reward.vip_level_reward_id} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                              <img src="/static/images/monopoly-jl-6.png" alt="" style={{ width: r(32), height: r(32) }} />
                              {reward.name}
                            </span>
                          )
                        }
                        return null
                      })}
                    </div>
                  </AutoScroll>
                </div>
                {item.upgrade_status === 1 && (
                  <ImgBtn
                    src="/static/images/vip-btn-1.png"
                    label="升級"
                    width={r(160)}
                    height={r(64)}
                    fontSize={r(24)}
                    onClick={() => setUpgradeItem(item)}
                  />
                )}
                {item.upgrade_status === 3 && (
                  <ImgBtn
                    src="/static/images/vip-btn-2.png"
                    label="已完成"
                    width={r(160)}
                    height={r(64)}
                    fontSize={r(24)}
                  />
                )}
              </div>
            ))}
          </div>
        </CardVip>
      </div>

      {upgradeItem && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            background: 'rgba(0,0,0,0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          onClick={() => !busy && handleCancel()}
        >
          <div
            style={{ position: 'relative', width: r(532), height: r(426) }}
            onClick={e => e.stopPropagation()}
          >
            <img src="/static/images/vip-upgrade-pop.png" alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
            <div
              style={{
                position: 'relative',
                boxSizing: 'border-box',
                width: '100%',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: `0 ${r(20)} ${r(40)}`,
              }}
            >
              <img src="/static/images/vip-upgrade-pop-h.png" alt="" style={{ width: r(446), height: r(171) }} />
              <div style={{ textAlign: 'center', fontSize: r(26) }}>
                {`確定要消耗${upgradeItem.consume_lower}${POINTS_NAME}升級嗎？`}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: r(20) }}>
                <ImgBtn
                  src="/static/images/vip-btn-3.png"
                  label="取消"
                  width={r(240)}
                  height={r(92)}
                  fontSize={r(28)}
                  paddingBottom={r(4)}
                  disabled={busy}
                  onClick={handleCancel}
                />
                <ImgBtn
                  src="/static/images/vip-btn-1.png"
                  label="確認"
                  width={r(240)}
                  height={r(92)}
                  fontSize={r(28)}
                  paddingBottom={r(4)}
                  disabled={busy}
                  onClick={() => void handleUpgrade()}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {successMsg && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 60,
            background: 'rgba(0,0,0,0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: r(40),
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: 16,
              padding: `${r(40)} ${r(32)}`,
              maxWidth: r(560),
              width: '100%',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: r(28), lineHeight: 1.5, marginBottom: r(32), wordBreak: 'break-all' }}>
              {successMsg}
            </div>
            <button
              type="button"
              onClick={() => setSuccessMsg(null)}
              style={{
                border: 'none',
                background: '#FFEA4B',
                borderRadius: 999,
                padding: `${r(16)} ${r(64)}`,
                fontSize: r(28),
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              確定
            </button>
          </div>
        </div>
      )}

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => {
          setLoginOpen(false)
          void loadList()
        }}
      />
      {toast && <div className="hx-toast">{toast}</div>}
    </div>
  )
}

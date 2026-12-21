'use client'

import type { CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  type ClientUserInfo,
  fetchUserInfo,
  getStoredToken,
  LoginModal,
} from '@/components/auth/login-modal'

const r = (value: number) => `calc(${value} * var(--rpx))`

type VipLevelItem = {
  vip_level_id: number
  vip_level: number
  icon: string
}

type UserBadgeItem = {
  badge_id: number
  cover_pic: string
  spend_price: string
  target_price: string
  is_top: number
  is_lightup: number
  type: number
  play_type: number
  start_time: string
  end_time: string
}

type ApiResult<T> = { code: number, msg: string, data: T | null }

function playTypeName(type: number) {
  const map: Record<number, string> = {
    0: '全部模式',
    1: '無限賞',
    2: '一番賞',
    3: '商城',
    4: 'DIY',
    5: '闖關賞',
    6: '盒中盒',
    7: '鑰匙賞',
    8: '魔王賞',
    9: '對對碰',
  }
  return map[type] || ''
}

function typeName(type: number) {
  const map: Record<number, string> = {
    1: '現金消費',
    2: '平台流水',
    3: '玩法流水',
    4: '出獎價值',
    5: '其他',
  }
  return map[type] || ''
}

const strokeText = (color: string): CSSProperties => ({
  color,
  WebkitTextStroke: '1px #000',
  paintOrder: 'stroke fill',
  fontWeight: 700,
})

async function authFetch<T>(path: string, init?: RequestInit): Promise<ApiResult<T>> {
  const token = getStoredToken()
  const headers: Record<string, string> = {
    ...(init?.headers as Record<string, string> | undefined),
  }
  if (token) headers.Authorization = `Bearer ${token}`
  if (init?.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json'
  const res = await fetch(path, { ...init, headers, cache: 'no-store' })
  return res.json() as Promise<ApiResult<T>>
}

// 对齐 pagesA/pages/vip/medal/index.vue
export function MedalPage() {
  const router = useRouter()
  const [loginOpen, setLoginOpen] = useState(false)
  const [user, setUser] = useState<ClientUserInfo | null>(null)
  const [activeTab, setActiveTab] = useState(0)
  const [medalList, setMedalList] = useState<VipLevelItem[]>([])
  const [userBadgeList, setUserBadgeList] = useState<UserBadgeItem[]>([])
  const [userBadgeId, setUserBadgeId] = useState(0)
  const [toast, setToast] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const medalCount = useMemo(
    () => medalList.filter(item => (user?.vip_level || 0) >= item.vip_level).length,
    [medalList, user?.vip_level],
  )

  const badgeBtnText = useMemo(() => {
    const check = userBadgeList.find(item => item.badge_id === userBadgeId)
    return check?.is_top ? '取消佩戴' : '佩戴'
  }, [userBadgeId, userBadgeList])

  function showToast(message: string) {
    setToast(message)
    window.setTimeout(() => setToast(null), 1500)
  }

  const loadUser = useCallback(async () => {
    const token = getStoredToken()
    if (!token) {
      setUser(null)
      setLoginOpen(true)
      return null
    }
    const info = await fetchUserInfo(token)
    if (!info) {
      setUser(null)
      setLoginOpen(true)
      return null
    }
    setUser(info)
    return info
  }, [])

  const loadMedalList = useCallback(async () => {
    const res = await authFetch<VipLevelItem[]>('/api/client/vip/getLevelList')
    if (res.code !== 0 || !res.data) {
      showToast(res.msg || '加載失敗')
      return
    }
    setMedalList(res.data)
  }, [])

  const loadUserBadgeList = useCallback(async (info?: ClientUserInfo | null) => {
    const res = await authFetch<UserBadgeItem[]>('/api/client/user/getUserBadgeList')
    if (res.code !== 0 || !res.data) {
      showToast(res.msg || '加載失敗')
      return
    }
    const list = res.data
    setUserBadgeList(list)
    const top = list.filter(item => item.is_top === 1)
    const current = info ?? user
    if (current?.badge_id) setUserBadgeId(current.badge_id)
    else setUserBadgeId(prev => (prev === 0 ? (top[0]?.badge_id || 0) : prev))
  }, [user])

  useEffect(() => {
    void (async () => {
      const info = await loadUser()
      if (!info) return
      await loadMedalList()
    })()
  }, [loadUser, loadMedalList])

  async function handleActiveTab(index: number) {
    setActiveTab(index)
    if (index === 0) await loadMedalList()
    else await loadUserBadgeList()
  }

  function handleUserBadgeClick(item: UserBadgeItem) {
    if (!item.is_lightup) return
    setUserBadgeId(item.badge_id)
  }

  async function handleSetBadge() {
    if (!userBadgeId || busy) return
    setBusy(true)
    const res = await authFetch<null>('/api/client/user/setBadgeTop', {
      method: 'POST',
      body: JSON.stringify({ badge_id: userBadgeId }),
    })
    setBusy(false)
    if (res.code !== 0) {
      showToast(res.msg || '操作失敗')
      return
    }
    showToast('操作成功')
    const info = await loadUser()
    setUserBadgeId(0)
    await loadUserBadgeList(info)
  }

  return (
    <div
      className="hx-shell"
      style={{
        backgroundImage: 'url(/static/images/vip-bg.png)',
        backgroundSize: 'cover',
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'center',
      }}
    >
      <header
        style={{
          height: 60,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          flexShrink: 0,
        }}
      >
        <button
          type="button"
          onClick={() => router.back()}
          style={{
            position: 'absolute',
            left: r(16),
            appearance: 'none',
            border: 'none',
            background: 'transparent',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: r(4),
            cursor: 'pointer',
            padding: 0,
          }}
        >
          <img src="/static/images/roll-back.png" alt="" style={{ width: 30, height: 30 }} />
          <span style={{ fontSize: 12, fontWeight: 600, lineHeight: 1 }}>返回</span>
        </button>
        <div style={{ fontSize: r(32), fontWeight: 700 }}>我的勛章</div>
      </header>

      <div className="hx-scroll" style={{ display: 'flex', flexDirection: 'column' }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: r(8),
            paddingTop: r(60),
          }}
        >
          <img
            src={user?.avatar || '/static/images/user-default-avatar.png'}
            alt=""
            style={{
              width: r(152),
              height: r(152),
              borderRadius: '999px',
              border: '2px solid #000',
              objectFit: 'cover',
            }}
          />
          <div style={{ fontSize: r(34), color: '#000', fontWeight: 600 }}>{user?.nickname || ''}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 1, fontSize: r(28), letterSpacing: 1 }}>
            共收穫
            <span
              style={{
                margin: `0 ${r(4)}`,
                color: '#FFE957',
                fontWeight: 700,
                WebkitTextStroke: '1px #000',
                paintOrder: 'stroke fill',
                fontFamily: 'var(--font-outfit)',
              }}
            >
              {medalCount}
            </span>
            枚勛章
          </div>
        </div>

        <div
          style={{
            marginTop: r(60),
            padding: `0 ${r(16)} ${r(16)}`,
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            minHeight: 0,
          }}
        >
          <div style={{ position: 'relative', zIndex: 0, height: r(166), marginBottom: r(-42) }}>
            <button
              type="button"
              onClick={() => void handleActiveTab(0)}
              style={{
                position: 'absolute',
                left: 0,
                bottom: 0,
                appearance: 'none',
                border: 'none',
                background: 'transparent',
                padding: 0,
                cursor: 'pointer',
              }}
            >
              <img
                src="/static/images/vip-medal-tab-1-a.png"
                alt=""
                style={{
                  position: 'absolute',
                  left: 0,
                  bottom: r(10),
                  zIndex: 1,
                  height: r(156),
                  width: 'auto',
                  opacity: activeTab === 0 ? 1 : 0,
                  transition: 'opacity .2s',
                }}
              />
              <img
                src="/static/images/vip-medal-tab-1.png"
                alt=""
                style={{ height: r(150), width: 'auto', opacity: activeTab === 0 ? 0 : 1 }}
              />
            </button>
            <button
              type="button"
              onClick={() => void handleActiveTab(1)}
              style={{
                position: 'absolute',
                right: 0,
                bottom: 0,
                appearance: 'none',
                border: 'none',
                background: 'transparent',
                padding: 0,
                cursor: 'pointer',
              }}
            >
              <img
                src="/static/images/vip-medal-tab-2-a.png"
                alt=""
                style={{
                  position: 'absolute',
                  right: 0,
                  bottom: r(10),
                  zIndex: 1,
                  height: r(156),
                  width: 'auto',
                  opacity: activeTab === 1 ? 1 : 0,
                  transition: 'opacity .2s',
                }}
              />
              <img
                src="/static/images/vip-medal-tab-2.png"
                alt=""
                style={{ height: r(150), width: 'auto', opacity: activeTab === 1 ? 0 : 1 }}
              />
            </button>
          </div>

          <div
            style={{
              position: 'relative',
              zIndex: 1,
              flex: 1,
              overflow: 'auto',
              borderRadius: 20,
              background: '#FFFDED',
              padding: `0 ${r(24)}`,
              border: '1px solid #000',
              minHeight: '40vh',
            }}
          >
            {activeTab === 0
              ? (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                      gap: r(40),
                      padding: `${r(54)} 0 ${r(120)}`,
                    }}
                  >
                    {medalList.map(item => {
                      const locked = (user?.vip_level || 0) < item.vip_level
                      return (
                        <div
                          key={item.vip_level_id}
                          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(10) }}
                        >
                          <div
                            style={{
                              width: '100%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              borderRadius: 999,
                              background: 'linear-gradient(to bottom, #FFC935, #FFFDED)',
                              padding: `${r(14)} 0`,
                            }}
                          >
                            <img
                              src={item.icon}
                              alt=""
                              style={{
                                width: r(60),
                                height: r(60),
                                objectFit: 'contain',
                                filter: locked ? 'grayscale(1)' : undefined,
                              }}
                            />
                          </div>
                          <div style={{ fontSize: r(24), color: '#000', fontWeight: 600, fontFamily: 'var(--font-outfit)' }}>
                            {`VIP${item.vip_level}勛章`}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )
              : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: r(40), padding: `${r(24)} 0 ${r(160)}` }}>
                    {userBadgeList.map(item => {
                      const selected = userBadgeId === item.badge_id
                      return (
                        <button
                          key={item.badge_id}
                          type="button"
                          onClick={() => handleUserBadgeClick(item)}
                          style={{
                            position: 'relative',
                            appearance: 'none',
                            border: 'none',
                            background: 'transparent',
                            padding: 0,
                            cursor: item.is_lightup ? 'pointer' : 'default',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: r(10),
                          }}
                        >
                          <div
                            style={{
                              boxSizing: 'border-box',
                              width: '100%',
                              borderRadius: 10,
                              padding: 2,
                              background: 'linear-gradient(to right, #ffcf26, #ffeb83)',
                              position: 'relative',
                            }}
                          >
                            {selected && (
                              <div
                                style={{
                                  position: 'absolute',
                                  inset: 0,
                                  border: '2px solid #000',
                                  borderBottomWidth: 4,
                                  borderRadius: 10,
                                  boxSizing: 'border-box',
                                  pointerEvents: 'none',
                                  zIndex: 2,
                                }}
                              />
                            )}
                            <div style={{ position: 'relative', overflow: 'hidden', borderRadius: 10 }}>
                              <img
                                src={item.cover_pic}
                                alt=""
                                style={{ height: r(150), width: '100%', objectFit: 'cover', display: 'block' }}
                              />
                              {!item.is_lightup && (
                                <div
                                  style={{
                                    position: 'absolute',
                                    left: 0,
                                    top: 0,
                                    borderBottomRightRadius: 10,
                                    borderTopLeftRadius: 10,
                                    background: '#000',
                                    padding: `${r(6)} ${r(14)}`,
                                    fontSize: r(20),
                                    color: '#fff',
                                  }}
                                >
                                  未獲得
                                </div>
                              )}
                            </div>
                          </div>

                          <div
                            style={{
                              position: 'absolute',
                              left: 0,
                              bottom: 0,
                              boxSizing: 'border-box',
                              width: '100%',
                              backgroundImage: 'url(/static/images/vip-medal-hand-bg.png)',
                              backgroundSize: '100% 100%',
                              backgroundRepeat: 'no-repeat',
                              paddingTop: r(4),
                              paddingBottom: r(6),
                              fontSize: r(24),
                              color: '#000',
                              fontWeight: 600,
                            }}
                          >
                            <div style={{ margin: '0 auto', width: 'fit-content' }}>
                              <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap' }}>
                                <span style={strokeText('#FFC023')}>解鎖條件</span>
                                <span style={{ ...strokeText('#fff'), margin: `0 ${r(10)}` }}>:</span>
                                {item.is_lightup === 0
                                  ? (
                                      <>
                                        {item.type !== 5 && (
                                          <>
                                            <span
                                              style={{
                                                ...strokeText('#fff'),
                                                fontSize: r(26),
                                                fontFamily: 'var(--font-outfit)',
                                              }}
                                            >
                                              {`${item.spend_price}/${item.target_price}`}
                                            </span>
                                            <span style={{ ...strokeText('#fff'), marginLeft: r(10) }}>
                                              {playTypeName(item.play_type)}
                                            </span>
                                          </>
                                        )}
                                        <span style={strokeText('#fff')}>{typeName(item.type)}</span>
                                      </>
                                    )
                                  : (
                                      <span style={strokeText('#fff')}>已解鎖</span>
                                    )}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap' }}>
                                <span style={strokeText('#FFC023')}>活動時間</span>
                                <span style={{ ...strokeText('#fff'), margin: `0 ${r(10)}` }}>:</span>
                                <span
                                  style={{
                                    ...strokeText('#fff'),
                                    fontSize: r(26),
                                    fontFamily: 'var(--font-outfit)',
                                  }}
                                >
                                  {`${item.start_time}——${item.end_time}`}
                                </span>
                              </div>
                            </div>
                          </div>
                        </button>
                      )
                    })}
                    {userBadgeList.length === 0 && (
                      <div style={{ textAlign: 'center', padding: r(40), color: '#666' }}>暫無頭銜</div>
                    )}
                  </div>
                )}
          </div>
        </div>
      </div>

      {userBadgeList.length > 0 && activeTab === 1 && (
        <button
          type="button"
          onClick={() => void handleSetBadge()}
          disabled={!userBadgeId || busy}
          style={{
            position: 'fixed',
            left: 0,
            right: 0,
            bottom: r(66),
            zIndex: 9,
            margin: '0 auto',
            height: r(88),
            width: r(319),
            appearance: 'none',
            border: 'none',
            background: 'transparent',
            padding: 0,
            cursor: userBadgeId && !busy ? 'pointer' : 'default',
            filter: userBadgeId ? undefined : 'grayscale(1)',
          }}
        >
          <img
            src="/static/images/custom-open-btn-again-notext.png"
            alt=""
            style={{ width: '100%', height: '100%', display: 'block' }}
          />
          <span
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              paddingBottom: 4,
              fontSize: r(28),
              color: '#000',
              fontWeight: 600,
            }}
          >
            {badgeBtnText}
          </span>
        </button>
      )}

      {toast && (
        <div
          style={{
            position: 'fixed',
            left: '50%',
            top: '40%',
            transform: 'translate(-50%, -50%)',
            zIndex: 50,
            background: 'rgba(0,0,0,.78)',
            color: '#fff',
            padding: `${r(16)} ${r(28)}`,
            borderRadius: 8,
            fontSize: r(24),
          }}
        >
          {toast}
        </div>
      )}

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={(u) => {
          setUser(u)
          setLoginOpen(false)
          void loadMedalList()
        }}
      />
    </div>
  )
}

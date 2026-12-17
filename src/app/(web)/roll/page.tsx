'use client'

import type { CSSProperties } from 'react'
import type { ApiResult } from '@/lib/response'
import { useRouter } from 'next/navigation'
import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fetchUserInfo, getStoredToken } from '@/components/auth/login-modal'
import { RollPasswordPrompt } from '@/components/roll/password-prompt'
import { RollPrizeCard } from '@/components/roll/prize-card'

const r = (value: number) => `calc(${value} * var(--rpx))`

interface RollPrizeItem {
  attr_type: number
  cover_pic: string
  name: string
  num: number
}

interface RollTopUser {
  uid: number
  nickname: string
  avatar: string
  c: number
}

interface RollDetail {
  roll_id: number
  uid: number
  title: string
  cover_pic: string
  introduce: string
  is_official: number
  is_release: number
  is_join: number
  attr_type: number
  start_time: string
  end_time: string
  nickname: string
  prize_list: RollPrizeItem[]
  top_list: RollTopUser[]
}

// 覆盖 .hx-shell 默认 home-bg，对齐旧版 flex-page bg-#F9F9EF
const pageStyle: CSSProperties = {
  backgroundColor: '#F9F9EF',
  backgroundImage: 'none',
}

// 对齐旧版 com-navbar fixed + height=44 + common-back（叠在黄格背景上）
const navbarStyle: CSSProperties = {
  position: 'absolute',
  top: 0,
  left: 0,
  right: 0,
  zIndex: 500,
  boxSizing: 'content-box',
  display: 'flex',
  alignItems: 'center',
  height: 44,
  paddingTop: 'env(safe-area-inset-top)',
  background: 'transparent',
}

const navLeftStyle: CSSProperties = {
  position: 'absolute',
  top: 0,
  bottom: 0,
  left: 0,
  display: 'flex',
  alignItems: 'center',
  padding: '0 16px', // 略大于旧版 12px，避开手机圆角遮挡
  background: 'none',
  border: 'none',
  cursor: 'pointer',
}

const navTitleStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  maxWidth: '60%',
  height: '100%',
  margin: '0 auto',
  overflow: 'hidden',
  fontWeight: 600,
  color: 'rgba(0, 0, 0, 0.9)',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

async function authFetch<T>(path: string, init?: RequestInit): Promise<{ ok: boolean, unauthorized: boolean, data: T | null, msg: string }> {
  const token = getStoredToken()
  const res = await fetch(path, {
    ...init,
    cache: 'no-store',
    headers: {
      ...(init?.headers ?? {}),
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    },
  })
  if (res.status === 401) return { ok: false, unauthorized: true, data: null, msg: '' }
  const body = (await res.json()) as ApiResult<T>
  return { ok: body.code === 0, unauthorized: false, data: body.code === 0 ? body.data : null, msg: body.msg }
}

function pad2(num: number) {
  return num < 10 ? `0${num}` : String(num)
}

function parseHkTime(value: string): number {
  if (!value) return NaN
  const normalized = value.includes('T') ? value : value.replace(' ', 'T')
  return new Date(`${normalized}+08:00`).getTime()
}

function useCountdown(startTime: string, endTime: string, enabled: boolean, onFinish: () => void) {
  const [now, setNow] = useState(() => Date.now())
  const prevRemainRef = useRef<number | null>(null)

  useEffect(() => {
    if (!enabled) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [enabled])

  useEffect(() => {
    prevRemainRef.current = null
  }, [startTime, endTime])

  const startMs = parseHkTime(startTime)
  const endMs = parseHkTime(endTime)
  const startDiff = Number.isNaN(startMs) ? 0 : startMs - now
  const endDiff = Number.isNaN(endMs) ? 0 : endMs - now
  const remain = startDiff > 0 ? startDiff : endDiff

  useEffect(() => {
    if (!enabled) {
      prevRemainRef.current = null
      return
    }
    if (prevRemainRef.current !== null && prevRemainRef.current > 0 && remain <= 0) {
      const t = window.setTimeout(onFinish, 2000)
      prevRemainRef.current = remain
      return () => window.clearTimeout(t)
    }
    prevRemainRef.current = remain
  }, [enabled, remain, onFinish])

  const totalSec = Math.max(0, Math.floor(remain / 1000))
  return {
    startDiff,
    endDiff,
    days: Math.floor(totalSec / 86400),
    hours: Math.floor((totalSec % 86400) / 3600),
    minutes: Math.floor((totalSec % 3600) / 60),
    seconds: totalSec % 60,
  }
}

// 福利房详情：对应旧版 pagesA/pages/roll/room.vue
export default function Page({ searchParams }: { searchParams: Promise<{ roll_id?: string }> }) {
  const router = useRouter()
  const { roll_id: rollIdParam } = use(searchParams)
  const rollId = Number(rollIdParam ?? 0)

  const [detail, setDetail] = useState<RollDetail | null>(null)
  const [loginUid, setLoginUid] = useState(0)
  const [needLogin, setNeedLogin] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [pwdOpen, setPwdOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const joiningRef = useRef(false)

  function showToast(message: string) {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 1500)
  }

  const loadDetail = useMemo(() => async () => {
    if (!rollId) {
      setLoaded(true)
      setErrorMsg('roll房格式有誤')
      return
    }
    const token = getStoredToken()
    if (!token) {
      setNeedLogin(true)
      setLoaded(true)
      return
    }
    const user = await fetchUserInfo(token).catch(() => null)
    setLoginUid(user?.uid ?? 0)

    const res = await authFetch<RollDetail>(`/api/client/roll/detail?roll_id=${rollId}`)
      .catch(() => ({ ok: false, unauthorized: false, data: null, msg: '系統繁忙,請稍後重試' }))
    setLoaded(true)
    if (res.unauthorized) {
      setNeedLogin(true)
      return
    }
    if (!res.ok || !res.data) {
      setErrorMsg(res.msg || '活動未找到')
      setDetail(null)
      return
    }
    const prizeList = res.data.prize_list.map(item => ({
      ...item,
      cover_pic: item.attr_type === 2 && !item.cover_pic
        ? '/static/images/roll-couponicon.png'
        : item.cover_pic,
    }))
    setDetail({ ...res.data, prize_list: prizeList })
    setErrorMsg('')
  }, [rollId])

  useEffect(() => {
    setLoaded(false)
    setNeedLogin(false)
    setErrorMsg('')
    void loadDetail()
  }, [loadDetail, refreshKey])

  const onCountdownFinish = useCallback(() => {
    showToast('開獎中...')
    setRefreshKey(k => k + 1)
  }, [])

  const countdownEnabled = Boolean(detail && detail.is_release === 1)
  const countdown = useCountdown(
    detail?.start_time ?? '',
    detail?.end_time ?? '',
    countdownEnabled,
    onCountdownFinish,
  )

  async function joinRoll(password?: string) {
    if (joiningRef.current || !detail) return
    joiningRef.current = true
    showToast('請稍候...')
    const res = await authFetch<string>('/api/client/roll/join', {
      method: 'POST',
      body: JSON.stringify({
        roll_id: detail.roll_id,
        ...(password ? { password } : {}),
      }),
    }).catch(() => ({ ok: false, unauthorized: false, data: null, msg: '系統繁忙,請稍後重試' }))
    joiningRef.current = false
    setPwdOpen(false)
    if (res.unauthorized) {
      setNeedLogin(true)
      return
    }
    if (!res.ok) {
      showToast(res.msg || '參與失敗,請稍後重試')
      return
    }
    showToast('參與成功')
    setRefreshKey(k => k + 1)
  }

  function handleJoin() {
    if (!detail) return
    if (detail.attr_type === 1) setPwdOpen(true)
    else void joinRoll()
  }

  const showBottom = Boolean(detail && detail.is_release === 1)
  const isOwner = Boolean(detail && loginUid > 0 && loginUid === detail.uid)
  const showMyCode = showBottom && !isOwner
  const showJoin = showBottom && !isOwner && countdown.endDiff > 0 && detail?.is_join === 0

  return (
    <div className="hx-shell" style={pageStyle}>
      <header style={navbarStyle}>
        <button type="button" onClick={() => router.back()} style={navLeftStyle}>
          <img src="/static/images/common-back.png" alt="" style={{ width: 24, height: 24 }} />
        </button>
        <div style={navTitleStyle}>福利房</div>
      </header>

      <div className="hx-scroll">
        {!loaded && (
          <div style={{ padding: r(24), textAlign: 'center', color: '#8d8d8d', fontSize: r(24) }}>載入中...</div>
        )}
        {loaded && needLogin && (
          <div style={{ padding: r(24), textAlign: 'center', color: '#8d8d8d', fontSize: r(24) }}>請先登入</div>
        )}
        {loaded && !needLogin && errorMsg && (
          <div style={{ padding: r(24), textAlign: 'center', color: '#8d8d8d', fontSize: r(24) }}>{errorMsg}</div>
        )}

        {detail && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: r(24) }}>
            {/* 旧版 pt-88px：给 fixed 导航让位，黄格背景延伸到导航后方 */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                padding: `${r(24)} ${r(24)} ${r(24)}`,
                paddingTop: 88,
                backgroundImage: 'url(/static/images/roll-room-bg.png)',
                backgroundSize: '100% 100%',
                backgroundRepeat: 'repeat-y',
              }}
            >
              <img
                src={detail.cover_pic}
                alt=""
                style={{
                  width: r(206),
                  height: r(206),
                  borderRadius: '50%',
                  border: '4px solid #fff',
                  boxShadow: '0 16px 16px 0 rgba(238,216,145,0.80)',
                  objectFit: 'cover',
                }}
              />
              <div style={{ marginTop: r(54), fontSize: r(38), fontWeight: 600 }}>
                {detail.is_official ? '官方房間' : detail.nickname}
              </div>
              <div style={{ marginTop: r(16), fontSize: r(26) }}>{detail.title}</div>
              {!detail.is_official && detail.introduce ? (
                <div style={{ marginTop: r(10), fontSize: r(24), color: '#8d8d8d' }}>{detail.introduce}</div>
              ) : null}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
              {detail.is_release === 1 && (countdown.startDiff > 0 || countdown.endDiff > 0) ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: r(16) }}>
                    {countdown.days > 0 && (
                      <>
                        <span className="hx-roll-count">{pad2(countdown.days)}</span>
                        <span className="hx-roll-count-colon">天</span>
                      </>
                    )}
                    <span className="hx-roll-count">{pad2(countdown.hours)}</span>
                    <span className="hx-roll-count-colon">時</span>
                    <span className="hx-roll-count">{pad2(countdown.minutes)}</span>
                    <span className="hx-roll-count-colon">分</span>
                    <span className="hx-roll-count">{pad2(countdown.seconds)}</span>
                    <span className="hx-roll-count-colon">秒</span>
                  </div>
                  {countdown.startDiff > 0 && (
                    <div style={{ marginTop: r(10), fontSize: r(24), color: '#8d8d8d' }}>距離活動開始還有</div>
                  )}
                </>
              ) : null}
              {detail.is_release === 1 && countdown.endDiff < 0 ? (
                <div style={{ marginTop: r(10), fontSize: r(24), color: '#8d8d8d' }}>活動已結束</div>
              ) : null}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: r(24), padding: `${r(10)} ${r(24)} ${r(24)}` }}>
              <div
                style={{
                  overflow: 'hidden',
                  borderRadius: r(30),
                  backgroundColor: '#FFF8C3',
                  backgroundImage: 'url(/static/images/roll-room-header.png)',
                  backgroundSize: '100% auto',
                  backgroundRepeat: 'no-repeat',
                }}
              >
                <div style={{ padding: `${r(30)} ${r(20)} ${r(20)} ${r(30)}`, fontSize: r(28), fontWeight: 700, lineHeight: 1, color: '#001b2e' }}>
                  賞品預覽
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                    gap: r(16),
                    padding: `0 ${r(24)} ${r(24)}`,
                  }}
                >
                  {detail.prize_list.map((item, index) => (
                    <RollPrizeCard key={`${item.name}-${index}`} name={item.name} cover_pic={item.cover_pic} num={item.num} />
                  ))}
                </div>
              </div>

              <div style={{ overflow: 'hidden', borderRadius: r(30), backgroundColor: '#FFF8C3' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: `${r(30)} ${r(20)} ${r(20)} ${r(30)}`,
                    color: '#001b2e',
                  }}
                >
                  <div style={{ fontSize: r(28), fontWeight: 700, lineHeight: 1 }}>參與熱度</div>
                  {detail.top_list.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => router.push(`/roll/record-user?roll_id=${detail.roll_id}`)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 2,
                        border: 'none',
                        background: 'none',
                        fontSize: r(20),
                        color: '#001b2e',
                        cursor: 'pointer',
                        padding: 0,
                        lineHeight: 1,
                      }}
                    >
                      全部記錄
                      {/* 对齐旧版 wd-icon arrow-right */}
                      <span
                        aria-hidden
                        style={{
                          display: 'inline-block',
                          width: r(12),
                          height: r(12),
                          borderTop: '1.5px solid #001b2e',
                          borderRight: '1.5px solid #001b2e',
                          transform: 'rotate(45deg)',
                          marginLeft: 2,
                        }}
                      />
                    </button>
                  ) : null}
                </div>
                <div style={{ padding: `0 ${r(24)} ${r(24)}` }}>
                  {detail.top_list.length > 0 ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: r(16) }}>
                      {detail.top_list.map(item => (
                        <div key={item.uid} style={{ borderRadius: r(12), backgroundColor: '#fff' }}>
                          <div style={{ position: 'relative', width: '100%', paddingTop: '100%', overflow: 'hidden', borderRadius: r(12) }}>
                            <img
                              src={item.avatar}
                              alt=""
                              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          </div>
                          <div
                            style={{
                              padding: `${r(8)} 0`,
                              lineHeight: 1,
                              textAlign: 'center',
                              fontSize: r(16),
                              color: '#000',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {item.nickname}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ padding: `${r(40)} 0`, textAlign: 'center', color: '#8d8d8d', fontSize: r(22) }}>暫無資料</div>
                  )}
                </div>
              </div>

              {detail.is_official === 1 && detail.introduce ? (
                <div style={{ overflow: 'hidden', borderRadius: r(30), backgroundColor: '#FFF8C3', padding: r(24) }}>
                  <style>{'.hx-roll-rich img { display: block !important; width: 100% !important; height: auto; }'}</style>
                  <div className="hx-roll-rich" dangerouslySetInnerHTML={{ __html: detail.introduce }} />
                </div>
              ) : null}
            </div>
          </div>
        )}
      </div>

      {/* 对齐旧版 flex-page 底栏：文档流内 h-100rpx，非 absolute */}
      {showBottom && (showMyCode || showJoin) ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-evenly',
            gap: r(20),
            height: r(100),
            flexShrink: 0,
            padding: `0 ${r(24)}`,
            paddingBottom: 'env(safe-area-inset-bottom)',
            boxSizing: 'content-box',
          }}
        >
          {showMyCode ? (
            <button
              type="button"
              className="hx-roll-btn hx-roll-btn--warning"
              style={{ flex: 1 }}
              onClick={() => router.push(`/roll/record-code?roll_id=${detail!.roll_id}`)}
            >
              我的抽獎碼
            </button>
          ) : null}
          {showJoin ? (
            <button
              type="button"
              className="hx-roll-btn hx-roll-btn--primary"
              style={{ flex: 2 }}
              onClick={handleJoin}
            >
              立即參與
            </button>
          ) : null}
        </div>
      ) : null}

      <RollPasswordPrompt
        open={pwdOpen}
        onCancel={() => setPwdOpen(false)}
        onConfirm={pwd => void joinRoll(pwd)}
      />

      {toast ? <div className="hx-toast">{toast}</div> : null}

      <style>{`
        .hx-roll-count {
          display: flex;
          align-items: center;
          justify-content: center;
          width: calc(60 * var(--rpx));
          height: calc(60 * var(--rpx));
          font-size: calc(30 * var(--rpx));
          font-weight: 600;
          color: #000;
          background-color: #fff7bc;
          border: 1px solid #ffea4b;
          border-radius: 10px;
        }
        .hx-roll-count-colon {
          font-size: calc(27 * var(--rpx));
          font-weight: 600;
          color: #001b2e;
        }
        /* 对齐 wot wd-button medium + round 默认：高 36px、圆角胶囊、warning/primary 色 */
        .hx-roll-btn {
          height: 36px;
          border: none;
          border-radius: 999px;
          font-size: 14px;
          font-weight: 500;
          line-height: 1;
          color: #fff;
          cursor: pointer;
        }
        .hx-roll-btn--warning { background: #f0883a; }
        .hx-roll-btn--primary { background: #4d80f0; }
        /* 对齐旧版 child-prize-roll .level-icon 凹角 */
        .hx-roll-prize-num { position: absolute; }
        .hx-roll-prize-num::before {
          position: absolute;
          bottom: 0;
          left: calc(-10 * var(--rpx));
          width: calc(10 * var(--rpx));
          height: calc(10 * var(--rpx));
          content: '';
          background: radial-gradient(circle at 0% 0%, transparent calc(10 * var(--rpx)), #fff 0) top right / 100% 100% no-repeat;
        }
        .hx-roll-prize-num::after {
          position: absolute;
          top: calc(-10 * var(--rpx));
          right: 0;
          width: calc(10 * var(--rpx));
          height: calc(10 * var(--rpx));
          content: '';
          background: radial-gradient(circle at 0% 0%, transparent calc(10 * var(--rpx)), #fff 0) top right / 100% 100% no-repeat;
        }
      `}</style>
    </div>
  )
}

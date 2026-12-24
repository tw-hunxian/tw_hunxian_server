'use client'

import type { UIEvent } from 'react'
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import { COIN_UNIT } from '@/lib/home-mock'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`
const NAV_HEIGHT = 60
const PAGE_SIZE = 20
const fontOutfit = { fontFamily: 'var(--font-outfit)' } as const

// 对齐旧版 wd-icon name="copy"（与 my-page ID 复制同一 path）
function CopyIcon({ sizeRpx }: { sizeRpx: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      style={{
        width: r(sizeRpx),
        height: r(sizeRpx),
        flexShrink: 0,
        marginLeft: r(10),
        verticalAlign: 'middle',
        display: 'inline-block',
      }}
    >
      <path
        fill="currentColor"
        d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"
      />
    </svg>
  )
}

const TABS = [
  { value: 0, label: '全部' },
  { value: 1, label: '未發貨', color: '#fbb428' },
  { value: 2, label: '已發貨', color: '#2bb3ed' },
  { value: 3, label: '已收貨', color: '#34d19d' },
] as const

type SendGoodsItem = {
  cost_price: number
  cover_pic: string
  express_name: string
  express_no: string
  goods_id: number
  is_receive: number
  is_send: number
  name: string
  num: number
  price: number
  send_status: number
  send_time: string
  shipping_order_express_id: number
  total_price: number
}

type NoSendGoodsItem = {
  cost_price: number
  cover_pic: string
  goods_id: number
  name: string
  num: number
  price: number
  send_status: number
  total_price: number
}

type ExpressGroup = {
  express_no: string
  total_price: number
  send_status: number
  list: SendGoodsItem[]
}

type OrderItem = {
  code: string
  create_time: string
  is_pay: number
  nickname: string
  no_send_goods_list: NoSendGoodsItem[]
  order_no: string
  send_goods_list: SendGoodsItem[]
  shipping_order_id: number
  uid: number
  user_address: string
  user_name: string
  user_phone: string
  express_group: ExpressGroup[]
}

function groupSendGoods(list: SendGoodsItem[]): ExpressGroup[] {
  return list.reduce<ExpressGroup[]>((prev, cur) => {
    const items = prev.find(it => it.express_no === cur.express_no)
    if (items) {
      items.total_price += cur.total_price
      items.list.push(cur)
    }
    else {
      prev.push({
        express_no: cur.express_no,
        total_price: cur.total_price,
        send_status: cur.send_status,
        list: [cur],
      })
    }
    return prev
  }, [])
}

function OrderPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [loginOpen, setLoginOpen] = useState(false)
  const [tab, setTab] = useState(0)
  const [list, setList] = useState<OrderItem[]>([])
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [finished, setFinished] = useState(false)
  const [page, setPage] = useState(1)
  const [toast, setToast] = useState<string | null>(null)
  const loadingRef = useRef(false)
  const tabInitedRef = useRef(false)

  const load = useCallback(async (pageNum: number, sendStatus: number, reset: boolean) => {
    if (loadingRef.current) return
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    loadingRef.current = true
    if (reset) setLoading(true)
    else setLoadingMore(true)
    try {
      const qs = new URLSearchParams({
        page: String(pageNum),
        page_size: String(PAGE_SIZE),
        send_status: String(sendStatus),
      })
      const res = await fetch(`/api/client/user/expressOrderList?${qs}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.status === 401) {
        setLoginOpen(true)
        if (reset) setList([])
        setFinished(true)
        return
      }
      const json = (await res.json()) as ApiResult<{ total: number, list: OrderItem[] }>
      if (json.code !== 0 || !json.data) {
        if (reset) setList([])
        setFinished(true)
        return
      }
      const rows = (json.data.list ?? []).map(item => ({
        ...item,
        express_group: groupSendGoods(item.send_goods_list ?? []),
      }))
      setList(prev => (reset ? rows : [...prev, ...rows]))
      setFinished(rows.length < PAGE_SIZE)
      setPage(pageNum)
    }
    catch {
      if (reset) setList([])
      setFinished(true)
    }
    finally {
      loadingRef.current = false
      setLoading(false)
      setLoadingMore(false)
    }
  }, [])

  useEffect(() => {
    if (tabInitedRef.current) return
    tabInitedRef.current = true
    const status = Number(searchParams.get('status') ?? 0)
    const next = Number.isInteger(status) && status >= 0 && status <= 3 ? status : 0
    setTab(next)
    void load(1, next, true)
  }, [searchParams, load])

  function handleTabClick(value: number) {
    if (value === tab) return
    setTab(value)
    setList([])
    setFinished(false)
    setPage(1)
    void load(1, value, true)
  }

  function onScroll(e: UIEvent<HTMLDivElement>) {
    if (finished || loading || loadingMore) return
    const el = e.currentTarget
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 40) {
      void load(page + 1, tab, false)
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setToast('複製成功')
    }
    catch {
      setToast('複製失敗')
    }
  }

  async function handleConfirm(expressNo: string) {
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    try {
      const res = await fetch('/api/client/user/confirm', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ express_no: expressNo }),
        cache: 'no-store',
      })
      const json = (await res.json()) as ApiResult<unknown>
      if (json.code === 0) {
        setToast(json.msg || '收貨成功')
        setList([])
        setFinished(false)
        void load(1, tab, true)
      }
      else {
        setToast(json.msg || '收貨失敗')
      }
    }
    catch {
      setToast('收貨失敗')
    }
  }

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 1800)
    return () => window.clearTimeout(t)
  }, [toast])

  const empty = !loading && list.length === 0

  return (
    <div className="hx-shell" style={{ backgroundColor: '#fff', backgroundImage: 'none' }}>
      <header
        className="relative shrink-0"
        style={{
          boxSizing: 'content-box',
          height: NAV_HEIGHT,
          paddingTop: 'env(safe-area-inset-top)',
        }}
      >
        <div className="relative flex h-full items-center justify-center" style={{ paddingLeft: 15, paddingRight: 15 }}>
          <button
            type="button"
            onClick={() => router.back()}
            style={{
              position: 'absolute',
              left: 15,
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
          <div style={{ fontSize: r(32), fontWeight: 700 }}>發貨記錄</div>
        </div>
      </header>

      <div
        style={{
          display: 'flex',
          alignItems: 'stretch',
          flexShrink: 0,
          borderBottom: '1px solid rgba(0,0,0,0.06)',
        }}
      >
        {TABS.map(item => {
          const active = tab === item.value
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => handleTabClick(item.value)}
              style={{
                flex: 1,
                appearance: 'none',
                border: 'none',
                background: 'transparent',
                padding: `${r(20)} 0`,
                fontSize: r(24),
                fontWeight: active ? 600 : 400,
                color: active ? '#000' : 'rgba(0,0,0,0.5)',
                position: 'relative',
                cursor: 'pointer',
              }}
            >
              {item.label}
              {active ? (
                <span
                  style={{
                    position: 'absolute',
                    left: '30%',
                    right: '30%',
                    bottom: 0,
                    height: 2,
                    background: '#ffcb10',
                  }}
                />
              ) : null}
            </button>
          )
        })}
      </div>

      <div className="hx-scroll" onScroll={onScroll} style={{ background: '#F8F8F8' }}>
        <div style={{ padding: r(24) }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: r(24) }}>
            {list.map((item, index) => (
              <div
                key={`${item.shipping_order_id}_${index}`}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: r(24),
                  borderRadius: 12,
                  background: '#fff',
                  padding: r(24),
                  boxShadow: '0 0 2px 0 rgba(0,0,0,0.1)',
                }}
              >
                <button
                  type="button"
                  onClick={() => void copy(item.order_no)}
                  style={{
                    appearance: 'none',
                    border: 'none',
                    background: 'transparent',
                    padding: 0,
                    textAlign: 'left',
                    fontSize: r(20),
                    color: '#9e9e9e',
                    cursor: 'pointer',
                  }}
                >
                  訂單號：{item.order_no}
                  <CopyIcon sizeRpx={20} />
                </button>

                {item.no_send_goods_list.length > 0 ? (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: r(16),
                      borderRadius: 12,
                      background: 'rgba(244,244,244,0.4)',
                      padding: r(18),
                    }}
                  >
                    {tab === 0 ? (
                      <div style={{ fontSize: r(22), color: TABS[1].color }}>{TABS[1].label}</div>
                    ) : null}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: r(20) }}>
                      {item.no_send_goods_list.map((goods, ind) => (
                        <div
                          key={`${ind}_no_send`}
                          style={{
                            display: 'flex',
                            borderRadius: 12,
                            background: '#fff',
                            padding: r(16),
                          }}
                        >
                          <img
                            src={goods.cover_pic}
                            alt=""
                            style={{
                              width: r(88),
                              height: r(88),
                              borderRadius: r(10),
                              border: '1px solid #eeeeee',
                              marginRight: r(20),
                              objectFit: 'cover',
                            }}
                          />
                          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minWidth: 0 }}>
                            <div
                              style={{
                                fontSize: r(26),
                                color: '#000',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {goods.name}
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <div style={{ ...fontOutfit, fontSize: r(20) }}>
                                單價：{goods.price}
                                <span style={{ fontSize: r(16) }}>{COIN_UNIT}</span>
                              </div>
                              <span style={{ fontSize: r(20) }}>×{goods.num}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                {item.express_group.length > 0
                  ? item.express_group.map((goods, ind) => (
                    <div
                      key={`${ind}_send`}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: r(16),
                        borderRadius: 12,
                        background: 'rgba(244,244,244,0.4)',
                        padding: r(18),
                      }}
                    >
                      {tab === 0 ? (
                        <div
                          style={{
                            fontSize: r(22),
                            color: TABS[goods.send_status as 1 | 2 | 3]?.color,
                          }}
                        >
                          {TABS[goods.send_status as 1 | 2 | 3]?.label}
                        </div>
                      ) : null}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: r(20) }}>
                        {goods.list.map((goodsItem, inde) => (
                          <div
                            key={`${inde}_express`}
                            style={{
                              display: 'flex',
                              borderRadius: 12,
                              background: '#fff',
                              padding: r(16),
                            }}
                          >
                            <img
                              src={goodsItem.cover_pic}
                              alt=""
                              style={{
                                width: r(88),
                                height: r(88),
                                borderRadius: r(10),
                                border: '1px solid #eeeeee',
                                marginRight: r(20),
                                objectFit: 'cover',
                              }}
                            />
                            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minWidth: 0 }}>
                              <div
                                style={{
                                  fontSize: r(26),
                                  color: '#000',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {goodsItem.name}
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <div style={{ ...fontOutfit, fontSize: r(20) }}>
                                  單價：{goodsItem.price}
                                  <span style={{ fontSize: r(16) }}>{COIN_UNIT}</span>
                                </div>
                                <span style={{ fontSize: r(20) }}>×{goodsItem.num}</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      {goods.express_no ? (
                        <button
                          type="button"
                          onClick={() => void copy(goods.express_no)}
                          style={{
                            appearance: 'none',
                            border: 'none',
                            borderRadius: 6,
                            background: '#f4f4f4',
                            padding: r(18),
                            fontSize: r(24),
                            textAlign: 'left',
                            cursor: 'pointer',
                            width: '100%',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                            <span>物流單號</span>
                            <span style={{ color: '#9e9e9e', display: 'inline-flex', alignItems: 'center' }}>
                              {goods.express_no}
                              <CopyIcon sizeRpx={24} />
                            </span>
                          </div>
                        </button>
                      ) : null}

                      {goods.send_status === 2 ? (
                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            onClick={() => void handleConfirm(goods.express_no)}
                            style={{
                              appearance: 'none',
                              border: 'none',
                              borderRadius: 4,
                              background: '#4d80f0',
                              color: '#fff',
                              fontSize: r(24),
                              padding: `${r(10)} ${r(24)}`,
                              cursor: 'pointer',
                            }}
                          >
                            確認收貨
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ))
                  : null}
              </div>
            ))}
          </div>

          {loading ? (
            <div style={{ textAlign: 'center', padding: r(40), color: '#9e9e9e', fontSize: r(24) }}>加載中...</div>
          ) : null}
          {empty ? (
            <div style={{ textAlign: 'center', padding: r(80), color: '#9e9e9e', fontSize: r(24) }}>暫無數據</div>
          ) : null}
          {!empty && !loading ? (
            <div style={{ textAlign: 'center', padding: r(24), color: '#9e9e9e', fontSize: r(22) }}>
              {loadingMore ? '加載中...' : finished ? '已全部加載' : ''}
            </div>
          ) : null}
        </div>
      </div>

      {toast ? (
        <div
          style={{
            position: 'fixed',
            left: '50%',
            top: '45%',
            transform: 'translate(-50%, -50%)',
            background: 'rgba(0,0,0,0.75)',
            color: '#fff',
            padding: `${r(16)} ${r(28)}`,
            borderRadius: 8,
            fontSize: r(26),
            zIndex: 50,
            pointerEvents: 'none',
          }}
        >
          {toast}
        </div>
      ) : null}

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => {
          setLoginOpen(false)
          void load(1, tab, true)
        }}
      />
    </div>
  )
}

export function OrderPage() {
  return (
    <Suspense fallback={null}>
      <OrderPageInner />
    </Suspense>
  )
}

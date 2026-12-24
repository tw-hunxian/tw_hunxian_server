'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`
const PAGE_SIZE = 20

type PlayCategory = { name: string, source_id: number }
type BoxItem = {
  name: string
  cover_pic: string
  price: number
  boundless_id?: number
  limited_id?: number
  stages_id?: number
  casing_id?: number
  king_id?: number
  touch_id?: number
}

async function authJson<T>(path: string) {
  const token = getStoredToken()
  const res = await fetch(path, {
    cache: 'no-store',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (res.status === 401) return { ok: false, unauthorized: true as const, data: null as T | null, msg: '請先登入' }
  const body = (await res.json()) as ApiResult<T>
  return { ok: body.code === 0, unauthorized: false as const, data: body.code === 0 ? body.data : null, msg: body.msg }
}

export function ExhibitionChannelModal({
  open,
  goodsId,
  coinUnit,
  onClose,
}: {
  open: boolean
  goodsId: number
  coinUnit: string
  onClose: () => void
}) {
  const router = useRouter()
  const [playCategory, setPlayCategory] = useState<PlayCategory[]>([])
  const [redirectDiy, setRedirectDiy] = useState(false)
  const [tabEmpty, setTabEmpty] = useState(false)
  const [tabIndex, setTabIndex] = useState(0)
  const [boxes, setBoxes] = useState<BoxItem[]>([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const loadSeq = useRef(0) // 切换 tab 时丢弃过期请求

  const loadBoxes = useCallback(async (sourceId: number, pageNo: number, append: boolean) => {
    const seq = ++loadSeq.current
    if (append) setLoadingMore(true)
    else setLoading(true)
    try {
      const res = await authJson<{ list: BoxItem[], total: number }>(
        `/api/client/exhibition/getBoxListByGoodsId?page=${pageNo}&page_size=${PAGE_SIZE}&goods_id=${goodsId}&source_id=${sourceId}&channel=16`,
      )
      if (seq !== loadSeq.current) return // 过期响应丢弃
      if (!res.ok || !res.data) {
        if (!append) {
          setBoxes([])
          setTotal(0)
          setPage(1)
        }
        return
      }
      setTotal(res.data.total ?? 0)
      setPage(pageNo)
      setBoxes(prev => append ? [...prev, ...(res.data!.list ?? [])] : (res.data!.list ?? []))
    }
    finally {
      if (seq === loadSeq.current) {
        setLoading(false)
        setLoadingMore(false)
      }
    }
  }, [goodsId])

  useEffect(() => {
    if (!open || !goodsId) return
    setTabIndex(0)
    setTabEmpty(false)
    setRedirectDiy(false)
    setPlayCategory([])
    setBoxes([])
    setPage(1)
    setTotal(0)
    void (async () => {
      const res = await authJson<{ play_category: PlayCategory[], redirect_diy: boolean }>(
        `/api/client/exhibition/getExhibitionGoodsPlay?goods_id=${goodsId}`,
      )
      if (!res.ok || !res.data) {
        setTabEmpty(true)
        return
      }
      setRedirectDiy(Boolean(res.data.redirect_diy))
      const cats = res.data.play_category ?? []
      setPlayCategory(cats)
      if (cats.length > 0) await loadBoxes(cats[0].source_id, 1, false)
      else if (!res.data.redirect_diy) setTabEmpty(true)
    })()
  }, [open, goodsId, loadBoxes])

  function handleTab(index: number) {
    setTabIndex(index)
    setBoxes([])
    setPage(1)
    setTotal(0)
    const sourceId = playCategory[index]?.source_id
    if (sourceId) void loadBoxes(sourceId, 1, false)
  }

  function handleScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget
    const sourceId = playCategory[tabIndex]?.source_id
    if (!sourceId || loading || loadingMore || boxes.length >= total) return
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 40) {
      void loadBoxes(sourceId, page + 1, true)
    }
  }

  function handleGoTo(item: BoxItem) {
    // 对齐旧版 routeMap（旧前端无 king；新站有 /king 路由一并保留）
    const routeMap: Array<[keyof BoxItem, string]> = [
      ['boundless_id', '/boundless'],
      ['limited_id', '/limited'],
      ['stages_id', '/stages'],
      ['casing_id', '/casing'],
      ['king_id', '/king'],
      ['touch_id', '/touch'],
    ]
    for (const [key, path] of routeMap) {
      const id = item[key]
      if (typeof id === 'number' && id > 0) {
        onClose()
        router.push(`${path}?box_id=${id}`)
        return
      }
    }
  }

  if (!open) return null

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99,
        background: 'rgba(0,0,0,0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onClick={onClose}
    >
      <div
        style={{
          boxSizing: 'border-box',
          minHeight: '20vh',
          width: '90vw',
          borderRadius: r(12),
          backgroundColor: '#fff',
          backgroundImage: 'url(/static/images/exhibition-bg.png)',
          backgroundSize: '100% auto',
          backgroundRepeat: 'no-repeat',
          padding: r(10),
        }}
        onClick={e => e.stopPropagation()}
      >
        {redirectDiy && (
          <div style={{ height: '20vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: r(40) }}>
            <div style={{ textAlign: 'center', fontSize: r(26), fontWeight: 500 }}>
              該賞品需要跳轉到DIY玩法抽賞獲取，是否前往？
            </div>
            <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-evenly' }}>
              <ImgBtn src="/static/images/vip-btn-3.png" label="取消" onClick={onClose} />
              <ImgBtn
                src="/static/images/vip-btn-1.png"
                label="去抽賞"
                onClick={() => {
                  onClose()
                  router.push('/diy')
                }}
              />
            </div>
          </div>
        )}

        {!redirectDiy && playCategory.length > 0 && (
          <div style={{ height: '50vh', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', gap: r(16), overflowX: 'auto', padding: `${r(8)} ${r(12)}` }}>
              {playCategory.map((cat, i) => (
                <button
                  key={cat.source_id}
                  type="button"
                  onClick={() => handleTab(i)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    padding: `${r(8)} ${r(4)}`,
                    fontSize: r(28),
                    fontWeight: i === tabIndex ? 700 : 500,
                    color: i === tabIndex ? '#000' : '#999',
                    borderBottom: i === tabIndex ? '2px solid #000' : '2px solid transparent',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {cat.name}
                </button>
              ))}
            </div>
            <div style={{ flex: 1, overflowY: 'auto', minHeight: 0 }} onScroll={handleScroll}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: r(18), padding: r(16) }}>
                {boxes.map((item, index) => (
                  <div key={index} style={{ display: 'flex', alignItems: 'center', gap: r(16) }}>
                    <img
                      src={item.cover_pic}
                      alt=""
                      style={{ width: r(100), height: r(100), borderRadius: r(10), background: '#F2F2F2', objectFit: 'contain' }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: r(24), fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.name}
                      </div>
                      <div style={{ fontSize: r(20), color: '#7D7D7D' }}>
                        <span style={{ fontFamily: 'var(--font-outfit)', fontSize: r(22) }}>{item.price}</span>
                        {` ${coinUnit}`}
                      </div>
                    </div>
                    <ImgBtn src="/static/images/vip-btn-1.png" label="去抽賞" onClick={() => handleGoTo(item)} />
                  </div>
                ))}
                {(loading || loadingMore) && <div style={{ textAlign: 'center', color: '#999', padding: r(20) }}>加載中…</div>}
                {!loading && !loadingMore && boxes.length === 0 && (
                  <div style={{ textAlign: 'center', color: '#999', padding: r(40) }}>暫無數據</div>
                )}
                {!loading && !loadingMore && boxes.length > 0 && boxes.length >= total && (
                  <div style={{ textAlign: 'center', color: '#999', padding: r(12), fontSize: r(20) }}>已全部加載</div>
                )}
              </div>
            </div>
          </div>
        )}

        {!redirectDiy && tabEmpty && (
          <div style={{ height: '30vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#999' }}>
            暫無賞品獲取途徑
          </div>
        )}
      </div>
    </div>
  )
}

function ImgBtn({ src, label, onClick }: { src: string, label: string, onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        position: 'relative',
        width: r(160),
        height: r(64),
        border: 'none',
        background: 'transparent',
        padding: 0,
        cursor: 'pointer',
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <img src={src} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
      <span style={{ position: 'relative', fontSize: r(24), fontWeight: 900 }}>{label}</span>
    </button>
  )
}

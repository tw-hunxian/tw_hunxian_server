'use client'

import type { CSSProperties } from 'react'
import type { ApiResult } from '@/lib/response'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'

// 与旧版 notice/index.vue 的 useScrollList 分页大小一致（pageSize: 50）
const PAGE_SIZE = 50

interface MessageItem {
  message_id: number
  title: string
  content: string
  create_time: string
  is_read: number
}

// 与旧版 rpx 换算一致：750rpx 等于屏宽，由 .hx-shell 上的 --rpx 决定
const r = (value: number) => `calc(${value} * var(--rpx))`

// 对应旧版 flex-page bg-#fbfbef
const pageStyle: CSSProperties = {
  backgroundColor: '#fbfbef',
  backgroundSize: '100% 100%',
  backgroundRepeat: 'no-repeat',
}

// 对应旧版 com-navbar：高 60、透明背景、标题居中加粗单行省略（与 article 页一致）
const navbarStyle: CSSProperties = {
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  height: 60,
  flexShrink: 0,
}

const navLeftStyle: CSSProperties = {
  position: 'absolute',
  top: 0,
  bottom: 0,
  left: 0,
  display: 'flex',
  alignItems: 'center',
  padding: '0 12px',
  fontSize: 16,
  color: 'rgba(0, 0, 0, 0.9)',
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
  fontWeight: 600,
  color: 'rgba(0, 0, 0, 0.9)',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

// 带 token 请求 C 端接口；401 时返回 null 由调用方处理为未登录
async function authFetch<T>(path: string, init?: RequestInit): Promise<{ ok: boolean, unauthorized: boolean, data: T | null }> {
  const token = getStoredToken()
  const res = await fetch(path, {
    ...init,
    cache: 'no-store',
    headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${token}` },
  })
  if (res.status === 401) return { ok: false, unauthorized: true, data: null }
  const body = (await res.json()) as ApiResult<T>
  return { ok: body.code === 0, unauthorized: false, data: body.code === 0 ? body.data : null }
}

// 通知中心：对应旧版 pagesA/pages/notice/index.vue（需登录）
export default function Page() {
  const router = useRouter()
  const [list, setList] = useState<MessageItem[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [needLogin, setNeedLogin] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [openIds, setOpenIds] = useState<Set<number>>(new Set())

  async function loadPage(target: number) {
    setLoading(true)
    const res = await authFetch<MessageItem[]>(`/api/client/global/messageList?page=${target}&page_size=${PAGE_SIZE}`)
      .catch(() => ({ ok: false, unauthorized: false, data: null }))
    setLoading(false)
    setLoaded(true)
    if (res.unauthorized) {
      setNeedLogin(true)
      return
    }
    const items = res.data ?? []
    setList(prev => (target === 1 ? items : [...prev, ...items]))
    // 旧版接口不返回总数，以本页是否满页判断是否还有下一页
    setHasMore(items.length === PAGE_SIZE)
    setPage(target)
  }

  useEffect(() => {
    if (!getStoredToken()) {
      setNeedLogin(true)
      setLoaded(true)
      return
    }
    loadPage(1)
  }, [])

  // 点击展开；首次展开未读消息时标记已读（与旧版 handleOpenClick 一致）
  function handleToggle(item: MessageItem) {
    setOpenIds((prev) => {
      const next = new Set(prev)
      if (next.has(item.message_id)) next.delete(item.message_id)
      else next.add(item.message_id)
      return next
    })
    if (item.is_read === 0) {
      setList(prev => prev.map(m => (m.message_id === item.message_id ? { ...m, is_read: 1 } : m)))
      authFetch(`/api/client/global/messageRead`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message_id: item.message_id }),
      }).catch(() => {})
    }
  }

  return (
    <div className="hx-shell" style={pageStyle}>
      <header style={navbarStyle}>
        <button type="button" onClick={() => router.back()} style={navLeftStyle}>
          <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(4) }}>
            <img src="/static/images/roll-back.png" alt="" style={{ width: 30, height: 30 }} />
            <span style={{ fontSize: 12, fontWeight: 600, lineHeight: 1 }}>返回</span>
          </span>
        </button>
        <div style={navTitleStyle}>通知中心</div>
      </header>

      <div className="hx-scroll" style={{ padding: r(24) }}>
        {needLogin && (
          <div style={{ textAlign: 'center', color: '#939393', fontSize: 14, marginTop: 40 }}>請先登錄</div>
        )}

        {!needLogin && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: r(24) }}>
            {list.map((item) => {
              const isOpen = openIds.has(item.message_id)
              return (
                <div
                  key={item.message_id}
                  onClick={() => handleToggle(item)}
                  style={{ borderRadius: 12, background: '#fff', padding: r(20), fontSize: 13, cursor: 'pointer' }}
                >
                  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: r(10) }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: r(10),
                        color: item.is_read === 0 ? '#000' : '#939393',
                        fontWeight: item.is_read === 0 ? 700 : 400,
                      }}
                    >
                      {item.title}
                      {item.is_read === 0 && (
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#ff0000', display: 'inline-block' }} />
                      )}
                    </div>
                    <span style={{ fontSize: 10, color: '#262626', flexShrink: 0 }}>{item.create_time}</span>
                  </div>
                  {isOpen && (
                    <div style={{ marginTop: r(20), paddingBottom: r(20), paddingTop: r(40), borderTop: '1px solid #dfdfdf' }}>
                      {/* 正文为后台录入的富文本 HTML，图片撑满宽度，与旧版 .rich img 样式一致 */}
                      <style>{'.hx-notice-rich img { display: block; width: 100%; height: auto; }'}</style>
                      <div className="hx-notice-rich" dangerouslySetInnerHTML={{ __html: item.content }} />
                    </div>
                  )}
                </div>
              )
            })}

            {loaded && !loading && list.length === 0 && (
              <div style={{ textAlign: 'center', color: '#939393', fontSize: 14, marginTop: 40 }}>暫無消息</div>
            )}
            {loading && (
              <div style={{ textAlign: 'center', color: '#939393', fontSize: 14 }}>加載中...</div>
            )}
            {!loading && hasMore && (
              <button
                type="button"
                onClick={() => loadPage(page + 1)}
                style={{ alignSelf: 'center', background: 'none', border: 'none', color: '#939393', fontSize: 13, cursor: 'pointer' }}
              >
                加載更多
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

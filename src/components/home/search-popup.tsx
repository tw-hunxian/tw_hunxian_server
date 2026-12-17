'use client'

import type { UIEvent } from 'react'
import type { ApiResult } from '@/lib/response'
import type { BoxItem, BoxMode } from '@/types/home'
import { useEffect, useRef, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'
import { BoxCard } from './box-card'

/** 搜索历史存储键；与原项目 settingStore.searchHistory.home 对应 */
const HISTORY_KEY = 'hx-search-history-home'
/** 历史记录最多保留条数 */
const HISTORY_LIMIT = 10
/** 与旧版 search.vue 的分页大小一致 */
const PAGE_SIZE = 20

// 搜索接口的 box_type 与卡片 mode 的映射（与 tw_backend IndexServices::searchInPlayModes 一致）
const MODE_BY_BOX_TYPE: Record<number, BoxMode> = {
  1: 'BOUNDLESS',
  2: 'LIMITED',
  3: 'STAGES',
  4: 'CASING',
}
const PID_BY_MODE: Record<BoxMode, number> = {
  BOUNDLESS: 1,
  LIMITED: 2,
  STAGES: 3,
  CASING: 4,
  KING: 6,
  TOUCH: 7,
}

interface SearchPrize {
  name: string
  cover_pic: string
  price: number
  level: string
}

interface SearchItem {
  id: number
  box_type: number
  name: string
  cover_pic: string
  price: number
  real_price: number
  discounts_rate: number
  prize_items: SearchPrize[]
}

interface SearchResp {
  list: SearchItem[]
  page: number
  page_size: number
  total: number
  total_page: number
}

/** 全屏搜索页，对应 search.vue（wd-popup position=top）；结果来自 searchInPlayModes 接口 */
export function SearchPopup({ open, unit, onClose, onToast, onBoxClick }: {
  open: boolean
  unit: string
  onClose: () => void
  onToast: (message: string) => void
  onBoxClick: (item: BoxItem) => void
}) {
  const [query, setQuery] = useState('')
  // 输入框聚焦时展示历史记录，提交搜索后切换为结果列表
  const [showHistory, setShowHistory] = useState(true)
  const [submitted, setSubmitted] = useState('')
  const [history, setHistory] = useState<string[]>([])
  const [results, setResults] = useState<SearchItem[]>([])
  const [page, setPage] = useState(1)
  const [totalPage, setTotalPage] = useState(0)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  // 搜索请求序号：每次新搜索或关闭重开时递增，丢弃过期的响应
  const seqRef = useRef(0)

  useEffect(() => {
    if (!open)
      return
    seqRef.current += 1
    setQuery('')
    setSubmitted('')
    setShowHistory(true)
    setHistory(readHistory())
    setResults([])
    setPage(1)
    setTotalPage(0)
    setLoading(false)
    setLoadingMore(false)
    // 打开时自动聚焦，与原项目 wd-search :focus 行为一致
    setTimeout(() => inputRef.current?.focus(), 50)
  }, [open])

  if (!open)
    return null

  async function requestSearch(keyword: string, nextPage: number): Promise<SearchResp | null> {
    const token = getStoredToken()
    const params = new URLSearchParams({ name: keyword, page: String(nextPage), page_size: String(PAGE_SIZE) })
    try {
      const res = await fetch(`/api/client/index/searchInPlayModes?${params.toString()}`, {
        cache: 'no-store',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      })
      const body = await res.json() as ApiResult<SearchResp>
      return body.code === 0 ? body.data : null
    }
    catch {
      return null
    }
  }

  async function submit(value: string) {
    const text = value.trim()
    if (!text) {
      onToast('請輸入搜索內容')
      return
    }
    const seq = ++seqRef.current
    setQuery(text)
    setSubmitted(text)
    setShowHistory(false)
    setResults([])
    setPage(1)
    setLoading(true)
    const next = [text, ...history.filter(item => item !== text)].slice(0, HISTORY_LIMIT)
    setHistory(next)
    writeHistory(next)

    const data = await requestSearch(text, 1)
    if (seq !== seqRef.current)
      return
    setResults(data?.list ?? [])
    setTotalPage(data?.total_page ?? 0)
    setLoading(false)
  }

  // 滚动到底部加载下一页；与新搜索互斥，靠 seqRef 丢弃过期结果
  async function loadMore() {
    if (loading || loadingMore || showHistory || page >= totalPage)
      return
    const seq = seqRef.current
    const nextPage = page + 1
    setLoadingMore(true)
    const data = await requestSearch(submitted, nextPage)
    if (seq !== seqRef.current)
      return
    setResults(prev => [...prev, ...(data?.list ?? [])])
    setPage(nextPage)
    setTotalPage(data?.total_page ?? 0)
    setLoadingMore(false)
  }

  function handleBodyScroll(e: UIEvent<HTMLDivElement>) {
    const el = e.currentTarget
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 120)
      void loadMore()
  }

  return (
    <div className="hx-search-page">
      <div className="hx-search-status" />
      <div className="hx-search-row">
        <div className="hx-search-input-wrap">
          {/* 老版 wd-search 的放大镜图标：18px，颜色 $-color-icon #d9d9d9 */}
          <svg className="hx-search-icon" viewBox="0 0 24 24" fill="none" stroke="#d9d9d9" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </svg>
          <input
            ref={inputRef}
            className="hx-search-input"
            type="search"
            enterKeyHint="search"
            maxLength={50}
            placeholder="輸入心儀賞品名稱"
            value={query}
            onFocus={() => setShowHistory(true)}
            onChange={(e) => {
              setQuery(e.target.value)
              if (!e.target.value)
                setShowHistory(true)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter')
                void submit(query)
            }}
          />
          {/* 老版 wd-search 有内容时才显示清除按钮，清空后回到历史记录 */}
          {query && (
            <button
              type="button"
              className="hx-search-clear"
              aria-label="清除"
              onClick={() => {
                setQuery('')
                setShowHistory(true)
                inputRef.current?.focus()
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="10" fill="#bfbfbf" />
                <path d="M8.5 8.5l7 7M15.5 8.5l-7 7" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </div>
        <div className="hx-search-cancel" onClick={onClose}>取消</div>
      </div>

      <div className="hx-search-body" onScroll={handleBodyScroll}>
        {showHistory && history.length > 0
          ? (
              <>
                <div className="hx-history-head">
                  <span className="hx-history-title">歷史搜索</span>
                  <img
                    className="hx-history-del"
                    src="/static/images/search-del.png"
                    alt="清空"
                    onClick={() => {
                      setHistory([])
                      writeHistory([])
                    }}
                  />
                </div>
                <div className="hx-history-tags">
                  {history.map(item => (
                    <div key={item} className="hx-history-tag" onClick={() => void submit(item)}>
                      {item}
                    </div>
                  ))}
                </div>
              </>
            )
          : (
              <>
                {results.length > 0 && (
                  <div className="hx-search-grid">
                    {results.map((row) => {
                      const box = toBoxItem(row)
                      // 老版搜索结果只展示盒套卡片，不在卡片下方列出奖品
                      return (
                        <BoxCard key={`${row.box_type}-${row.id}`} item={box} unit={unit} onClick={() => onBoxClick(box)} />
                      )
                    })}
                  </div>
                )}

                {loading && <div className="hx-loadmore">加載中</div>}
                {!loading && results.length === 0 && (
                  <div className="hx-empty">
                    <img src="/static/images/custom-empty.png" alt="" />
                    <div>暫無數據</div>
                  </div>
                )}
                {loadingMore && <div className="hx-loadmore">加載中</div>}
                {!loading && !loadingMore && results.length > 0 && page >= totalPage && (
                  <div className="hx-loadmore">已全部加載</div>
                )}
              </>
            )}
      </div>
    </div>
  )
}

/** 搜索结果转换为卡片数据；搜索接口未返回围观数、标签等字段，卡片上对应内容留空或为 0 */
function toBoxItem(row: SearchItem): BoxItem {
  const mode = MODE_BY_BOX_TYPE[row.box_type] ?? 'BOUNDLESS'
  return {
    id: row.id,
    pid: PID_BY_MODE[mode],
    mode,
    name: row.name,
    cover_pic: row.cover_pic,
    price: row.price,
    real_price: row.real_price,
    discounts_rate: row.discounts_rate,
    hot_value: 0,
    is_finish: 0,
    category_id: 0,
  }
}

/** 读取本地搜索历史；SSR 环境或解析失败时返回空数组 */
function readHistory(): string[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY)
    return raw ? JSON.parse(raw) as string[] : []
  }
  catch {
    return []
  }
}

function writeHistory(list: string[]) {
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(list))
  }
  catch {
    // 隐私模式等场景可能禁止写入，忽略即可，不影响搜索本身
  }
}

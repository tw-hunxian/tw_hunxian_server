'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'
import { DiyPrizeCard } from '@/components/diy/diy-prize-card'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`

export type DiyItem = {
  diy_id: number
  name: string
  cover_pic: string
  price: number | string
  cost_price: number | string
  is_presale: number
  create_time: string
}

export type SelectPrizeData = {
  big: DiyItem
  small: DiyItem
}

export type SelectPrizeAction = 'confirm' | 'next'
export type SelectPrizeType = 'big' | 'small'

const emptyDiyItem = (): DiyItem => ({
  diy_id: 0,
  name: '',
  cover_pic: '',
  price: '0.00',
  cost_price: '0.00',
  is_presale: 0,
  create_time: '',
})

export { emptyDiyItem }

const PAGE_SIZE = 32

async function fetchLists(page: number, sortVal: 'asc' | 'desc') {
  const headers: HeadersInit = {}
  const token = getStoredToken()
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(
    `/api/client/diy/lists?page=${page}&page_size=${PAGE_SIZE}&sort_val=${sortVal}`,
    { headers, cache: 'no-store' },
  )
  const json = (await res.json()) as ApiResult<{
    total: number
    list: DiyItem[]
    diy_max_consume: number | string
  }>
  if (json.code !== 0 || !json.data) {
    return { ok: false as const, msg: json.msg || '請求失敗', list: [] as DiyItem[], diy_max_consume: '0', total: 0 }
  }
  return {
    ok: true as const,
    msg: '',
    list: json.data.list,
    diy_max_consume: json.data.diy_max_consume,
    total: json.data.total,
  }
}

export function SelectPrizeModal({
  open,
  type,
  sortVal,
  prizeData,
  unit = '水晶',
  onClose,
  onSelect,
  onStep,
  onToast,
}: {
  open: boolean
  type: SelectPrizeType
  sortVal: 'asc' | 'desc'
  prizeData: SelectPrizeData
  unit?: string
  onClose: () => void
  onSelect: (item: DiyItem, action: SelectPrizeAction) => void
  onStep: (type: SelectPrizeType) => void
  onToast: (msg: string) => void
}) {
  const [sortNumber, setSortNumber] = useState(-1) // 1 升序，-1 降序
  const [prizeList, setPrizeList] = useState<DiyItem[]>([])
  const [diyMaxConsume, setDiyMaxConsume] = useState<string | number>('0')
  const [page, setPage] = useState(1)
  const [finished, setFinished] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [selectPrize, setSelectPrize] = useState<DiyItem | null>(null)
  const [freezeBtns, setFreezeBtns] = useState<{ prev: boolean, next: boolean, confirm: boolean } | null>(null)
  const loadingMoreRef = useRef(false)
  const reqIdRef = useRef(0)

  const selectPrizeId = selectPrize?.diy_id ?? 0
  const hasSelected = !!selectPrize?.diy_id

  const isReplaceMode = !!(prizeData.big.diy_id && prizeData.small.diy_id)
  const otherSelected = type === 'big' ? !!prizeData.small.diy_id : !!prizeData.big.diy_id

  const showNextBtn = freezeBtns ? freezeBtns.next : !otherSelected
  const showPrevBtn = freezeBtns ? freezeBtns.prev : otherSelected && !isReplaceMode
  const showConfirmBtn = freezeBtns ? freezeBtns.confirm : otherSelected
  const btnCount = [showPrevBtn, showNextBtn, showConfirmBtn].filter(Boolean).length

  const loadPage = useCallback(async (nextPage: number, replace: boolean, sort: 'asc' | 'desc') => {
    if (!replace && loadingMoreRef.current) return
    if (replace) {
      setLoading(true)
      setFinished(false)
      setPrizeList([])
      setPage(1)
    }
    else {
      loadingMoreRef.current = true
      setLoadingMore(true)
    }
    const reqId = ++reqIdRef.current
    const res = await fetchLists(nextPage, sort)
    if (reqId !== reqIdRef.current) return
    setLoading(false)
    setLoadingMore(false)
    loadingMoreRef.current = false
    if (!res.ok) {
      onToast(res.msg)
      return
    }
    setDiyMaxConsume(res.diy_max_consume)
    setPrizeList(prev => (replace ? res.list : [...prev, ...res.list]))
    setPage(nextPage)
    const shortPage = res.list.length < PAGE_SIZE
    const hitTotal = nextPage * PAGE_SIZE >= res.total
    setFinished(shortPage || hitTotal)
  }, [onToast])

  function initSide(sideType: SelectPrizeType, sideSort: 'asc' | 'desc') {
    setFreezeBtns(null)
    setSortNumber(sideSort === 'asc' ? 1 : -1)
    const current = prizeData[sideType]
    setSelectPrize(current?.diy_id ? current : null)
    void loadPage(1, true, sideSort)
  }

  useEffect(() => {
    if (!open) return
    initSide(type, sortVal)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅弹窗打开 / type 切换时重载
  }, [open, type])

  function handleSortChange() {
    const next = sortNumber === 1 ? -1 : 1
    setSortNumber(next)
    void loadPage(1, true, next === 1 ? 'asc' : 'desc')
  }

  function handleSelectBox(item: DiyItem) {
    if (Number(item.cost_price) > Number(diyMaxConsume) && Number(diyMaxConsume) !== 0) {
      onToast('VIP等級不足，無法選擇')
      return
    }
    setSelectPrize(item)
  }

  function getValidSelectItem(): DiyItem | null {
    if (!hasSelected || !selectPrize) {
      onToast('請選擇賞品')
      return null
    }
    if (
      (type === 'big'
        && Number(prizeData.small.cost_price) !== 0
        && Number(selectPrize.cost_price) <= Number(prizeData.small.cost_price))
      || (type === 'small'
        && Number(prizeData.big.cost_price) !== 0
        && Number(selectPrize.cost_price) >= Number(prizeData.big.cost_price))
    ) {
      onToast('夢想獎價格需高於基礎獎價格')
      return null
    }
    return selectPrize
  }

  function goOtherSide() {
    onStep(type === 'big' ? 'small' : 'big')
  }

  function handlePrev() {
    goOtherSide()
  }

  function handleNext() {
    if (!hasSelected) return
    const selectItem = getValidSelectItem()
    if (!selectItem) return
    onSelect(selectItem, 'next')
    // 下一步：父组件先写入再切侧
    window.setTimeout(() => goOtherSide(), 0)
  }

  function handleConfirm() {
    if (!hasSelected) return
    const selectItem = getValidSelectItem()
    if (!selectItem) return
    setFreezeBtns({
      prev: showPrevBtn,
      next: showNextBtn,
      confirm: showConfirmBtn,
    })
    onClose()
    onSelect(selectItem, 'confirm')
  }

  function handleScrollLoadMore(e: React.UIEvent<HTMLDivElement>) {
    if (finished || loading || loadingMoreRef.current) return
    const el = e.currentTarget
    if (el.scrollHeight - el.scrollTop - el.clientHeight > 80) return
    const sort = sortNumber === 1 ? 'asc' : 'desc'
    void loadPage(page + 1, false, sort)
  }

  const headerSrc = useMemo(
    () => (type === 'big'
      ? '/static/images/diy-select-header-big.png'
      : '/static/images/diy-select-header-small.png'),
    [type],
  )

  if (!open) return null

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 960,
        background: 'rgba(0,0,0,0.45)',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'flex-end',
      }}
      onClick={onClose}
      role="presentation"
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{ background: 'transparent', width: '100%' }}
      >
        <div style={{ position: 'relative', height: r(250), marginBottom: -1 }}>
          <img src={headerSrc} alt="" style={{ width: '100%', height: '100%', objectFit: 'fill' }} />
          <button
            type="button"
            onClick={handleSortChange}
            style={{
              position: 'absolute',
              bottom: r(6),
              left: r(30),
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              borderRadius: 9999,
              background: '#000',
              padding: `${r(8)} ${r(10)} ${r(8)} ${r(20)}`,
              border: 'none',
              cursor: 'pointer',
            }}
          >
            <span style={{ fontSize: r(22), color: '#fff' }}>
              {sortNumber === 1 ? '升序排列' : '降序排列'}
            </span>
            <span style={{ color: '#fff', fontSize: r(28), lineHeight: 1 }}>▼</span>
          </button>
        </div>

        <div
          onScroll={handleScrollLoadMore}
          style={{
            boxSizing: 'border-box',
            height: '50vh',
            background: '#988dff',
            paddingTop: r(10),
            overflowY: 'auto',
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: r(16),
              padding: `${0} ${r(24)} ${r(24)}`,
            }}
          >
            {prizeList.map((item) => {
              const dimmed = Number(item.cost_price) > Number(diyMaxConsume) && Number(diyMaxConsume) !== 0
              return (
                <div
                  key={item.diy_id}
                  style={{
                    position: 'relative',
                    overflow: 'hidden',
                    borderRadius: r(12),
                    opacity: dimmed ? 0.5 : 1,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectBox(item)}
                    style={{ appearance: 'none', border: 'none', background: 'transparent', padding: 0, width: '100%', cursor: 'pointer', textAlign: 'left' }}
                  >
                    <DiyPrizeCard data={item} unit={unit} />
                  </button>
                  <img
                    src={selectPrizeId === item.diy_id
                      ? '/static/images/bag-select.png'
                      : '/static/images/bag-unselect.png'}
                    alt=""
                    style={{
                      position: 'absolute',
                      right: 6,
                      top: 6,
                      zIndex: 1,
                      width: 20,
                      height: 20,
                      pointerEvents: 'none',
                    }}
                  />
                </div>
              )
            })}
          </div>
          {loading ? (
            <div style={{ padding: r(24), textAlign: 'center', color: '#fff', fontSize: r(24) }}>載入中…</div>
          ) : null}
          {!loading && prizeList.length === 0 ? (
            <div style={{ padding: r(40), textAlign: 'center', color: '#fff', fontSize: r(24) }}>暫無資料</div>
          ) : null}
          {loadingMore ? (
            <div style={{ padding: r(16), textAlign: 'center', color: '#fff', fontSize: r(22) }}>載入更多…</div>
          ) : null}
          {finished && prizeList.length > 0 ? (
            <div style={{ padding: r(16), textAlign: 'center', color: 'rgba(255,255,255,0.7)', fontSize: r(22) }}>沒有更多了</div>
          ) : null}
        </div>

        <div
          style={{
            boxSizing: 'border-box',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: r(20),
            background: '#988dff',
            padding: `${r(24)} ${btnCount > 1 ? r(40) : r(24)}`,
          }}
        >
          {showPrevBtn ? (
            <button
              type="button"
              onClick={handlePrev}
              style={{
                flex: 1,
                height: r(84),
                borderRadius: 9999,
                background: '#000',
                color: '#fff',
                fontSize: r(28),
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
              }}
            >
              上一步
            </button>
          ) : null}
          {showNextBtn ? (
            <button
              type="button"
              onClick={handleNext}
              style={{
                flex: 1,
                height: r(84),
                borderRadius: 9999,
                background: '#000',
                color: '#fff',
                fontSize: r(28),
                fontWeight: 700,
                border: 'none',
                cursor: hasSelected ? 'pointer' : 'default',
                opacity: hasSelected ? 1 : 0.3,
              }}
            >
              下一步
            </button>
          ) : null}
          {showConfirmBtn ? (
            <button
              type="button"
              onClick={handleConfirm}
              style={{
                flex: 1,
                height: r(84),
                borderRadius: 9999,
                background: '#000',
                color: '#fff',
                fontSize: r(28),
                fontWeight: 700,
                border: 'none',
                cursor: hasSelected ? 'pointer' : 'default',
                opacity: hasSelected ? 1 : 0.3,
              }}
            >
              去抽賞
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}

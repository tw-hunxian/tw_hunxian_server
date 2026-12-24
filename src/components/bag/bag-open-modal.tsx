'use client'

import type { ApiResult } from '@/lib/response'
import type { CSSProperties } from 'react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'
import { KingPrizeCard, type KingPrizeCardData } from '@/components/king/prize-card'
import { OpenAnimation } from '@/components/play/open-animation'
import type { PayOrderDetail } from '@/components/pay/preview-modal'

const r = (n: number) => `calc(${n} * var(--rpx))`
const BTN_BG = '#FFCB10' // 对齐登录/分解等主色黄按钮

type LevelPrizeGroup = {
  level_key: number
  level_name: string
  probability: number
  prize_list: Array<KingPrizeCardData & {
    goods_id?: number
    cost_price?: number
    recovery_price?: number
  }>
}

type OpenPrizeRow = {
  name: string
  cover_pic: string
  level: number
  level_name: string
  price?: number
  recovery_price?: number
  cost_price?: number
  animation_url?: string
}

export type BagOpenTarget = {
  action_status: number // 5嵌套箱 7盲盒
  goods_id: number
  casing_box_id?: number
  num: number
  name?: string
}

export function BagOpenModal({
  open,
  target,
  onClose,
  onOpened,
  onToast,
}: {
  open: boolean
  target: BagOpenTarget | null
  onClose: () => void
  onOpened?: () => void // 开箱成功后刷新列表
  onToast?: (msg: string) => void
}) {
  const [maxNum, setMaxNum] = useState(0)
  const [loading, setLoading] = useState(false)
  const [dialogLoading, setDialogLoading] = useState(false)
  const [boxList, setBoxList] = useState<LevelPrizeGroup[]>([])
  const [animOpen, setAnimOpen] = useState(false)
  const [prizeResult, setPrizeResult] = useState<PayOrderDetail | null>(null)

  const showPrizeList = useMemo(
    () => boxList
      .filter(item => Number(item.probability) > 0)
      .flatMap(item => item.prize_list),
    [boxList],
  )

  const loadBoxList = useCallback(async () => {
    if (!target) return
    setLoading(true)
    try {
      let url = ''
      if (target.action_status === 7) {
        url = `/api/client/goods/goodsBoxDetail?goods_id=${target.goods_id}`
      }
      else if (target.action_status === 5) {
        url = `/api/client/casing/boxDetail?casing_box_id=${target.casing_box_id ?? 0}`
      }
      else {
        setBoxList([])
        return
      }
      const res = await fetch(url, { cache: 'no-store' })
      const body = await res.json() as ApiResult<LevelPrizeGroup[]>
      if (body.code === 0 && Array.isArray(body.data)) {
        setBoxList(body.data)
      }
      else {
        setBoxList([])
        onToast?.(body.msg || '加載失敗')
      }
    }
    catch {
      setBoxList([])
      onToast?.('加載失敗')
    }
    finally {
      setLoading(false)
    }
  }, [target, onToast])

  useEffect(() => {
    if (!open || !target) {
      setBoxList([])
      setAnimOpen(false)
      setPrizeResult(null)
      return
    }
    setMaxNum(target.num)
    void loadBoxList()
  }, [open, target, loadBoxList])

  async function openBox(num: number) {
    if (!target) return
    if (maxNum <= 0) {
      onToast?.('寶箱已全部開啟')
      onClose()
      return
    }
    const token = getStoredToken()
    if (!token) {
      onToast?.('請先登入')
      return
    }

    setDialogLoading(true)
    try {
      let url = ''
      let body: Record<string, number> = {}
      if (target.action_status === 7) {
        url = '/api/client/prizeBag/lottery'
        body = { goods_id: target.goods_id, num }
      }
      else if (target.action_status === 5) {
        url = '/api/client/prizeBag/unbox'
        body = { casing_box_id: target.casing_box_id ?? 0, num }
      }
      else {
        return
      }

      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      })
      const json = await res.json() as ApiResult<OpenPrizeRow[]>
      if (json.code !== 0 || !Array.isArray(json.data)) {
        onToast?.(json.msg || '開箱失敗')
        return
      }

      const list = json.data.map(item => ({
        cover_pic: item.cover_pic,
        name: item.name,
        level: item.level,
        level_name: item.level_name,
        price: Number(item.price ?? 0),
        cost_price: Number(item.cost_price ?? 0),
        recovery_price: Number(item.recovery_price ?? 0),
        animation_url: item.animation_url ?? '',
      }))

      setPrizeResult({ list, first: {} })
      setAnimOpen(true)
      setMaxNum(prev => Math.max(0, prev - num))
      onOpened?.()
    }
    catch {
      onToast?.('開箱失敗')
    }
    finally {
      setDialogLoading(false)
    }
  }

  function handleOpen(type: number) {
    if (maxNum <= 0) {
      onToast?.('寶箱已全部開啟')
      onClose()
      return
    }
    if (type === 0) void openBox(maxNum)
    else if (type === 1) void openBox(1)
  }

  if (!open || !target) return null

  // 对齐旧版 wd-button is-primary is-medium is-round：实测 120×36
  const btnStyle: CSSProperties = {
    boxSizing: 'border-box',
    width: 120,
    height: 36,
    padding: 0,
    border: 'none',
    borderRadius: 999,
    background: BTN_BG,
    color: '#000',
    fontSize: 14,
    fontWeight: 500,
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    lineHeight: '36px',
    textAlign: 'center',
  }

  return (
    <>
      <div
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 900,
          background: 'rgba(0,0,0,0.55)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-end',
          ['--rpx' as string]: 'calc(100vw / 750)',
        }}
        onClick={onClose}
      >
        <div
          style={{
            position: 'relative',
            background: '#F9F9EF',
            borderRadius: `${r(24)} ${r(24)} 0 0`,
            maxHeight: '85vh',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
          onClick={e => e.stopPropagation()}
        >
          {/* 对齐 custom-casing：p-24rpx text-24rpx font-bold */}
          <div style={{ padding: r(24), fontSize: r(24), fontWeight: 700, color: '#000' }}>
            開箱後隨機獲得
          </div>

          {/* 对齐 custom-casing：scroll-view h-60vh + grid-cols-3 gap-20rpx */}
          <div style={{ height: '60vh', overflowY: 'auto', padding: `0 ${r(24)} ${r(24)}`, WebkitOverflowScrolling: 'touch' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: r(20),
              }}
            >
              {showPrizeList.map((item, index) => (
                <KingPrizeCard
                  key={`${item.goods_id ?? index}-${index}`}
                  data={item}
                  showProbability
                  showPrice
                  levelSize={12}
                />
              ))}
            </div>
            {loading && (
              <div style={{ textAlign: 'center', padding: r(40), color: '#999', fontSize: r(24) }}>
                加載中…
              </div>
            )}
            {!loading && showPrizeList.length === 0 && (
              <div style={{ textAlign: 'center', padding: r(40), color: '#999', fontSize: r(24) }}>
                暫無賞品
              </div>
            )}
          </div>

          {/* 对齐 footer：白底 + 剩餘寶箱 + 主色黄胶囊按钮 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              background: '#fff',
              padding: `${r(24)} ${r(24)} calc(${r(24)} + env(safe-area-inset-bottom))`,
              gap: r(16),
            }}
          >
            <div style={{ fontSize: r(24), fontWeight: 700, whiteSpace: 'nowrap', color: '#000' }}>
              {`剩餘寶箱 ${maxNum}`}
            </div>
            {maxNum > 1 ? (
              <div style={{ display: 'flex', gap: r(24) }}>
                <button type="button" style={btnStyle} onClick={() => handleOpen(0)}>
                  全部開啟
                </button>
                <button type="button" style={btnStyle} onClick={() => handleOpen(1)}>
                  開啟一個
                </button>
              </div>
            ) : maxNum === 1 ? (
              <button type="button" style={btnStyle} onClick={() => handleOpen(0)}>
                開啟寶箱
              </button>
            ) : (
              <button type="button" style={btnStyle} onClick={onClose}>
                關閉
              </button>
            )}
          </div>

          {dialogLoading && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                zIndex: 10,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(255,255,255,0.55)',
                fontSize: r(28),
                color: '#666',
              }}
            >
              開啟中…
            </div>
          )}
        </div>
      </div>

      <OpenAnimation
        open={animOpen}
        mode="BOUNDLESS"
        isBox
        prize={prizeResult}
        onToast={onToast}
        onClose={() => {
          setAnimOpen(false)
          setPrizeResult(null)
          if (maxNum <= 0) onClose()
        }}
        onAgain={maxNum >= 1 ? () => {
          setAnimOpen(false)
          setPrizeResult(null)
          void openBox(1)
        } : undefined}
      />
    </>
  )
}

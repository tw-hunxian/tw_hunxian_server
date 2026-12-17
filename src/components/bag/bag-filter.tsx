'use client'

import { useEffect, useState } from 'react'

function toDateInput(ms: number | null): string {
  if (!ms) return ''
  const d = new Date(ms)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function fromDateInput(value: string): number | null {
  if (!value) return null
  // 按本地日历日正午解析，避免时区边界把日期推前/推后一天
  const d = new Date(`${value}T12:00:00`)
  return Number.isNaN(d.getTime()) ? null : d.getTime()
}

export function BagFilter({
  open,
  startTime,
  endTime,
  onClose,
  onConfirm,
  onToast,
}: {
  open: boolean
  startTime: number | null
  endTime: number | null
  onClose: () => void
  onConfirm: (start: number | null, end: number | null) => void
  onToast: (msg: string) => void
}) {
  const [draftStart, setDraftStart] = useState<number | null>(null)
  const [draftEnd, setDraftEnd] = useState<number | null>(null)

  useEffect(() => {
    if (open) {
      setDraftStart(startTime)
      setDraftEnd(endTime)
    }
  }, [open, startTime, endTime])

  if (!open) return null

  function handleReset() {
    setDraftStart(null)
    setDraftEnd(null)
  }

  function handleConfirm() {
    const hasStart = !!draftStart
    const hasEnd = !!draftEnd
    if (hasStart !== hasEnd) {
      onToast(hasStart ? '請選擇結束時間' : '請選擇開始時間')
      return
    }
    onConfirm(draftStart, draftEnd)
  }

  return (
    <div className="hx-bag-filter-mask" onClick={onClose}>
      <div className="hx-bag-filter-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="hx-bag-filter-head">
          <div className="hx-bag-filter-title">篩選</div>
          <button type="button" className="hx-bag-filter-close" aria-label="關閉" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="hx-bag-filter-body">
          <div className="hx-bag-filter-label">入手時間</div>
          <div className="hx-bag-filter-dates">
            <label className="hx-bag-filter-date">
              <input
                type="date"
                value={toDateInput(draftStart)}
                max={toDateInput(draftEnd) || undefined}
                onChange={(e) => setDraftStart(fromDateInput(e.target.value))}
              />
              {!draftStart && <span className="hx-bag-filter-placeholder">開始時間</span>}
            </label>
            <span className="hx-bag-filter-dash">-</span>
            <label className="hx-bag-filter-date">
              <input
                type="date"
                value={toDateInput(draftEnd)}
                min={toDateInput(draftStart) || undefined}
                onChange={(e) => setDraftEnd(fromDateInput(e.target.value))}
              />
              {!draftEnd && <span className="hx-bag-filter-placeholder">結束時間</span>}
            </label>
          </div>
        </div>

        <div className="hx-bag-filter-actions">
          <button type="button" className="hx-bag-filter-btn hx-bag-filter-btn--reset" onClick={handleReset}>
            重置
          </button>
          <button type="button" className="hx-bag-filter-btn hx-bag-filter-btn--ok" onClick={handleConfirm}>
            確定
          </button>
        </div>
        <div className="hx-bag-filter-safe" />
      </div>
    </div>
  )
}

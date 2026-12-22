'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`

// 与旧 PLAY_TYPE 一致：LIMITED=2
const MODE_PLAY_TYPE = {
  BOUNDLESS: 1,
  LIMITED: 2,
  DIY: 4,
  STAGES: 5,
  CASING: 6,
  KING: 8,
  TOUCH: 9,
} as const

export type WelfareTaskMode = keyof typeof MODE_PLAY_TYPE

type UserFlowRuleItem = {
  is_cur_rule: number
  is_finish: number
  milk_subsidy_lower: number | string
  rate: number
}

type UserFlowRule = {
  list: UserFlowRuleItem[]
  total_price: number | string
  next_grade_diff: number | string
  milk_subsidy_play_type: string
}

function parsePlayTypes(value: string) {
  const types = new Set<number>()
  for (const part of String(value || '').split(',')) {
    if (!part.trim()) continue
    const num = Number(part)
    if (!Number.isNaN(num)) types.add(num)
  }
  return types
}

function hasMilkSubsidyPlayType(playTypeCsv: string, playType: number) {
  const types = parsePlayTypes(playTypeCsv)
  return types.has(0) || types.has(playType) // 0 表示全部玩法
}

// 对齐旧 com-welfare-task：流水返利进度条
export function WelfareTask({
  mode,
  className,
}: {
  mode: WelfareTaskMode
  className?: string
  onToast?: (msg: string) => void // 保留兼容；跳转 /rebate 后不再 toast
}) {
  const router = useRouter()
  const [rule, setRule] = useState<UserFlowRule | null>(null)

  useEffect(() => {
    const token = getStoredToken()
    if (!token) {
      setRule(null)
      return
    }
    let cancelled = false
    void fetch('/api/client/user/getUserFlowRuleList', {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (res.status === 401) {
          if (!cancelled) setRule(null)
          return
        }
        const body = (await res.json()) as ApiResult<UserFlowRule>
        if (!cancelled) setRule(body.code === 0 ? body.data : null)
      })
      .catch(() => {
        if (!cancelled) setRule(null)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const playType = MODE_PLAY_TYPE[mode]
  const pendingIndex = rule?.list.findIndex(item => Number(item.is_finish) === 0) ?? -1
  const isEmpty = !rule || rule.list.length === 0
  const isAll = !isEmpty && pendingIndex < 0
  const stageData = !isEmpty && pendingIndex >= 0 ? rule!.list[pendingIndex] : undefined

  const progressWidth = useMemo(() => {
    const lower = Number(stageData?.milk_subsidy_lower || 0)
    if (!lower) return isAll ? '100%' : '0%'
    const ratio = Number(rule?.total_price || 0) / lower
    return `${Math.min(Math.max(ratio, 0), 1) * 100}%`
  }, [stageData, rule?.total_price, isAll])

  const isShow = Boolean(
    rule
    && !isEmpty
    && !isAll
    && playType != null
    && hasMilkSubsidyPlayType(rule.milk_subsidy_play_type, playType),
  )

  if (!isShow || !rule) return null

  return (
    <div
      className={className}
      style={{ width: r(720), marginLeft: 'auto', marginRight: 'auto' }}
    >
      <button
        type="button"
        onClick={() => router.push('/rebate')}
        style={{
          boxSizing: 'border-box',
          height: r(134),
          width: '100%',
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: r(40),
          padding: `0 ${r(30)} ${r(20)} ${r(200)}`,
          border: 'none',
          backgroundImage: 'url(/static/images/welfare-task-blue-bg.png)',
          backgroundSize: '100% 100%',
          backgroundRepeat: 'no-repeat',
          cursor: 'pointer',
          appearance: 'none',
        }}
      >
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              gap: r(6),
              fontWeight: 900,
              color: '#000',
            }}
          >
            <span style={{ fontSize: r(22), fontFamily: 'PingFang SC, PingFang TC, sans-serif' }}>
              再抽賞
            </span>
            <span
              style={{
                fontSize: r(30),
                fontWeight: 900,
                color: '#FFEA2A',
                WebkitTextStroke: `${r(4)} #000`,
                WebkitTextFillColor: '#FFEA2A',
                paintOrder: 'stroke fill',
                fontFamily: 'Outfit, PingFang SC, sans-serif',
                lineHeight: 1,
              }}
            >
              {`${rule.next_grade_diff ?? 0}`}
            </span>
            <span style={{ fontSize: r(22), fontFamily: 'PingFang SC, PingFang TC, sans-serif' }}>
              返
            </span>
            <span
              style={{
                fontSize: r(30),
                fontWeight: 900,
                color: '#FFEA2A',
                WebkitTextStroke: `${r(4)} #000`,
                WebkitTextFillColor: '#FFEA2A',
                paintOrder: 'stroke fill',
                fontFamily: 'Outfit, PingFang SC, sans-serif',
                lineHeight: 1,
              }}
            >
              {`${stageData?.rate ?? 0}%`}
            </span>
          </div>
          {/* 对齐旧 progress-bar：12rpx 高 + 2rpx 黑边；勿用 2px，border-box 下会把黄条压成细线 */}
          <div
            style={{
              boxSizing: 'border-box',
              height: r(12),
              width: '100%',
              border: `${r(2)} solid #000000`,
              overflow: 'hidden',
              marginTop: r(4),
              marginBottom: r(10),
              background: '#0099e7',
              borderRadius: r(8),
            }}
          >
            <div
              style={{
                height: '100%',
                width: progressWidth,
                borderRadius: r(8),
                background: '#fdd329',
              }}
            />
          </div>
        </div>
        <img
          src="/static/images/welfare-task-right-btn.png"
          alt=""
          style={{
            marginBottom: r(14),
            height: r(44),
            width: r(126),
            flexShrink: 0,
            pointerEvents: 'none',
          }}
        />
      </button>
    </div>
  )
}

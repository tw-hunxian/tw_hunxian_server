'use client'

import type { CSSProperties } from 'react'
import { useCallback, useEffect, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'
import { CardVip } from '@/components/vip-points/card-vip'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`
const POINTS_NAME = '積分'

type DailyRewardItem = {
  vip_daily_reward_id: number
  reward_type: number
  reward_value: number
  num: number
  receive_status: number
  name: string
}

const strokeYellow: CSSProperties = {
  color: '#FFE957',
  WebkitTextStroke: '1px #000',
  paintOrder: 'stroke fill',
  fontWeight: 700,
}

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

export function TaskDaily({
  onRefresh,
  onToast,
}: {
  onRefresh?: () => void
  onToast?: (msg: string) => void
}) {
  const [list, setList] = useState<DailyRewardItem[]>([])
  const [noData, setNoData] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)

  const load = useCallback(async () => {
    const token = getStoredToken()
    if (!token) return
    setNoData(false)
    const res = await authFetch<DailyRewardItem[]>('/api/client/vip/getDailyRewardList')
    if (res.code !== 0 || !res.data) {
      setList([])
      setNoData(true)
      return
    }
    const rows = res.data.map((item) => {
      if (item.reward_type === 0) {
        return { ...item, name: `${POINTS_NAME}獎勵` }
      }
      return item
    })
    setList(rows)
    setNoData(rows.length === 0)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function handleReceive(item: DailyRewardItem) {
    if (busyId != null) return
    setBusyId(item.vip_daily_reward_id)
    const res = await authFetch<null>('/api/client/vip/receiveSingleDailyReward', {
      method: 'POST',
      body: JSON.stringify({ vip_daily_reward_id: item.vip_daily_reward_id }),
    })
    setBusyId(null)
    if (res.code !== 0) {
      onToast?.(res.msg || '領取失敗')
      return
    }
    onToast?.('領取成功')
    await load()
    onRefresh?.()
  }

  return (
    <CardVip style={{ marginLeft: 'auto', marginRight: 'auto' }}>
      <img
        src="/static/images/vip-points-daily-tag.png"
        alt=""
        style={{
          display: 'block',
          width: r(257),
          height: r(113),
          marginTop: r(-56),
          marginBottom: r(10),
        }}
      />
      <div style={{ display: 'flex', flexDirection: 'column', gap: r(20) }}>
        {list.map((item, index) => (
          <div
            key={`${item.vip_daily_reward_id}-${index}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: r(20),
              borderRadius: 16,
              background: '#fff',
              padding: r(24),
            }}
          >
            <div
              style={{
                position: 'relative',
                width: r(102),
                height: r(102),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  borderRadius: '999px',
                  background: '#FCD214',
                }}
              />
              {item.reward_type === 0 ? (
                <img
                  src="/static/images/monopoly-jl-3.png"
                  alt=""
                  style={{ position: 'relative', width: r(70), height: r(70), objectFit: 'contain' }}
                />
              ) : null}
              {item.reward_type === 2 ? (
                <img
                  src="/static/images/monopoly-jl-4.png"
                  alt=""
                  style={{ position: 'relative', width: r(70), height: r(70), objectFit: 'contain' }}
                />
              ) : null}
            </div>
            <div style={{ flex: 1, display: 'flex', gap: r(10), minWidth: 0 }}>
              <div
                style={{
                  flex: 1,
                  fontSize: r(24),
                  fontWeight: 900,
                  color: '#000',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {item.name}
              </div>
              {item.reward_type === 0 ? (
                <div style={{ fontSize: r(24), ...strokeYellow }}>{`+${item.reward_value}`}</div>
              ) : null}
              {item.reward_type === 2 ? (
                <div style={{ fontSize: r(24), ...strokeYellow }}>{`×${item.num}`}</div>
              ) : null}
            </div>
            {item.receive_status === 0 ? (
              <button
                type="button"
                onClick={() => { void handleReceive(item) }}
                style={{
                  appearance: 'none',
                  border: 'none',
                  background: 'transparent',
                  position: 'relative',
                  width: r(160),
                  height: r(64),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 0,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <img
                  src="/static/images/vip-btn-1.png"
                  alt=""
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
                />
                <span style={{ position: 'relative', fontSize: r(24), fontWeight: 900, color: '#000' }}>
                  領取
                </span>
              </button>
            ) : null}
            {item.receive_status === 1 ? (
              <div
                style={{
                  position: 'relative',
                  width: r(160),
                  height: r(64),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <img
                  src="/static/images/vip-btn-2.png"
                  alt=""
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
                />
                <span style={{ position: 'relative', fontSize: r(24), fontWeight: 900, color: '#000' }}>
                  已領取
                </span>
              </div>
            ) : null}
          </div>
        ))}
        {noData ? (
          <div style={{ textAlign: 'center', color: '#999', fontSize: r(22), padding: r(40) }}>
            暫無數據
          </div>
        ) : null}
      </div>
    </CardVip>
  )
}

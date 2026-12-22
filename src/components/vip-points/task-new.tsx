'use client'

import type { CSSProperties } from 'react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'
import { AdPop, type AdPopData } from '@/components/vip-points/ad-pop'
import { CardVip } from '@/components/vip-points/card-vip'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`
const POINTS_NAME = '積分'

const NEW_WELFARE_TITLE: Record<number, { title: string, desc: string }> = {
  0: { title: '福利活動', desc: '查看更多平台新人活動' },
  1: { title: '添加客服', desc: '添加客服領取新人福利' },
  2: { title: '個性專屬', desc: '修改昵稱頭像領取福利' },
}

type NewWelfareItem = AdPopData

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

export function TaskNew({
  onRefresh,
  onToast,
}: {
  onRefresh?: () => void
  onToast?: (msg: string) => void
}) {
  const [list, setList] = useState<NewWelfareItem[]>([])
  const [adOpen, setAdOpen] = useState(false)
  const [adData, setAdData] = useState<NewWelfareItem | null>(null)

  const load = useCallback(async () => {
    const token = getStoredToken()
    if (!token) return
    const res = await authFetch<NewWelfareItem[]>('/api/client/task/newWelfareList')
    if (res.code !== 0 || !res.data) {
      setList([])
      return
    }
    setList(res.data)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const show = useMemo(() => {
    if (list.length === 0) return false
    const someOn = list.some(item => String(item.switch) === '1')
    const allDone = list.every(item => item.status === 1)
    return someOn && !allDone
  }, [list])

  function handleGo(item: NewWelfareItem) {
    if (item.type === 2) {
      onToast?.('資料頁尚未接入')
      return
    }
    setAdData(item)
    setAdOpen(true)
  }

  async function handleAdComplete() {
    if (!adData) return
    const res = await authFetch<null>('/api/client/task/receiveNewWelfare', {
      method: 'POST',
      body: JSON.stringify({ source_id: adData.type }),
    })
    if (res.code !== 0) {
      onToast?.(res.msg || '領取失敗')
      return
    }
    setAdData(prev => (prev ? { ...prev, status: 1 } : prev))
    onToast?.(`任務完成, 獲得${adData.points}${POINTS_NAME}`)
    await load()
    onRefresh?.()
  }

  if (!show) {
    return (
      <AdPop
        open={adOpen}
        data={adData}
        onClose={() => setAdOpen(false)}
        onComplete={() => { void handleAdComplete() }}
      />
    )
  }

  return (
    <>
      <CardVip style={{ marginLeft: 'auto', marginRight: 'auto' }}>
        <img
          src="/static/images/vip-points-new-tag.png"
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
          {list.map((item, index) => {
            if (item.status !== 0) return null
            const copy = NEW_WELFARE_TITLE[item.type] ?? { title: '', desc: '' }
            return (
              <div
                key={`${item.type}-${index}`}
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
                    width: r(102),
                    height: r(102),
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <img
                    src={item.icon}
                    alt=""
                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                  />
                </div>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: r(10), minWidth: 0 }}>
                  <div style={{ display: 'flex', gap: r(10) }}>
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
                      {copy.title}
                    </div>
                    <div style={{ fontSize: r(24), ...strokeYellow }}>{`+${item.points}`}</div>
                  </div>
                  <div style={{ fontSize: r(20), color: '#999', fontWeight: 400 }}>{copy.desc}</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleGo(item)}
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
                    去完成
                  </span>
                </button>
              </div>
            )
          })}
        </div>
      </CardVip>
      <AdPop
        open={adOpen}
        data={adData}
        onClose={() => setAdOpen(false)}
        onComplete={() => { void handleAdComplete() }}
      />
    </>
  )
}

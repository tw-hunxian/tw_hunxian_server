'use client'

import type { CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'
import { CardVip } from '@/components/vip-points/card-vip'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`

type RewardItem = {
  reward_type: number
  reward_value: string
  num: number
}

type TaskItem = {
  task_id: number
  name: string
  icon: string
  introduce: string
  complete: number
  undone: number
  box_type: number
  receive_status: number
  reward_list: RewardItem[]
}

const strokeYellow: CSSProperties = {
  color: '#FFE957',
  WebkitTextStroke: '1px #000',
  paintOrder: 'stroke fill',
  fontWeight: 700,
}

const TABS = [
  {
    icon: '/static/images/vip-points-weekly-day-tag.png',
    iconUn: '/static/images/vip-points-weekly-day-tag-un.png',
  },
  {
    icon: '/static/images/vip-points-weekly-tag.png',
    iconUn: '/static/images/vip-points-weekly-tag-un.png',
  },
] as const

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

function taskRewardText(item: TaskItem) {
  const pointsList = (item.reward_list ?? []).filter(
    reward => reward.reward_type === 0 || reward.reward_type === 4,
  )
  if (pointsList.length > 0) return `+${pointsList[0].reward_value}`
  return '0'
}

export function TaskWeekly({
  onRefresh,
  onToast,
}: {
  onRefresh?: () => void
  onToast?: (msg: string) => void
}) {
  const router = useRouter()
  const [tab, setTab] = useState(0)
  const [list, setList] = useState<TaskItem[]>([])
  const [noData, setNoData] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)

  const load = useCallback(async (tabIndex: number) => {
    const token = getStoredToken()
    if (!token) return
    setNoData(false)
    const taskType = tabIndex === 0 ? 1 : 2
    const qs = new URLSearchParams({
      task_category: '1',
      task_type: String(taskType),
      page: '1',
      page_size: '100',
    })
    const res = await authFetch<{ list: TaskItem[] }>(`/api/client/task/lists?${qs}`)
    if (res.code !== 0 || !res.data) {
      setList([])
      setNoData(true)
      return
    }
    const rows = res.data.list ?? []
    setList(rows)
    setNoData(rows.length === 0)
  }, [])

  useEffect(() => {
    void load(tab)
  }, [tab, load])

  function handleTab(index: number) {
    if (index === tab) return
    setTab(index)
    setList([])
  }

  function handleGoTo(item: TaskItem) {
    // 0/1/2/5/6/8 → 首页；4 → DIY；9 → 对对碰；其余敬請期待
    const boxType = item.box_type
    if ([0, 1, 2, 5, 6, 8].includes(boxType)) {
      router.push('/')
      return
    }
    if (boxType === 4) {
      router.push('/diy')
      return
    }
    if (boxType === 9) {
      router.push('/touch')
      return
    }
    onToast?.('敬請期待')
  }

  async function handleReceive(item: TaskItem) {
    if (busyId != null) return
    setBusyId(item.task_id)
    const res = await authFetch<null>('/api/client/task/receiveReward', {
      method: 'POST',
      body: JSON.stringify({ task_id: item.task_id }),
    })
    setBusyId(null)
    if (res.code !== 0) {
      onToast?.(res.msg || '領取失敗')
      return
    }
    onToast?.('領取成功')
    await load(tab)
    onRefresh?.()
  }

  return (
    <CardVip style={{ marginLeft: 'auto', marginRight: 'auto' }}>
      <div style={{ display: 'flex', height: r(113), marginTop: r(-56), marginBottom: r(10) }}>
        {TABS.map((item, index) => (
          <button
            key={item.icon}
            type="button"
            onClick={() => handleTab(index)}
            style={{
              appearance: 'none',
              border: 'none',
              background: 'transparent',
              position: 'relative',
              width: r(257),
              height: r(113),
              padding: 0,
              cursor: 'pointer',
            }}
          >
            <img
              src={item.iconUn}
              alt=""
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
            />
            <img
              src={item.icon}
              alt=""
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                opacity: tab === index ? 1 : 0,
                transition: 'opacity 0.3s',
              }}
            />
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: r(20) }}>
        {list.map((item, index) => {
          const progress = Number(item.complete) > 0
            ? Math.min(100, (item.undone / item.complete) * 100)
            : 0
          return (
            <div
              key={`${item.task_id}-${index}`}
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
                    {item.name}
                  </div>
                  <div style={{ fontSize: r(24), ...strokeYellow }}>{taskRewardText(item)}</div>
                </div>
                <div style={{ fontSize: r(20), color: '#999', fontWeight: 400 }}>{item.introduce}</div>
                {Number(item.complete) > 0 ? (
                  <div
                    style={{
                      position: 'relative',
                      overflow: 'hidden',
                      borderRadius: 999,
                      background: '#F5F5F5',
                    }}
                  >
                    <div
                      style={{
                        width: `${progress}%`,
                        height: r(20),
                        background: '#FCD214',
                      }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: r(18),
                        color: '#000',
                        fontFamily: 'var(--font-outfit)',
                      }}
                    >
                      {`${item.undone}/${item.complete}`}
                    </div>
                  </div>
                ) : null}
              </div>
              {item.receive_status === 0 ? (
                <button
                  type="button"
                  onClick={() => handleGoTo(item)}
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
              ) : null}
              {item.receive_status === 1 ? (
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
                    src="/static/images/vip-btn-3.png"
                    alt=""
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
                  />
                  <span style={{ position: 'relative', fontSize: r(24), fontWeight: 900, color: '#000' }}>
                    領取
                  </span>
                </button>
              ) : null}
              {item.receive_status === 2 ? (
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
          )
        })}
        {noData ? (
          <div style={{ textAlign: 'center', color: '#999', fontSize: r(22), padding: r(40) }}>
            暫無數據
          </div>
        ) : null}
      </div>
    </CardVip>
  )
}

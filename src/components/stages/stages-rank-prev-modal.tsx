'use client'

import { useEffect, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`

type RankingItem = {
  uid: number
  finish_num: number
  nickname: string
  avatar: string
  ranking: number
}

type RankingListRes = {
  ranking_list?: RankingItem[]
}

async function fetchPrev(stagesId: number): Promise<RankingItem | null> {
  const headers: HeadersInit = {}
  const token = getStoredToken()
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(
    `/api/client/ranking/lists?master_id=${stagesId}&page_size=1&is_prev=1`,
    { headers, cache: 'no-store' },
  )
  const json = (await res.json()) as ApiResult<RankingListRes>
  if (json.code !== 0 || !json.data?.ranking_list?.length) return null
  return json.data.ranking_list[0] ?? null
}

// 对齐 stages/components/prev.vue
export function StagesRankPrevModal({
  open,
  stagesId,
  onClose,
}: {
  open: boolean
  stagesId: number
  onClose: () => void
}) {
  const [prev, setPrev] = useState<RankingItem | null>(null)
  const [empty, setEmpty] = useState(false)

  useEffect(() => {
    if (!open || stagesId < 1) return
    setEmpty(false)
    setPrev(null)
    void fetchPrev(stagesId).then((item) => {
      if (item?.uid) setPrev(item)
      else setEmpty(true)
    })
  }, [open, stagesId])

  if (!open) return null

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        background: 'rgba(0,0,0,0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onClick={onClose}
    >
      <div
        style={{
          position: 'relative',
          boxSizing: 'border-box',
          width: r(642),
          height: r(700),
          padding: `${r(155)} ${r(75)} ${r(126)} ${r(52)}`,
          backgroundImage: 'url(/static/images/stages-rank-prev-bg.png)',
          backgroundSize: '100% 100%',
          backgroundRepeat: 'no-repeat',
        }}
        onClick={e => e.stopPropagation()}
      >
        <button
          type="button"
          aria-label="關閉"
          onClick={onClose}
          style={{
            appearance: 'none', border: 'none', background: 'transparent', padding: 0,
            position: 'absolute', right: 0, top: 0, width: r(80), height: r(80), cursor: 'pointer',
          }}
        />
        {prev?.uid ? (
          <>
            <div style={{ position: 'relative', margin: '0 auto', width: r(210), height: r(210) }}>
              <img
                src={prev.avatar || '/static/images/default-avatar.png'}
                alt=""
                style={{
                  position: 'absolute',
                  left: r(27),
                  top: r(28),
                  width: r(166),
                  height: r(166),
                  borderRadius: '50%',
                  objectFit: 'cover',
                }}
              />
              <img
                src="/static/images/stages-rank-prev-top.png"
                alt=""
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
              />
            </div>
            <div
              style={{
                position: 'relative',
                marginTop: r(10),
                marginBottom: r(40),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: r(10),
              }}
            >
              <img src="/static/images/stages-rank-prev-icon.png" alt="" style={{ width: r(54), height: r(59) }} />
              <span
                style={{
                  color: '#fff',
                  fontSize: r(32),
                  fontWeight: 600,
                  WebkitTextStroke: '2px #000',
                  paintOrder: 'stroke fill',
                  maxWidth: r(360),
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {prev.nickname}
              </span>
            </div>
            <div style={{ position: 'relative', height: r(110) }}>
              <img
                src="/static/images/stages-rank-prev-btn.png"
                alt=""
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
              />
              <div
                style={{
                  position: 'relative',
                  boxSizing: 'border-box',
                  height: '100%',
                  paddingTop: r(26),
                  textAlign: 'center',
                  color: '#FAAE00',
                  fontSize: r(32),
                  fontWeight: 600,
                  WebkitTextStroke: '2px #000',
                  paintOrder: 'stroke fill',
                }}
              >
                {`通關次數：${prev.finish_num}`}
              </div>
            </div>
          </>
        ) : empty ? (
          <div style={{ paddingTop: r(80), textAlign: 'center', color: '#fff', fontSize: r(28) }}>暫無上期排行</div>
        ) : null}
      </div>
    </div>
  )
}

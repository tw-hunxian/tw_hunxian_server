'use client'

import type { CSSProperties } from 'react'
import { useEffect, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`

function StrokeText({
  text,
  color = '#fff',
  fontSize,
  fontWeight = 700,
  style,
}: {
  text: string
  color?: string
  fontSize?: string
  fontWeight?: number
  style?: CSSProperties
}) {
  return (
    <span
      style={{
        display: 'block',
        color,
        fontSize,
        fontWeight,
        fontFamily: "'Source Han Sans CN', sans-serif",
        WebkitTextStroke: '2px #000',
        WebkitTextFillColor: color,
        paintOrder: 'stroke fill',
        lineHeight: 1,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        ...style,
      }}
    >
      {text}
    </span>
  )
}

type BigKing = {
  uid?: number
  nickname?: string
  avatar?: string
  sort_num?: number
  total_num?: number
  total_integral?: number
}

type MyRanking = {
  uid?: number
  nickname?: string
  avatar?: string
  total_num?: number
  total_integral?: number
  ranking?: number
}

type RankItem = {
  ranking: number
  nickname: string
  avatar: string
  num: number
  integral: number
}

type RankingData = {
  list: RankItem[]
  big_king: BigKing
  my_ranking: MyRanking
}

async function fetchRanking(kingId: number): Promise<RankingData | null> {
  const headers: HeadersInit = {}
  const token = getStoredToken()
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(`/api/client/king/ranking?king_id=${kingId}&page=1&page_size=20`, {
    headers,
    cache: 'no-store',
  })
  const json = (await res.json()) as ApiResult<RankingData>
  if (json.code !== 0 || !json.data) return null
  return json.data
}

// 对齐 pagesA/pages/king/components/rank.vue
export function KingRankModal({
  open,
  kingId,
  onClose,
}: {
  open: boolean
  kingId: number
  onClose: () => void
}) {
  const [data, setData] = useState<RankingData | null>(null)

  useEffect(() => {
    if (!open || kingId < 1) return
    void fetchRanking(kingId).then(setData)
  }, [open, kingId])

  if (!open) return null

  const king = data?.big_king ?? {}
  const my = data?.my_ranking ?? {}
  const list = data?.list ?? []

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 80,
        background: 'rgba(0,0,0,0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onClick={onClose}
    >
      {/* 旧版 w-90vw rounded-20rpx + vip-bg */}
      <div
        style={{
          boxSizing: 'border-box',
          width: '90vw',
          borderRadius: r(20),
          overflow: 'hidden',
          backgroundImage: 'url(/static/images/vip-bg.png)',
          backgroundSize: 'cover',
        }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ padding: r(20) }}>
          {/* 旧版 h115rpx w639rpx pl-140rpx pr-40rpx pt-10rpx */}
          <div
            style={{
              position: 'relative',
              margin: '0 auto',
              boxSizing: 'border-box',
              height: r(115),
              width: r(639),
              maxWidth: '100%',
              display: 'flex',
              alignItems: 'center',
              gap: r(20),
              paddingLeft: r(140),
              paddingRight: r(40),
              paddingTop: r(10),
              backgroundImage: 'url(/static/images/king-header.png)',
              backgroundSize: '100% 100%',
            }}
          >
            {king.uid
              ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', flex: 1, minWidth: 0 }}>
                    <StrokeText
                      text={`大魔王：${king.nickname || ''}`}
                      fontSize={r(24)}
                      style={{ maxWidth: '100%' }}
                    />
                    <StrokeText
                      text={`第 ${king.sort_num ?? 0} 抽晋升大魔王`}
                      color="#FFED61"
                      fontSize={r(20)}
                    />
                  </div>
                )
              : (
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <StrokeText text="暫無魔王" fontSize={r(24)} />
                  </div>
                )}
            <div
              style={{
                marginLeft: 'auto',
                height: r(50),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 999,
                background: 'rgba(255,255,255,0.5)',
                padding: `0 ${r(16)}`,
                flexShrink: 0,
              }}
            >
              <StrokeText text={`已占領${king.total_num ?? 0}抽`} fontSize={r(20)} />
            </div>
          </div>

          {/* 旧版 mt-20rpx rounded-12px bg-#FFEB57 p-16rpx b-1px-#000 */}
          <div
            style={{
              marginTop: r(20),
              borderRadius: 12,
              background: '#FFEB57',
              padding: r(16),
              border: '1px solid #000',
            }}
          >
            <div style={{ overflow: 'hidden', borderRadius: 10 }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 2fr 2fr 2fr',
                  alignItems: 'center',
                  gap: 6,
                  background: '#FFC600',
                  padding: `${r(20)} 0`,
                  textAlign: 'center',
                  fontSize: r(24),
                }}
              >
                <StrokeText text="排名" style={{ textAlign: 'center' }} />
                <StrokeText text="用戶" style={{ textAlign: 'center' }} />
                <StrokeText text="纍計抽數" style={{ textAlign: 'center' }} />
                <StrokeText text="纍計收益" style={{ textAlign: 'center' }} />
              </div>
              {/* 旧版 h-40vh，固定高度 */}
              <div style={{ height: '40vh', overflowY: 'auto', background: '#FFFCF3' }}>
                {list.map(item => (
                  <div
                    key={`${item.ranking}-${item.nickname}`}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 2fr 2fr 2fr',
                      alignItems: 'center',
                      gap: 6,
                      padding: `${r(12)} 0`,
                      textAlign: 'center',
                      fontSize: r(24),
                    }}
                  >
                    <div>{item.ranking}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: r(12), minWidth: 0 }}>
                      <img
                        src={item.avatar || '/static/images/king-king.png'}
                        alt=""
                        style={{ width: r(50), height: r(50), borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
                      />
                      <div style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'left' }}>
                        {item.nickname}
                      </div>
                    </div>
                    <div>{item.num}</div>
                    <div>{item.integral}</div>
                  </div>
                ))}
                {list.length === 0 && (
                  <div style={{ padding: r(40), textAlign: 'center', color: '#666', fontSize: r(24) }}>暫無數據</div>
                )}
                {/* 旧版 maxPage:1，加载完即 finished */}
                {data != null && (
                  <div style={{ padding: `${r(16)} 0 ${r(24)}`, textAlign: 'center', color: '#c8c8c8', fontSize: r(22) }}>
                    已全部加載
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 旧版 rounded-t-12px bg-#FFD02E p-20rpx pb-30rpx */}
        <div style={{ borderTopLeftRadius: 12, borderTopRightRadius: 12, background: '#FFD02E', padding: `${r(20)} ${r(20)} ${r(30)}` }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 2fr 2fr 2fr',
              alignItems: 'center',
              gap: 6,
              borderRadius: 12,
              background: '#FFEC5E',
              padding: `${r(12)} 0`,
              textAlign: 'center',
              fontSize: r(24),
              fontWeight: 700,
              color: '#000',
            }}
          >
            <div>{my.ranking || '-'}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: r(12), minWidth: 0 }}>
              <img
                src={my.avatar || '/static/images/king-king.png'}
                alt=""
                style={{ width: r(56), height: r(56), borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
              />
              <div style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'left' }}>
                {my.nickname || '未登入'}
              </div>
            </div>
            <div>{my.total_num ?? 0}</div>
            <div>{my.total_integral ?? 0}</div>
          </div>
        </div>
      </div>
    </div>
  )
}

'use client'

import type { CSSProperties } from 'react'
import { useEffect, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'
import { StagesRankFirstModal } from '@/components/stages/stages-rank-first-modal'
import { StagesRankPrevModal } from '@/components/stages/stages-rank-prev-modal'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`

function StrokeText({
  text,
  fontSize,
  style,
}: {
  text: string | number
  fontSize: string
  style?: CSSProperties
}) {
  return (
    <span
      style={{
        color: '#fff',
        fontSize,
        fontWeight: 600,
        WebkitTextStroke: '2px #000',
        paintOrder: 'stroke fill',
        lineHeight: 1,
        ...style,
      }}
    >
      {text}
    </span>
  )
}

type RankingItem = {
  uid: number
  finish_num: number
  nickname: string
  avatar: string
  ranking: number
}

type MyRanking = {
  uid?: number
  finish_num?: number
  nickname?: string
  avatar?: string
  ranking?: number
}

type RankingListRes = {
  ranking_id?: number
  ranking_list?: RankingItem[]
  my_ranking?: MyRanking
}

async function fetchRank(stagesId: number): Promise<RankingListRes | null> {
  const headers: HeadersInit = {}
  const token = getStoredToken()
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(
    `/api/client/ranking/lists?master_id=${stagesId}&page_size=20&is_prev=0`,
    { headers, cache: 'no-store' },
  )
  const json = (await res.json()) as ApiResult<RankingListRes>
  if (json.code !== 0 || !json.data || !json.data.ranking_id) return null
  return json.data
}

// 对齐 stages/components/rank.vue
export function StagesRankModal({
  open,
  stagesId,
  onClose,
}: {
  open: boolean
  stagesId: number
  onClose: () => void
}) {
  const [list, setList] = useState<RankingItem[]>([])
  const [my, setMy] = useState<MyRanking>({})
  const [empty, setEmpty] = useState(false)
  const [prevOpen, setPrevOpen] = useState(false)
  const [firstOpen, setFirstOpen] = useState(false)

  useEffect(() => {
    if (!open || stagesId < 1) return
    setEmpty(false)
    void fetchRank(stagesId).then((data) => {
      const rows = data?.ranking_list ?? []
      setList(rows)
      setMy(data?.my_ranking ?? {})
      setEmpty(rows.length === 0)
    })
  }, [open, stagesId])

  if (!open) return null

  return (
    <>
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
        <div
          style={{
            position: 'relative',
            boxSizing: 'border-box',
            width: r(642),
            height: r(1025),
            padding: `${r(135)} ${r(36)} ${r(235)} ${r(16)}`,
            backgroundImage: 'url(/static/images/stages-rank-bg.png)',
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
          <div style={{ height: '100%', overflowY: 'auto' }}>
            {list.map((item, index) => (
              <div key={`${item.uid}-${index}`} style={{ position: 'relative', height: r(104) }}>
                <img
                  src={
                    index <= 2
                      ? `/static/images/stages-rank-${index + 1}.png`
                      : '/static/images/stages-rank-other.png'
                  }
                  alt=""
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
                />
                <div
                  style={{
                    position: 'relative',
                    height: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    paddingRight: r(46),
                  }}
                >
                  <div style={{ boxSizing: 'border-box', width: r(110), paddingLeft: r(10), textAlign: 'center' }}>
                    {index >= 3 ? <StrokeText text={index + 1} fontSize={r(32)} /> : null}
                  </div>
                  <img
                    src={item.avatar || '/static/images/default-avatar.png'}
                    alt=""
                    style={{
                      boxSizing: 'border-box',
                      width: r(62),
                      height: r(62),
                      borderRadius: '50%',
                      background: '#000',
                      border: '1px solid #000',
                      objectFit: 'cover',
                    }}
                  />
                  <StrokeText
                    text={item.nickname}
                    fontSize={r(26)}
                    style={{
                      marginLeft: r(18),
                      flex: 1,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  />
                  <StrokeText text={item.finish_num} fontSize={r(32)} style={{ marginLeft: r(20) }} />
                </div>
              </div>
            ))}
            {empty ? (
              <div style={{ padding: r(80), textAlign: 'center', color: '#fff', fontSize: r(28) }}>暫無排行</div>
            ) : null}
          </div>

          {my.uid ? (
            <div
              style={{
                position: 'absolute',
                bottom: r(120),
                left: 0,
                right: 0,
                height: r(104),
              }}
            >
              <div
                style={{
                  position: 'relative',
                  height: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  paddingRight: r(66),
                  paddingLeft: r(16),
                }}
              >
                <div style={{ boxSizing: 'border-box', width: r(110), paddingLeft: r(10), textAlign: 'center' }}>
                  <StrokeText text={my.ranking ?? 0} fontSize={r(32)} />
                </div>
                <img
                  src={my.avatar || '/static/images/default-avatar.png'}
                  alt=""
                  style={{
                    boxSizing: 'border-box',
                    width: r(62),
                    height: r(62),
                    borderRadius: '50%',
                    background: '#000',
                    border: '1px solid #000',
                    objectFit: 'cover',
                  }}
                />
                <StrokeText
                  text={my.nickname ?? ''}
                  fontSize={r(26)}
                  style={{
                    marginLeft: r(18),
                    flex: 1,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                />
                <StrokeText text={my.finish_num ?? 0} fontSize={r(36)} style={{ marginLeft: r(20) }} />
              </div>
            </div>
          ) : null}

          {/* 上期热区 */}
          <button
            type="button"
            aria-label="上期"
            onClick={() => setPrevOpen(true)}
            style={{
              appearance: 'none', border: 'none', background: 'transparent', padding: 0,
              position: 'absolute', bottom: 0, left: r(50), width: r(80), height: r(130), cursor: 'pointer',
            }}
          />
          {/* 榜一热区 */}
          <button
            type="button"
            aria-label="榜一獎勵"
            onClick={() => setFirstOpen(true)}
            style={{
              appearance: 'none', border: 'none', background: 'transparent', padding: 0,
              position: 'absolute', bottom: 0, left: r(170), width: r(130), height: r(130), cursor: 'pointer',
            }}
          />
        </div>
      </div>

      <StagesRankPrevModal open={prevOpen} stagesId={stagesId} onClose={() => setPrevOpen(false)} />
      <StagesRankFirstModal open={firstOpen} stagesId={stagesId} onClose={() => setFirstOpen(false)} />
    </>
  )
}

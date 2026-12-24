'use client'

import type { CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import { COIN_UNIT } from '@/lib/home-mock'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`
const NAV_HEIGHT = 60
const fontOutfit: CSSProperties = { fontFamily: 'var(--font-outfit)' }

type RewardItem = {
  ranking_num?: number
  reward_value?: string | number
  reward_type?: number
  reward_coin_type?: number
  num?: number
  name?: string
  cover_pic?: string
  price?: number
  cost_price?: number
  recovery_price?: number
  goods_type?: number
}

type RankItem = {
  rank: number
  code: string
  nickname: string
  avatar: string
  consumption: number | string
  reward_list?: RewardItem | []
}

type RankDetail = {
  end_time: string
  self_rank: RankItem
  top_list: RankItem[]
}

function isRewardItem(v: RewardItem | [] | undefined): v is RewardItem {
  return !!v && !Array.isArray(v) && Number((v as RewardItem).reward_type) > 0
}

function emptyReward(): RewardItem {
  return {
    ranking_num: 0,
    reward_value: '',
    reward_type: 0,
    reward_coin_type: 0,
    num: 0,
    name: '',
    cover_pic: '',
    price: 0,
    cost_price: 0,
    recovery_price: 0,
    goods_type: 0,
  }
}

function asReward(v: RewardItem | [] | undefined): RewardItem {
  return isRewardItem(v) ? v : emptyReward()
}

function coinIcon(coinType: number | undefined) {
  if (coinType === 2) return '/static/images/monopoly-jl-3.png'
  if (coinType === 3) return '/static/images/monopoly-jl-4.png'
  return '/static/images/custom-biggold-icon.png'
}

function subNum(num: number) {
  return Number(num) < 10 ? `0${num}` : String(num)
}

// 对齐旧 custom-text-stroke
function StrokeText({
  text,
  strokeColor = '#000',
  color = '#fff',
  fontSize,
  fontWeight = 700,
  style,
}: {
  text: string | number
  strokeColor?: string
  color?: string
  fontSize?: string
  fontWeight?: number
  style?: CSSProperties
}) {
  const textStyle: CSSProperties = {
    fontSize,
    fontWeight,
    lineHeight: 1,
    whiteSpace: 'nowrap',
    ...fontOutfit,
  }
  return (
    <span style={{ position: 'relative', display: 'inline-grid', ...style }}>
      <span
        aria-hidden
        style={{
          ...textStyle,
          gridArea: '1 / 1',
          color: 'transparent',
          WebkitTextStroke: `1px ${strokeColor}`,
          pointerEvents: 'none',
        }}
      >
        {text}
      </span>
      <span style={{ ...textStyle, gridArea: '1 / 1', position: 'relative', zIndex: 1, color }}>
        {text}
      </span>
    </span>
  )
}

function RankReward({
  reward,
  bg = '',
  onClick,
}: {
  reward: RewardItem
  bg?: string
  onClick?: () => void
}) {
  if (!reward.reward_type) return null
  const rankingNum = Number(reward.ranking_num || 0)
  const isTop = rankingNum > 0 && rankingNum <= 3
  const topBg: Record<number, string> = {
    1: '/static/images/rank-top1-card.png',
    2: '/static/images/rank-top2-card.png',
    3: '/static/images/rank-top3-card.png',
  }
  const num = reward.reward_type === 2 ? reward.reward_value : reward.num
  let icon = '/static/images/rank-wh.png'
  if (reward.reward_type === 2) icon = coinIcon(reward.reward_coin_type)
  else if (reward.reward_type === 3) icon = reward.cover_pic || icon
  else if (reward.reward_type === 4) icon = '/static/images/monopoly-jl-6.png'

  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        appearance: 'none',
        border: 'none',
        padding: 0,
        position: 'relative',
        width: r(90),
        height: r(90),
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 4,
        backgroundColor: isTop ? 'transparent' : (bg || '#CEC7BD'),
        backgroundImage: isTop ? `url(${topBg[rankingNum]})` : undefined,
        backgroundSize: '100% 100%',
        cursor: rankingNum ? 'pointer' : 'default',
      }}
    >
      <img src={icon} alt="" style={{ width: '54%', height: '54%', objectFit: 'contain' }} />
      {num ? (
        isTop ? (
          <span style={{ position: 'absolute', bottom: 2, right: 4 }}>
            <StrokeText text={`x${num}`} strokeColor="#825104" color="#fff" fontSize={r(16)} />
          </span>
        ) : (
          <span
            style={{
              position: 'absolute',
              bottom: 2,
              right: 2,
              borderRadius: 999,
              background: '#FFCB10',
              padding: '2px 8px',
              fontSize: r(16),
              color: '#4C6784',
              fontWeight: 600,
              lineHeight: 1,
            }}
          >
            x
            {num}
          </span>
        )
      ) : null}
    </button>
  )
}

function PodiumSlot({
  item,
  place,
  onOpenReward,
}: {
  item?: RankItem
  place: 1 | 2 | 3
  onOpenReward: (reward: RewardItem) => void
}) {
  const frame = place === 1
    ? { a: '/static/images/rank-top1-a.png', zu: '/static/images/rank-top1-zu-new.png', aSize: 190, avatar: 150, zuW: 270, mb: -70 }
    : place === 2
      ? { a: '/static/images/rank-top2-a.png', zu: '/static/images/rank-top2-zu-new.png', aSize: 152, avatar: 120, zuW: 238, mb: -50 }
      : { a: '/static/images/rank-top3-a.png', zu: '/static/images/rank-top3-zu-new.png', aSize: 152, avatar: 120, zuW: 240, mb: -50 }

  const offsetStyle: CSSProperties = place === 2
    ? { position: 'relative', right: r(-40) }
    : place === 3
      ? { position: 'relative', left: r(-40) }
      : {}

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', ...offsetStyle }}>
      {item ? (
        <div style={{ position: 'relative', zIndex: 1, marginBottom: r(frame.mb) }}>
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <img src={frame.a} alt="" style={{ width: r(frame.aSize), height: r(frame.aSize) }} />
            <img
              src={item.avatar || '/static/images/user-default-avatar.png'}
              alt=""
              style={{
                position: 'absolute',
                width: r(frame.avatar),
                height: r(frame.avatar),
                borderRadius: '50%',
                objectFit: 'cover',
              }}
            />
          </div>
          <div
            style={{
              textAlign: 'center',
              fontSize: r(26),
              color: '#000',
              maxWidth: r(160),
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {item.nickname}
          </div>
          <div
            style={{
              position: 'absolute',
              left: '50%',
              bottom: r(-140),
              transform: 'translateX(-50%)',
              display: 'flex',
              alignItems: 'flex-end',
              gap: r(4),
              borderRadius: 999,
              background: 'rgba(255,255,255,0.5)',
              padding: `${r(6)} ${r(10)} ${r(6)} ${r(16)}`,
              fontSize: r(22),
              color: '#000',
              fontWeight: 600,
            }}
          >
            <span style={fontOutfit}>{item.consumption}</span>
            <img src="/static/images/custom-gold-icon.png" alt="" style={{ width: r(28), height: r(28) }} />
          </div>
        </div>
      ) : null}
      <img
        src={frame.zu}
        alt=""
        style={{
          position: 'relative',
          left: place === 2 ? r(26) : r(20),
          width: r(frame.zuW),
          height: 'auto',
        }}
      />
      {item ? (
        <div style={{ marginTop: r(-20) }}>
          <RankReward reward={asReward(item.reward_list)} onClick={() => onOpenReward(asReward(item.reward_list))} />
        </div>
      ) : null}
    </div>
  )
}

export function RankPage() {
  const router = useRouter()
  const [loginOpen, setLoginOpen] = useState(false)
  const [endTime, setEndTime] = useState('')
  const [selfRank, setSelfRank] = useState<RankItem>({
    rank: 0,
    code: '',
    nickname: '',
    avatar: '',
    consumption: 0,
  })
  const [topList, setTopList] = useState<RankItem[]>([])
  const [isEmpty, setIsEmpty] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [detailOpen, setDetailOpen] = useState(false)
  const [detailReward, setDetailReward] = useState<RewardItem>(emptyReward())

  const load = useCallback(async () => {
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    try {
      const res = await fetch('/api/client/user/dailyConsumptionRanking', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.status === 401) {
        setLoginOpen(true)
        return
      }
      const json = (await res.json()) as ApiResult<RankDetail>
      if (json.code !== 0 || !json.data) {
        setTopList([])
        setIsEmpty(true)
        return
      }
      setSelfRank(json.data.self_rank)
      setTopList(json.data.top_list ?? [])
      setEndTime(json.data.end_time || '')
      setIsEmpty((json.data.top_list ?? []).length === 0)
    }
    catch {
      setTopList([])
      setIsEmpty(true)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])

  const startDiff = useMemo(() => {
    if (!endTime) return 0
    const end = new Date(endTime.includes('T') ? endTime : endTime.replace(' ', 'T') + '+08:00').getTime()
    if (Number.isNaN(end) || end <= nowMs) return 0
    return end - nowMs
  }, [endTime, nowMs])

  const countdown = useMemo(() => {
    const total = Math.max(0, Math.floor(startDiff / 1000))
    const days = Math.floor(total / 86400)
    const hours = Math.floor((total % 86400) / 3600)
    const minutes = Math.floor((total % 3600) / 60)
    const seconds = total % 60
    return { days, hours, minutes, seconds }
  }, [startDiff])

  const topFirst = topList.find(item => item.rank === 1)
  const topSecond = topList.find(item => item.rank === 2)
  const topThird = topList.find(item => item.rank === 3)
  const otherRanking = topList.filter(item => item.rank > 3)

  const myReward = useMemo(() => {
    const found = topList.find(item => asReward(item.reward_list).ranking_num === selfRank.rank)
    return asReward(found?.reward_list)
  }, [topList, selfRank.rank])

  function openGoodsDetail(reward: RewardItem) {
    if (!reward.ranking_num) return
    setDetailReward(reward)
    setDetailOpen(true)
  }

  return (
    <div
      className="hx-shell"
      style={{
        backgroundColor: 'transparent',
        backgroundImage: 'url(/static/images/rank-bg.png)',
        backgroundSize: '100% 100%',
        backgroundRepeat: 'no-repeat',
      }}
    >
      <header
        className="relative shrink-0"
        style={{
          boxSizing: 'content-box',
          height: NAV_HEIGHT,
          paddingTop: 'env(safe-area-inset-top)',
        }}
      >
        <div className="relative flex h-full items-center justify-center" style={{ paddingLeft: 15, paddingRight: 15 }}>
          <button
            type="button"
            onClick={() => router.back()}
            style={{
              position: 'absolute',
              left: 15,
              appearance: 'none',
              border: 'none',
              background: 'transparent',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: r(4),
              cursor: 'pointer',
              padding: 0,
            }}
          >
            <img src="/static/images/roll-back.png" alt="" style={{ width: 30, height: 30 }} />
            <span style={{ fontSize: 12, fontWeight: 600, lineHeight: 1 }}>返回</span>
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto" style={{ paddingBottom: r(160) }}>
        {topList.length > 0 ? (
          <>
            <img
              src="/static/images/rank-header.png"
              alt=""
              style={{
                display: 'block',
                margin: `${r(100)} auto ${r(36)}`,
                width: r(420),
                height: r(84),
              }}
            />
            {startDiff > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', fontSize: r(20) }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: r(4) }}>
                  <StrokeText text="排行榜倒計時：" color="#fff" strokeColor="#000" fontSize={r(20)} />
                  {countdown.days > 0 ? (
                    <StrokeText text={`${subNum(countdown.days)}天`} color="#fff" strokeColor="#000" fontSize={r(20)} />
                  ) : null}
                  <StrokeText
                    text={`${subNum(countdown.hours)}時${subNum(countdown.minutes)}分${subNum(countdown.seconds)}秒`}
                    color="#fff"
                    strokeColor="#000"
                    fontSize={r(20)}
                  />
                </div>
                <img src="/static/images/rank-hheader.png" alt="" style={{ width: r(293), height: r(32), marginTop: r(8) }} />
              </div>
            ) : null}

            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: r(20), marginTop: r(20) }}>
              <PodiumSlot item={topSecond} place={2} onOpenReward={openGoodsDetail} />
              <PodiumSlot item={topFirst} place={1} onOpenReward={openGoodsDetail} />
              <PodiumSlot item={topThird} place={3} onOpenReward={openGoodsDetail} />
            </div>

            {otherRanking.length > 0 ? (
              <div style={{ marginTop: r(10) }}>
                <div style={{ position: 'relative', height: r(50), width: '100%' }}>
                  <img
                    src="/static/images/rank-list-header.png"
                    alt=""
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
                  />
                  <div
                    style={{
                      position: 'relative',
                      display: 'grid',
                      gridTemplateColumns: '1fr 2fr 1fr 1fr',
                      height: '100%',
                      alignItems: 'center',
                      paddingRight: r(24),
                      fontSize: r(20),
                      color: '#FFF0D7',
                      textAlign: 'center',
                      boxSizing: 'border-box',
                    }}
                  >
                    <div>排名</div>
                    <div>名稱</div>
                    <div>
                      流水榜（
                      {COIN_UNIT}
                      ）
                    </div>
                    <div>流水獎勵</div>
                  </div>
                </div>
                <div style={{ position: 'relative', minHeight: r(340), background: '#DEC585', padding: `${r(24)} ${r(24)} ${r(140)}` }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: r(16) }}>
                    {otherRanking.map(item => (
                      <div
                        key={item.code}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '1fr 2fr 1fr 1fr',
                          alignItems: 'center',
                          padding: `${r(16)} ${r(30)}`,
                          backgroundImage: 'url(/static/images/rank-item-bg.png)',
                          backgroundSize: '100% 100%',
                        }}
                      >
                        <div
                          style={{
                            width: r(50),
                            height: r(50),
                            borderRadius: '50%',
                            border: '1px solid #CEC7BD',
                            padding: 2,
                            boxSizing: 'border-box',
                          }}
                        >
                          <div
                            style={{
                              width: '100%',
                              height: '100%',
                              borderRadius: '50%',
                              background: '#CEC7BD',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <StrokeText text={item.rank} color="#fff" strokeColor="#BCAD99" fontSize={r(24)} />
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: r(10), minWidth: 0 }}>
                          <img
                            src={item.avatar || '/static/images/user-default-avatar.png'}
                            alt=""
                            style={{
                              width: r(68),
                              height: r(68),
                              borderRadius: '50%',
                              border: '1px solid #4A6884',
                              objectFit: 'cover',
                              flexShrink: 0,
                            }}
                          />
                          <span
                            style={{
                              flex: 1,
                              fontSize: r(26),
                              color: '#4A6884',
                              fontWeight: 600,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {item.code === selfRank.code ? `${item.nickname} (我)` : item.nickname}
                          </span>
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: r(4),
                            borderRadius: 999,
                            background: '#CEC7BD',
                            padding: `2px ${r(6)}`,
                            fontSize: r(22),
                            fontWeight: 600,
                          }}
                        >
                          <img src="/static/images/custom-gold-icon.png" alt="" style={{ width: r(28), height: r(28) }} />
                          <span style={{ ...fontOutfit, color: '#4A6884' }}>{item.consumption}</span>
                        </div>
                        <div style={{ marginLeft: 'auto' }}>
                          <RankReward
                            reward={asReward(item.reward_list)}
                            onClick={() => openGoodsDetail(asReward(item.reward_list))}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </>
        ) : null}

        {isEmpty ? (
          <div style={{ paddingTop: r(300), textAlign: 'center', color: '#666', fontSize: r(28) }}>暫無排行</div>
        ) : null}
      </div>

      <div
        style={{
          position: 'fixed',
          left: r(24),
          right: r(24),
          bottom: r(6),
          zIndex: 1,
          overflow: 'hidden',
          borderTopLeftRadius: r(40),
          borderTopRightRadius: r(40),
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 2fr 1fr 1fr',
            alignItems: 'center',
            padding: `${r(16)} ${r(30)}`,
            backgroundImage: 'url(/static/images/rank-item-bg-my.png)',
            backgroundSize: '100% 100%',
          }}
        >
          <div
            style={{
              width: r(50),
              height: r(50),
              borderRadius: '50%',
              border: '1px solid #D59943',
              padding: 2,
              boxSizing: 'border-box',
            }}
          >
            <div
              style={{
                width: '100%',
                height: '100%',
                borderRadius: '50%',
                background: '#D59943',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <StrokeText
                text={selfRank.rank || '-'}
                color="#fff"
                strokeColor="#A96E1B"
                fontSize={r(24)}
              />
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: r(10), minWidth: 0 }}>
            <img
              src={selfRank.avatar || '/static/images/user-default-avatar.png'}
              alt=""
              style={{
                width: r(68),
                height: r(68),
                borderRadius: '50%',
                border: '1px solid #4A6884',
                objectFit: 'cover',
                flexShrink: 0,
              }}
            />
            <span
              style={{
                flex: 1,
                paddingLeft: r(16),
                fontSize: r(26),
                color: '#4A6884',
                fontWeight: 600,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {selfRank.nickname}
            </span>
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: r(4),
              borderRadius: 999,
              background: '#D59943',
              padding: `2px ${r(6)}`,
              fontSize: r(22),
              fontWeight: 600,
            }}
          >
            <img src="/static/images/custom-gold-icon.png" alt="" style={{ width: r(28), height: r(28) }} />
            <span style={{ ...fontOutfit, color: '#4A6884' }}>{selfRank.consumption}</span>
          </div>
          <div style={{ marginLeft: 'auto' }}>
            <RankReward
              reward={myReward}
              bg="#D59943"
              onClick={() => openGoodsDetail(myReward)}
            />
          </div>
        </div>
      </div>

      {detailOpen ? (
        <div
          role="presentation"
          onClick={() => setDetailOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            background: 'rgba(0,0,0,0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: r(40),
          }}
        >
          <div
            role="dialog"
            onClick={e => e.stopPropagation()}
            style={{
              background: '#fff',
              borderRadius: 12,
              padding: r(32),
              maxWidth: r(560),
              width: '100%',
              textAlign: 'center',
            }}
          >
            {detailReward.reward_type === 3 ? (
              <>
                <img
                  src={detailReward.cover_pic || '/static/images/rank-wh.png'}
                  alt=""
                  style={{ width: r(200), height: r(200), objectFit: 'contain', margin: '0 auto' }}
                />
                <div style={{ marginTop: r(16), fontSize: r(28), fontWeight: 600 }}>{detailReward.name}</div>
              </>
            ) : detailReward.reward_type === 2 ? (
              <>
                <img
                  src={coinIcon(detailReward.reward_coin_type)}
                  alt=""
                  style={{ width: r(120), height: r(120), objectFit: 'contain', margin: '0 auto' }}
                />
                <div style={{ marginTop: r(16), fontSize: r(28), fontWeight: 600 }}>
                  {detailReward.reward_value}
                  {' '}
                  {COIN_UNIT}
                </div>
              </>
            ) : (
              <>
                <img
                  src="/static/images/monopoly-jl-6.png"
                  alt=""
                  style={{ width: r(120), height: r(120), objectFit: 'contain', margin: '0 auto' }}
                />
                <div style={{ marginTop: r(16), fontSize: r(28), fontWeight: 600 }}>{detailReward.name || '優惠券'}</div>
              </>
            )}
            <button
              type="button"
              onClick={() => setDetailOpen(false)}
              style={{
                marginTop: r(28),
                appearance: 'none',
                border: 'none',
                background: '#FFCB10',
                borderRadius: 999,
                padding: `${r(16)} ${r(48)}`,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              關閉
            </button>
          </div>
        </div>
      ) : null}

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => {
          setLoginOpen(false)
          void load()
        }}
      />
    </div>
  )
}

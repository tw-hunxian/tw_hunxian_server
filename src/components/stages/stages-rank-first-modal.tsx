'use client'

import { useEffect, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`

const REWARD_TYPE = { COIN: 2, PRIZE: 3, COUPON: 4 } as const
const REWARD_COIN_TYPE = { PLATFORM: 1, BOX: 3 } as const
const PLATFORM_COIN = '水晶' // 对齐 bag-card；配置接口接入后再替换
const BOX_COIN = '盲盒幣'

type RankingListRes = {
  reward_type?: number
  reward_coin_type?: number
  reward_value?: string | number
  num?: number
  reward_data?: {
    name?: string
    cover_pic?: string
    recovery_price?: number
  }
}

type FirstReward = {
  cover_pic: string
  name: string
  num: number
  price: number
  isCoin: boolean
  coinLabel: string
}

async function fetchFirst(stagesId: number): Promise<FirstReward | null> {
  const headers: HeadersInit = {}
  const token = getStoredToken()
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(
    `/api/client/ranking/lists?master_id=${stagesId}&page_size=1&is_prev=0`,
    { headers, cache: 'no-store' },
  )
  const json = (await res.json()) as ApiResult<RankingListRes>
  if (json.code !== 0 || !json.data?.reward_data) return null

  const result = json.data
  const rewardData = result.reward_data ?? {}
  const out: FirstReward = {
    cover_pic: '',
    name: '',
    num: 0,
    price: 0,
    isCoin: false,
    coinLabel: '',
  }

  switch (result.reward_type) {
    case REWARD_TYPE.COIN:
      out.price = Number(result.reward_value)
      if (result.reward_coin_type === REWARD_COIN_TYPE.PLATFORM) {
        out.isCoin = true
        out.cover_pic = '/static/images/custom-biggold-icon.png'
        out.coinLabel = PLATFORM_COIN
      }
      else if (result.reward_coin_type === REWARD_COIN_TYPE.BOX) {
        out.isCoin = true
        out.cover_pic = '/static/images/monopoly-jl-4.png'
        out.coinLabel = BOX_COIN
      }
      break
    case REWARD_TYPE.PRIZE:
      out.cover_pic = rewardData.cover_pic || ''
      out.name = rewardData.name || ''
      out.num = Number(result.num ?? 0)
      out.price = Number(rewardData.recovery_price ?? 0)
      break
    case REWARD_TYPE.COUPON:
      out.cover_pic = '/static/images/monopoly-jl-6.png'
      out.name = rewardData.name || ''
      out.num = Number(result.num ?? 0)
      break
    default:
      return null
  }
  return out
}

// 对齐 stages/components/first.vue
export function StagesRankFirstModal({
  open,
  stagesId,
  onClose,
}: {
  open: boolean
  stagesId: number
  onClose: () => void
}) {
  const [reward, setReward] = useState<FirstReward | null>(null)
  const [empty, setEmpty] = useState(false)

  useEffect(() => {
    if (!open || stagesId < 1) return
    setEmpty(false)
    setReward(null)
    void fetchFirst(stagesId).then((item) => {
      if (item) setReward(item)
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
          width: r(652),
          height: r(836),
          paddingTop: r(172),
          backgroundImage: 'url(/static/images/stages-rank-first-bg.png)',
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
        {!empty && reward && (
          <>
            <div
              style={{
                marginLeft: r(109),
                boxSizing: 'border-box',
                width: r(400),
                borderRadius: r(20),
                background: '#fff',
                padding: r(14),
                border: '1px solid #000',
              }}
            >
              <div style={{ position: 'relative', paddingBottom: '100%' }}>
                <img
                  src={reward.cover_pic}
                  alt=""
                  style={{
                    position: 'absolute',
                    inset: 0,
                    boxSizing: 'border-box',
                    width: '100%',
                    height: '100%',
                    objectFit: 'contain',
                    borderRadius: r(16),
                    background: '#F2F2F2',
                    padding: r(10),
                  }}
                />
                {reward.num > 0 && (
                  <div
                    style={{
                      position: 'absolute',
                      bottom: r(10),
                      right: r(10),
                      fontSize: r(60),
                      fontWeight: 700,
                      lineHeight: 1,
                    }}
                  >
                    {`x${reward.num}`}
                  </div>
                )}
              </div>
              {reward.name ? (
                <div
                  style={{
                    marginTop: r(20),
                    textAlign: 'center',
                    fontSize: r(28),
                    fontWeight: 600,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {reward.name}
                </div>
              ) : null}
              {reward.isCoin && reward.price > 0 ? (
                <div
                  style={{
                    marginTop: r(20),
                    textAlign: 'center',
                    fontSize: r(28),
                    fontWeight: 600,
                    lineHeight: 1,
                  }}
                >
                  {reward.price}
                  {' '}
                  <span style={{ fontSize: r(20), fontWeight: 600 }}>{reward.coinLabel}</span>
                </div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              style={{
                appearance: 'none',
                border: 'none',
                background: 'transparent',
                padding: 0,
                position: 'relative',
                marginLeft: r(142),
                marginTop: r(40),
                width: r(319),
                height: r(88),
                cursor: 'pointer',
              }}
            >
              <img
                src="/static/images/custom-open-btn-again-notext.png"
                alt=""
                style={{ width: '100%', height: '100%', display: 'block' }}
              />
              <span
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingBottom: 4,
                  fontSize: r(28),
                  fontWeight: 600,
                  color: '#000',
                }}
              >
                知道了
              </span>
            </button>
          </>
        )}
      </div>
    </div>
  )
}

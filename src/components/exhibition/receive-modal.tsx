'use client'

import { useEffect, useRef, useState } from 'react'

export type ExhibitionRewardItem = {
  cost_price?: string | number
  cover_pic: string
  goods_type?: number
  name: string
  num: number
  price?: string | number
  recovery_price?: string | number
  reward_type: number // 1商品 2优惠券 3平台币 4积分 5盲盒币
  reward_value: number
}

const REWARD_FALLBACK: Record<number, string> = {
  2: '/static/images/monopoly-jl-6.png',
  3: '/static/images/custom-biggold-icon.png',
  4: '/static/images/monopoly-jl-3.png',
  5: '/static/images/monopoly-jl-4.png',
}

const r = (value: number) => `calc(${value} * var(--rpx))`

export function ExhibitionReceiveModal({
  open,
  receive,
  list,
  coinNames,
  onClose,
  onReceive,
}: {
  open: boolean
  receive: boolean // is_receive === 1 可领取
  list: ExhibitionRewardItem[]
  coinNames: { integral: string, points: string, boxCoin: string }
  onClose: () => void
  onReceive: () => void
}) {
  const [current, setCurrent] = useState(0)
  const touchStartX = useRef<number | null>(null)

  useEffect(() => {
    if (open) setCurrent(0)
  }, [open])

  if (!open) return null

  const slides = list.map(item => ({
    ...item,
    cover_pic: REWARD_FALLBACK[item.reward_type] || item.cover_pic,
  }))
  const item = slides[current]

  function coinLabel(rewardType: number, rewardValue: number) {
    if (rewardType === 3) return `${rewardValue}${coinNames.integral}`
    if (rewardType === 4) return `${rewardValue}${coinNames.points}`
    if (rewardType === 5) return `${rewardValue}${coinNames.boxCoin}`
    return ''
  }

  function go(delta: number) {
    if (slides.length <= 1) return
    setCurrent(prev => {
      const next = prev + delta
      if (next < 0) return slides.length - 1
      if (next >= slides.length) return 0
      return next
    })
  }

  return (
    // 对齐旧版 wd-overlay：点遮罩不关闭，仅「關閉」按钮关闭
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99,
        background: 'rgba(0,0,0,0.55)',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
      }}
    >
      <style>{`
        @keyframes hx-exhibition-light-show {
          0% { opacity: 0; }
          100% { opacity: 1; }
        }
        .hx-exhibition-light {
          opacity: 0;
          animation: hx-exhibition-light-show 1.4s ease-in-out both;
        }
        .hx-exhibition-numtext {
          color: transparent;
          white-space: nowrap;
          -webkit-background-clip: text;
          background-clip: text;
          background-image: linear-gradient(180deg, #ff0f49 0%, #ff0f49 40%, #fff 60%, #fe8443 100%);
          -webkit-text-stroke: 1px #000;
        }
      `}</style>
      <div style={{ position: 'relative', width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <img
          className="hx-exhibition-light"
          src="/static/images/custom-open-light-bg.png"
          alt=""
          style={{
            position: 'absolute',
            left: 0,
            top: '50%',
            width: '100vw',
            height: '100vw',
            transform: 'translateY(-50%)',
            objectFit: 'cover',
            pointerEvents: 'none',
          }}
        />
        <div style={{ position: 'absolute', left: '50%', top: r(60), transform: 'translateX(-50%)' }}>
          <img src="/static/images/exhibition-prize-title.png" alt="" style={{ display: 'block', margin: '0 auto', width: r(300) }} />
        </div>

        {/* 对齐旧版 wd-swiper：左右滑动切换 */}
        <div
          style={{
            position: 'relative',
            flex: 1,
            width: '100%',
            height: '100vw',
            maxHeight: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: r(20),
            overflow: 'hidden',
            touchAction: 'pan-y',
          }}
          onTouchStart={(e) => {
            touchStartX.current = e.changedTouches[0]?.clientX ?? null
          }}
          onTouchEnd={(e) => {
            const start = touchStartX.current
            touchStartX.current = null
            if (start == null) return
            const end = e.changedTouches[0]?.clientX ?? start
            const dx = end - start
            if (Math.abs(dx) < 40) return
            go(dx < 0 ? 1 : -1)
          }}
        >
          {item && (
            <>
              <img src={item.cover_pic} alt="" style={{ width: '50vw', height: '50vw', objectFit: 'contain', pointerEvents: 'none' }} />
              <div
                style={{
                  padding: `0 ${r(60)}`,
                  fontSize: r(32),
                  fontWeight: 600,
                  color: '#000',
                  textAlign: 'center',
                  textShadow: '0 0 4px #fff',
                  maxWidth: '100%',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  wordBreak: 'break-all',
                }}
              >
                {item.reward_type === 1 || item.reward_type === 2
                  ? item.name
                  : coinLabel(item.reward_type, item.reward_value)}
              </div>
              {item.num > 0 && item.reward_type < 3 && (
                <div
                  className="hx-exhibition-numtext"
                  style={{
                    position: 'absolute',
                    right: '10%',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    fontSize: r(80),
                    fontWeight: 900,
                  }}
                >
                  {`x${item.num}`}
                </div>
              )}
            </>
          )}
          {slides.length > 1 && (
            <div
              style={{
                display: 'flex',
                gap: 4,
                marginTop: r(20),
                padding: 4,
                borderRadius: 50,
                background: 'rgba(255,255,255,0.2)',
              }}
            >
              {slides.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setCurrent(i)}
                  style={{
                    width: i === current ? 14 : 8,
                    height: 8,
                    border: 'none',
                    borderRadius: i === current ? 10 : '50%',
                    background: i === current ? '#201e19' : 'rgba(255,255,255,0.2)',
                    padding: 0,
                    cursor: 'pointer',
                  }}
                />
              ))}
            </div>
          )}
        </div>

        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, display: 'flex', justifyContent: 'space-evenly', paddingBottom: r(60) }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              position: 'relative',
              width: r(334),
              height: r(92),
              border: 'none',
              background: 'transparent',
              padding: 0,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <img src="/static/images/custom-open-btn-over-notext.png" alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
            <span style={{ position: 'relative', fontSize: r(28), fontWeight: 900, color: '#000' }}>關閉</span>
          </button>
          {receive && (
            <button
              type="button"
              onClick={onReceive}
              style={{
                position: 'relative',
                width: r(334),
                height: r(92),
                border: 'none',
                background: 'transparent',
                padding: 0,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <img src="/static/images/custom-open-btn-again-notext.png" alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
              <span style={{ position: 'relative', fontSize: r(28), fontWeight: 900, color: '#000' }}>領取</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

'use client'

import type { CSSProperties } from 'react'
import { useEffect, useMemo, useState } from 'react'
import { CustomLevel } from '@/components/level/custom-level'
import type { PayOrderDetail } from '@/components/pay/preview-modal'
import { WelfareTask } from '@/components/welfare/welfare-task'
import { getLevelConfig } from '@/config/level'

const r = (value: number) => `calc(${value} * var(--rpx))`

// 旧 prize-count(1)=348rpx；375 屏上约 174px。卡与按钮必须同用 rpx，避免固定 px 导致间距比例跑偏
const CARD_W_RPX = 348
const CARD_H_RPX = 445 // 174:222.5 ≈ 348:445

// 对齐旧 child-prize-default 扇出（width/scale/translate 均为设计稿）
const PRIZE_LAYOUT: Record<number, { scale: number, width: number, positions: Array<[string, string]> }> = {
  1: { scale: 1, width: 348, positions: [['0', '20%']] },
  2: { scale: 0.9, width: 270, positions: [['-80%', '0'], ['80%', '0']] },
  3: { scale: 0.9, width: 270, positions: [['-70%', '60%'], ['0', '-50%'], ['70%', '60%']] },
  4: {
    scale: 0.9,
    width: 270,
    positions: [['-80%', '-60%'], ['80%', '-60%'], ['-80%', '60%'], ['80%', '60%']],
  },
  5: {
    scale: 0.8,
    width: 240,
    positions: [['-110%', '-110%'], ['110%', '-110%'], ['-110%', '110%'], ['110%', '110%'], ['0', '0']],
  },
  6: {
    scale: 0.8,
    width: 220,
    positions: [['-120%', '-60%'], ['0', '-60%'], ['120%', '-60%'], ['-120%', '60%'], ['0', '60%'], ['120%', '60%']],
  },
  7: {
    scale: 0.7,
    width: 250,
    positions: [
      ['-115%', '-110%'], ['-115%', '0'], ['0', '-165%'], ['0', '-55%'], ['0', '55%'], ['115%', '-110%'], ['115%', '0'],
    ],
  },
  8: {
    scale: 0.7,
    width: 250,
    positions: [
      ['-115%', '-110%'], ['0', '-110%'], ['115%', '-110%'], ['-60%', '0'], ['60%', '0'],
      ['-115%', '110%'], ['0', '110%'], ['115%', '110%'],
    ],
  },
  9: {
    scale: 0.7,
    width: 250,
    positions: [
      ['-115%', '-110%'], ['0', '-110%'], ['115%', '-110%'], ['-115%', '0'], ['0', '0'], ['115%', '0'],
      ['-115%', '110%'], ['0', '110%'], ['115%', '110%'],
    ],
  },
  10: {
    scale: 0.7,
    width: 252,
    positions: [
      ['-118%', '-110%'], ['-118%', '0'], ['-118%', '110%'], ['0', '-165%'], ['0', '-55%'], ['0', '55%'], ['0', '165%'],
      ['118%', '-110%'], ['118%', '0'], ['118%', '110%'],
    ],
  },
}

// 对齐旧 SCSS：$card-height = $width * 1.55；$layout-span = $scale * $card-height * ($max-y + 0.5) * 2
function layoutMinHeightRpx(count: number): number {
  const layout = PRIZE_LAYOUT[Math.min(count, 10)]
  if (!layout || count > 10) return CARD_H_RPX * 2
  const maxY = Math.max(...layout.positions.map(([, y]) => Math.abs(Number.parseFloat(y)) / 100))
  const cardH = layout.width * 1.55
  return layout.scale * cardH * (maxY + 0.5) * 2
}

// LIMITED 旧轨：开箱卡 →（可选）大奖视频 → 翻牌结果（对齐 custom-animation）
export function OpenAnimation({
  open,
  prize,
  skipAnimation = false,
  onClose,
  onAgain,
  onToast,
}: {
  open: boolean
  prize: PayOrderDetail | null
  skipAnimation?: boolean
  onClose: () => void
  onAgain?: () => void
  onToast?: (msg: string) => void
}) {
  const [phase, setPhase] = useState<'open' | 'video' | 'result'>('open')
  const [canClick, setCanClick] = useState(false)
  const [flipped, setFlipped] = useState<Record<number, boolean>>({})

  const list = prize?.list ?? []
  const first = prize?.first
  const hasBigPrize = useMemo(() => {
    if (!first || !('animation_url' in first) || !first.animation_url) return false
    return list.some(item => item.level >= Number(first.level || 0))
  }, [first, list])

  useEffect(() => {
    if (!open || list.length === 0) {
      setPhase('open')
      setCanClick(false)
      setFlipped({})
      return
    }
    setFlipped({})
    setCanClick(false)
    // 对齐旧 custom-animation：跳过开箱，仍可播大奖视频
    if (skipAnimation) {
      setPhase(hasBigPrize ? 'video' : 'result')
      return
    }
    setPhase('open')
    const t = window.setTimeout(() => {
      if (hasBigPrize) setPhase('video')
      else setPhase('result')
    }, 1800)
    return () => window.clearTimeout(t)
  }, [open, list.length, hasBigPrize, skipAnimation])

  useEffect(() => {
    if (phase !== 'result') return
    setCanClick(false)
    if (skipAnimation) {
      const all: Record<number, boolean> = {}
      list.forEach((_, i) => { all[i] = true })
      setFlipped(all)
      setCanClick(true)
      return
    }
    const timers: number[] = []
    list.forEach((_, index) => {
      const slot = index % 15
      const delay = slot * 0.1
      const duration = 0.8
      timers.push(window.setTimeout(() => {
        setFlipped(prev => ({ ...prev, [index]: true }))
      }, (delay + duration) * 1000 + 80))
    })
    // 对齐 usePrizeAnimationLimit：全部翻完才可点按钮
    const lastSlot = Math.min(Math.max(list.length - 1, 0), 14)
    const unlockAt = (lastSlot * 0.1 + 0.8) * 1000 + 120
    timers.push(window.setTimeout(() => setCanClick(true), unlockAt))
    return () => timers.forEach(id => window.clearTimeout(id))
  }, [phase, list, skipAnimation])

  if (!open || list.length === 0) return null

  const useFan = list.length <= 10
  const layout = PRIZE_LAYOUT[list.length] ?? PRIZE_LAYOUT[10]!

  const overlay: CSSProperties = {
    position: 'fixed',
    inset: 0,
    zIndex: 980,
    background: 'rgba(0,0,0,0.9)',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    // 弹层铺满视口，本地定 rpx，避免脱离 .hx-shell 时卡宽算错
    ['--rpx' as string]: 'calc(100vw / 750)',
  }

  return (
    <div style={overlay}>
      {phase === 'open' && (
        // 对齐旧 child-open-boundless：光效淡入 + 金边票券 bounce 掉落
        <div style={{ position: 'relative', width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <img
            src="/static/images/custom-open-light-bg-new.png"
            alt=""
            style={{
              position: 'absolute',
              left: 0,
              top: '50%',
              width: '100%',
              height: 'auto',
              transform: 'translateY(-50%)',
              animation: 'hx-open-fade 1.4s ease-in-out both',
              pointerEvents: 'none',
            }}
          />
          <div style={{ position: 'relative', zIndex: 1, animation: 'hx-open-bounce 0.8s 1s both' }}>
            <OpenBoundlessTicket />
          </div>
        </div>
      )}

      {phase === 'video' && first && 'animation_url' in first && (
        <div style={{ position: 'relative', width: '100%', height: '100%', background: '#000' }}>
          <video
            src={first.animation_url}
            autoPlay
            playsInline
            onEnded={() => setPhase('result')}
            onError={() => setPhase('result')}
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
          />
          <button
            type="button"
            onClick={() => setPhase('result')}
            style={{
              position: 'absolute',
              right: r(24),
              bottom: `calc(${r(40)} + env(safe-area-inset-bottom))`,
              border: '1px solid rgba(255,255,255,0.7)',
              borderRadius: 999,
              background: 'rgba(0,0,0,0.45)',
              color: '#fff',
              fontSize: r(24),
              padding: `${r(10)} ${r(28)}`,
              cursor: 'pointer',
            }}
          >
            跳過
          </button>
        </div>
      )}

      {phase === 'result' && (
        // 对齐旧：h-full → flex-1 列 justify-center（status + title + prize + buttons 整块居中）
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            paddingTop: 'env(safe-area-inset-top)',
            boxSizing: 'border-box',
          }}
        >
          <img
            src="/static/images/custom-open-light-bg-new.png"
            alt=""
            style={{
              position: 'absolute',
              left: 0,
              top: '50%',
              width: '100%',
              transform: 'translateY(-50%)',
              animation: 'hx-open-fade 1.4s ease both',
              pointerEvents: 'none',
            }}
          />

          <div
            style={{
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: useFan ? 'center' : 'flex-start',
              flex: 1,
              minHeight: 0,
              width: '100%',
            }}
          >
            {/* 旧版 title：h-88rpx + w-750rpx（不设 maxWidth，与旧一致可溢出） */}
            <div style={{ position: 'relative', flexShrink: 0, height: r(88), width: '100%', zIndex: 2 }}>
              <img
                src="/static/images/custom-open-title-en.png"
                alt=""
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  width: r(750),
                  height: 'auto',
                  transform: 'translate(-50%, -50%)',
                  animation: 'hx-title-in 0.6s cubic-bezier(0.23, 1, 0.32, 1) both',
                }}
              />
            </div>

            {/* 旧 ≤10：center + prize-count min-height，不 flex-1；卡在区内居中后再 scale/translate */}
            <div
              style={{
                position: 'relative',
                width: '100%',
                ...(useFan
                  ? {
                      flexShrink: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: r(layoutMinHeightRpx(list.length)),
                      overflow: list.length >= 10 ? 'hidden' : undefined,
                    }
                  : {
                      flex: 1,
                      minHeight: 0,
                      overflowY: 'auto',
                    }),
              }}
            >
              {useFan
                ? (
                    <div
                      style={{
                        position: 'relative',
                        width: '100%',
                        minHeight: r(layoutMinHeightRpx(list.length)),
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {list.map((item, index) => {
                        const pos = layout.positions[index] ?? ['0', '0']
                        const isDone = !!flipped[index]
                        return (
                          <div
                            key={`${item.name}-${index}`}
                            style={{
                              position: 'absolute',
                              left: '50%',
                              top: '50%',
                              width: r(layout.width),
                              // 外层只锚中心；内层对齐旧 scale() translate()
                              transform: 'translate(-50%, -50%)',
                            }}
                          >
                            <div
                              style={{
                                width: '100%',
                                transform: `scale(${layout.scale}) translate(${pos[0]}, ${pos[1]})`,
                                transformOrigin: 'center center',
                              }}
                            >
                              <PrizeFlipFace
                                item={item}
                                index={index}
                                skipAnimation={skipAnimation}
                                flipped={isDone}
                              />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )
                : (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, 1fr)',
                        gap: r(30),
                        width: '100%',
                        padding: r(30),
                        boxSizing: 'border-box',
                      }}
                    >
                      {list.map((item, index) => (
                        <PrizeFlipFace
                          key={`${item.name}-${index}`}
                          item={item}
                          index={index}
                          skipAnimation={skipAnimation}
                          flipped={!!flipped[index]}
                        />
                      ))}
                    </div>
                  )}
            </div>

            {/* 旧 button-container：pt-20rpx；有福利条时 pb-20rpx */}
            <div
              style={{
                position: 'relative',
                zIndex: 8,
                flexShrink: 0,
                paddingTop: r(20),
                paddingBottom: `calc(${r(20)} + env(safe-area-inset-bottom))`,
                opacity: canClick ? 1 : 0,
                pointerEvents: canClick ? 'auto' : 'none',
                transition: 'opacity 0.3s ease-in-out',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-evenly', alignItems: 'center' }}>
                <button type="button" onClick={onClose} style={btnStyle} aria-label="結束挑戰">
                  <img src="/static/images/custom-open-btn-over.png" alt="結束挑戰" style={btnImg} />
                </button>
                {onAgain && (
                  <button type="button" onClick={onAgain} style={btnStyle} aria-label="再衝一次">
                    <img src="/static/images/custom-open-btn-again.png" alt="再衝一次" style={btnImg} />
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', paddingTop: r(10) }}>
                <WelfareTask mode="LIMITED" onToast={onToast} />
              </div>
            </div>
          </div>
        </div>
      )}

      <style>
        {`
          @keyframes hx-open-fade {
            from { opacity: 0; }
            to { opacity: 1; }
          }
          @keyframes hx-open-bounce {
            0% { opacity: 0; transform: translateY(-500px); animation-timing-function: ease-in; }
            38% { opacity: 1; transform: translateY(0); animation-timing-function: ease-out; }
            55% { transform: translateY(-65px); animation-timing-function: ease-in; }
            72% { transform: translateY(0); animation-timing-function: ease-out; }
            81% { transform: translateY(-28px); animation-timing-function: ease-in; }
            90% { transform: translateY(0); animation-timing-function: ease-out; }
            95% { transform: translateY(-8px); animation-timing-function: ease-in; }
            100% { transform: translateY(0); animation-timing-function: ease-out; }
          }
          @keyframes hx-title-in {
            0% { filter: blur(20px); opacity: 0; transform: translate(-50%, -50%) translateY(-80px) scaleY(1.4) scaleX(0.4); }
            100% { filter: blur(0); opacity: 1; transform: translate(-50%, -50%) scale(1); }
          }
          @keyframes hx-rotate-vert-center {
            0% { transform: perspective(2000px) rotateY(-180deg) scale(0); }
            30% { transform: perspective(2000px) rotateY(-180deg) scale(1); }
            60% { transform: perspective(2000px) rotateY(-180deg) scale(1); }
            100% { transform: perspective(2000px) rotateY(0deg) scale(1); }
          }
          @keyframes hx-highlight-rotate {
            100% { transform: rotate(1turn); }
          }
          .hx-prize-flip {
            transform-origin: center;
            transform-style: preserve-3d;
            animation: hx-rotate-vert-center 0.8s cubic-bezier(0.455, 0.03, 0.515, 0.955) both;
            animation-delay: var(--reveal-delay, 0s);
          }
          /* 高光必须在卡面下方，只露出一圈描边；z-index 盖在卡上会整卡染红 */
          .hx-prize-highlight {
            position: absolute;
            inset: calc(-10 * var(--rpx));
            overflow: hidden;
            border-radius: calc(24 * var(--rpx));
            pointer-events: none;
            z-index: 0;
            transform: translateZ(0);
          }
          .hx-prize-highlight::before {
            position: absolute;
            top: -50%;
            left: -50%;
            z-index: 0;
            width: 200%;
            height: 200%;
            content: '';
            animation: hx-highlight-rotate 1s linear infinite;
          }
          .hx-prize-highlight::after {
            position: absolute;
            z-index: 1;
            width: 200%;
            height: 200%;
            content: '';
            background: linear-gradient(
              115deg,
              transparent 42%,
              rgba(255, 255, 255, 1) 47%,
              rgba(255, 255, 255, 1) 51%,
              transparent 52%
            );
            opacity: 0.05;
            animation: hx-highlight-trans 4s linear infinite;
          }
          .hx-prize-highlight-first::before {
            background-image: conic-gradient(transparent, #ff0000, transparent 80%);
          }
          .hx-prize-highlight-second::before {
            background-image: conic-gradient(transparent, #6d2998, transparent 80%);
            animation-delay: 0.3s;
          }
          @keyframes hx-highlight-trans {
            0% { transform: translate(-120%, -120%); }
            100% { transform: translate(120%, 0); }
          }
          .hx-prize-card-face {
            position: relative;
            z-index: 1;
          }
          .hx-boundless-info::before {
            position: absolute;
            top: 0;
            left: 0;
            z-index: -1;
            width: 100%;
            height: 100%;
            content: '';
            clip-path: polygon(74.67% 26.33%, 100% 35.67%, 100% 100%, 0% 100%, 0% 10%, 68.67% 0%);
            background-color: #fff;
          }
          .hx-boundless-info::after {
            position: absolute;
            top: 0;
            left: 0;
            z-index: -1;
            width: 100%;
            height: 100%;
            content: '';
            clip-path: polygon(73.33% 33.33%, 100% 35.67%, 100% 100%, 0% 100%, 0% 10%, 66.67% 9%);
            background-color: var(--theme-color, #b2b2b2);
          }
          .hx-boundless-arrow {
            width: 100%;
            height: 6px;
            background: linear-gradient(
              45deg,
              transparent 4%, rgba(255,255,255,0.5) 4%, rgba(255,255,255,0.5) 8%, transparent 8%,
              transparent 12%, rgba(255,255,255,0.5) 12%, rgba(255,255,255,0.5) 16%, transparent 16%,
              transparent 20%, rgba(255,255,255,0.5) 20%, rgba(255,255,255,0.5) 24%, transparent 24%,
              transparent 28%, rgba(255,255,255,0.5) 28%, rgba(255,255,255,0.5) 32%, transparent 32%,
              transparent 36%, rgba(255,255,255,0.5) 36%, rgba(255,255,255,0.5) 40%, transparent 40%,
              transparent 44%, rgba(255,255,255,0.5) 44%, rgba(255,255,255,0.5) 48%, transparent 48%,
              transparent 52%, rgba(255,255,255,0.5) 52%, rgba(255,255,255,0.5) 56%, transparent 56%,
              transparent 60%, rgba(255,255,255,0.5) 60%, rgba(255,255,255,0.5) 64%, transparent 64%
            );
            background-repeat: repeat-x;
            background-size: auto 10px;
          }
        `}
      </style>
    </div>
  )
}

// 对齐旧 child-open-boundless 票券卡（宽 50vw / 内容高 50vw）
function OpenBoundlessTicket() {
  const barcodeBg = [
    'linear-gradient(90deg,',
    '#3d3d3d 0%,#3d3d3d 8%,transparent 8%,transparent 10%,',
    '#3d3d3d 10%,#3d3d3d 17.5%,transparent 17.5%,transparent 22.5%,',
    '#3d3d3d 22.5%,#3d3d3d 27.5%,transparent 27.5%,transparent 35%,',
    '#3d3d3d 35%,#3d3d3d 42.5%,transparent 42.5%,transparent 50%,',
    '#3d3d3d 50%,#3d3d3d 60%,transparent 60%,transparent 67.5%,',
    '#3d3d3d 67.5%,#3d3d3d 75%,transparent 75%,transparent 82.5%,',
    '#3d3d3d 82.5%,#3d3d3d 90%,transparent 90%,transparent 95%,',
    '#3d3d3d 95%,#3d3d3d 100%)',
  ].join('')

  return (
    <div style={{ position: 'relative', width: '50vw' }}>
      <div style={{ position: 'relative', height: r(80), marginBottom: -1 }}>
        <div
          style={{
            boxSizing: 'border-box',
            height: '100%',
            padding: `${r(30)} 35%`,
            overflow: 'hidden',
            borderTop: '2px solid #fff',
            borderRadius: '12px 12px 0 0',
          }}
        >
          {/* outline 撑出顶栏金色底，中间挖孔 */}
          <div
            style={{
              position: 'relative',
              height: '100%',
              background: 'transparent',
              borderRadius: 10,
              outline: '9999px solid #ddd4a0',
            }}
          />
        </div>
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: r(20),
            width: r(60),
            height: r(20),
            marginTop: r(-10),
            background: barcodeBg,
          }}
        />
      </div>

      <div
        style={{
          boxSizing: 'border-box',
          height: '50vw',
          padding: '0 10px 8px',
          background: 'linear-gradient(180deg, #ddd4a0 0%, #fdc63e 100%)',
          borderRadius: '0 0 12px 12px',
        }}
      >
        <div
          style={{
            boxSizing: 'border-box',
            height: '100%',
            padding: '8px 8px 4px',
            margin: '0 auto',
            backgroundColor: 'rgba(255,255,255,0.2)',
            WebkitBackdropFilter: 'blur(5px)',
            backdropFilter: 'blur(5px)',
            border: '1px solid #fff',
            borderRadius: 12,
            boxShadow: '0 0 2px rgba(0,0,0,0.3)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: '100%',
              margin: '0 auto',
              fontSize: 140,
              fontWeight: 700,
              color: '#fff',
              textShadow: '0 0 10px rgba(0,0,0,0.5)',
              background: 'linear-gradient(180deg, #ecd975 0%, #fdc73e 100%)',
              border: '1px solid #fff',
              borderRadius: 12,
              boxShadow: '0 0 2px rgba(0,0,0,0.3)',
              transform: 'perspective(1000px) rotateX(10deg)',
            }}
          >
            ?
          </div>
        </div>
      </div>

      <div
        style={{
          position: 'absolute',
          inset: 0,
          overflow: 'hidden',
          backgroundColor: 'rgba(255,255,255,0.1)',
          borderRadius: 12,
          pointerEvents: 'none',
        }}
      />
    </div>
  )
}

function PrizeFlipFace({
  item,
  index,
  skipAnimation,
  flipped,
}: {
  item: PayOrderDetail['list'][number]
  index: number
  skipAnimation: boolean
  flipped: boolean
}) {
  const delay = skipAnimation ? '0s' : `${(index % 15) * 0.1}s`
  const showHighlight = flipped && (item.level === 12 || item.level >= 13)
  return (
    <div
      className={skipAnimation ? undefined : 'hx-prize-flip'}
      style={{ position: 'relative', width: '100%', ['--reveal-delay' as string]: delay }}
    >
      {showHighlight && (
        <div
          className={`hx-prize-highlight ${item.level === 12 ? 'hx-prize-highlight-first' : 'hx-prize-highlight-second'}`}
        />
      )}
      <div className="hx-prize-card-face" style={{ width: '100%' }}>
        <BoundlessResultCard item={item} />
      </div>
    </div>
  )
}

// 对齐 child-prize-boundless；宽随父级（父级 348rpx≈旧量测 174px）
function BoundlessResultCard({ item }: { item: PayOrderDetail['list'][number] }) {
  const theme = getLevelConfig('LIMITED', item.level)?.theme || '#000000'
  return (
    <div style={{ position: 'relative', zIndex: 0, width: '100%', boxSizing: 'border-box' }}>
      <div
        style={{
          width: '100%',
          borderRadius: r(12),
          background: '#000',
          overflow: 'hidden',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ padding: `${r(10)} ${r(10)} 0` }}>
          <CustomLevel mode="LIMITED" level={item.level} size={24} />
        </div>
        {/* 旧 child-prize-boundless：p-6px pt-2px（字面 px） */}
        <div style={{ position: 'relative', padding: '2px 6px 6px' }}>
          <div style={{ position: 'relative', zIndex: 0, width: '100%', paddingBottom: '100%' }}>
            <div
              style={{
                position: 'absolute',
                left: 0,
                top: r(6),
                width: '100%',
                height: '100%',
                borderRadius: r(12),
                opacity: 0.4,
                transform: 'skewY(-12deg)',
                transformOrigin: 'top right',
                backgroundImage: `linear-gradient(to bottom, ${theme}, transparent)`,
                zIndex: 0,
              }}
            />
            <div
              aria-hidden
              style={{
                position: 'absolute',
                top: '50%',
                right: r(4),
                zIndex: 1,
                opacity: 0.2,
                pointerEvents: 'none',
                transform: 'translateY(-50%) rotate(90deg)',
                transformOrigin: 'center center',
                fontSize: r(36), // 旧 text-36rpx
                fontWeight: 600,
                lineHeight: 1,
                letterSpacing: r(2),
                color: 'transparent',
                WebkitTextStroke: '1px #fff',
                whiteSpace: 'nowrap',
              }}
            >
              HUNXIANYIFAN
            </div>
            <img
              src={item.cover_pic}
              alt={item.name}
              style={{
                position: 'absolute',
                inset: 0,
                zIndex: 1,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
              }}
            />
          </div>
        </div>
        <div
          className="hx-boundless-info"
          style={{
            position: 'relative',
            zIndex: 0,
            marginTop: r(-22),
            overflow: 'hidden',
            borderRadius: `0 0 ${r(12)} ${r(12)}`,
            ['--theme-color' as string]: theme,
          }}
        >
          <div
            style={{
              position: 'relative',
              boxSizing: 'border-box',
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-evenly',
              padding: `${r(20)} ${r(16)} 0`,
            }}
          >
            <div style={{ minHeight: r(10) }} />
            <div
              style={{
                fontSize: r(24),
                fontWeight: 500,
                marginBottom: r(6),
                paddingRight: '10%',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                wordBreak: 'break-all',
                color: '#111',
              }}
            >
              {item.name}
            </div>
          </div>
          <div style={{ position: 'relative', zIndex: 1 }}>
            <div className="hx-boundless-arrow" />
            <div className="hx-boundless-arrow" style={{ transform: 'scaleY(-1)' }} />
          </div>
        </div>
      </div>
    </div>
  )
}

const btnStyle: CSSProperties = {
  position: 'relative',
  width: r(319),
  height: r(88),
  border: 'none',
  background: 'transparent',
  padding: 0,
  cursor: 'pointer',
}

const btnImg: CSSProperties = {
  display: 'block',
  width: '100%',
  height: '100%',
  objectFit: 'contain',
}

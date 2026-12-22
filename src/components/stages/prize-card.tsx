'use client'

import { CustomLevel } from '@/components/level/custom-level'
import { adjustColorLightness, getLevelConfig } from '@/config/level'

const r = (value: number) => `calc(${value} * var(--rpx))`

export type StagesPrizeCardData = {
  stages_barrier_prize_id?: number
  name: string
  cover_pic: string
  level: number
  probability?: number
  price?: number | string
  num?: number
  is_presale?: number
  goods_type?: number
  stock?: number
}

// 1:1 对齐 child-prize-stages.vue
export function StagesPrizeCard({
  data,
  showPrice = true,
  showProbability = false,
  unit = '水晶',
  levelSize = 12, // 旧 card-prize 默认 12 → px；详情传 12
}: {
  data: StagesPrizeCardData
  showPrice?: boolean
  showProbability?: boolean
  unit?: string
  levelSize?: number | string
}) {
  // 旧版 stages 卡主题色走 BOUNDLESS 等级轨
  const levelConfig = getLevelConfig('BOUNDLESS', data.level ?? 0)
  const theme = levelConfig?.theme || '#000000'
  const withPrice = showPrice && data.goods_type !== 4
  const soldOut = Number(data.stock) === 0

  return (
    <div style={{ position: 'relative', zIndex: 0, width: '100%', minWidth: 0 }}>
      <div
        style={{
          boxSizing: 'border-box',
          borderRadius: r(22),
          padding: 2,
          backgroundColor: theme,
          position: 'relative',
        }}
      >
        <div
          style={{
            borderRadius: r(20),
            backgroundImage: `linear-gradient(to bottom, ${theme}, ${adjustColorLightness(theme, 0.5)})`,
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {/* 賞品等级 */}
          <div style={{ position: 'absolute', left: 8, top: 8, zIndex: 1 }}>
            <CustomLevel mode="STAGES" level={data.level} size={levelSize} />
          </div>

          {Number(data.is_presale) === 1 && (
            <img
              src="/static/images/presale.png"
              alt="預售"
              style={{
                position: 'absolute',
                right: r(5),
                top: r(-5),
                zIndex: 1,
                width: '25%',
                height: 'auto',
              }}
            />
          )}

          {/* 賞品图 */}
          <div style={{ padding: '4px 4px 0' }}>
            <div
              style={{
                position: 'relative',
                zIndex: 0,
                width: '100%',
                height: 0,
                paddingBottom: '100%',
                overflow: 'hidden',
                borderRadius: r(18),
                background: '#fff',
              }}
            >
              <img
                src={data.cover_pic}
                alt={data.name}
                draggable={false}
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                }}
              />
              {data.num != null && Number(data.num) > 0 && (
                <div
                  style={{
                    position: 'absolute',
                    bottom: 0,
                    right: 0,
                    width: 'fit-content',
                    borderTopLeftRadius: r(8),
                    background: '#fff',
                    padding: `${r(4)} ${r(10)}`,
                    fontSize: r(16),
                    color: '#000',
                    fontWeight: 700,
                  }}
                >
                  {`x${data.num}`}
                </div>
              )}
              {showProbability && data.probability != null && Number(data.probability) > 0 && (
                <div
                  style={{
                    position: 'absolute',
                    bottom: r(10),
                    right: r(10),
                    borderRadius: 999,
                    background: 'rgba(0,0,0,0.5)',
                    padding: `${r(6)} ${r(10)}`,
                    fontSize: r(16),
                    color: '#fff',
                    lineHeight: 1,
                  }}
                >
                  {`概率: ${data.probability}%`}
                </div>
              )}
            </div>
          </div>

          <div
            style={{
              position: 'relative',
              zIndex: 0,
              overflow: 'hidden',
              borderRadius: `0 0 ${r(12)} ${r(12)}`,
            }}
          >
            <div
              style={{
                boxSizing: 'border-box',
                width: '100%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-evenly',
                padding: `${r(12)} ${r(16)}`,
              }}
            >
              <div
                style={{
                  fontSize: r(20),
                  color: '#000',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {data.name}
              </div>
              {withPrice && data.price != null && data.price !== '' && (
                <div style={{ display: 'flex', alignItems: 'baseline', color: '#000', fontWeight: 600 }}>
                  <span style={{ fontSize: r(26), overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {data.price}
                  </span>
                  <span style={{ marginLeft: 2, fontSize: r(14) }}>{unit}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {soldOut && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: 'YouSheBiaoTiHei, sans-serif',
            fontSize: r(40),
            color: '#fff',
            background: 'rgba(0,0,0,0.5)',
            borderRadius: r(12),
            pointerEvents: 'none',
          }}
        >
          -售罄-
        </div>
      )}
    </div>
  )
}

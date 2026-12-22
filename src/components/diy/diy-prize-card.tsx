'use client'

// 对齐 child-prize-diy.vue：白底圆角、黑边、#F2F2F2 图区；翻牌时带 child-back 牌背

const r = (value: number) => `calc(${value} * var(--rpx))`

export type DiyPrizeCardData = {
  name: string
  cover_pic: string
  cost_price?: number | string
}

export function DiyPrizeCard({
  data,
  showPrice = true,
  showBack = false, // 翻牌过程中 true：显示黑底 logo 背面
  unit = '水晶',
}: {
  data: DiyPrizeCardData
  showPrice?: boolean
  showBack?: boolean
  unit?: string
}) {
  const price = data.cost_price
  const hasPrice = showPrice && price != null && price !== '' // 对齐旧 v-if="data[priceField]"

  return (
    <div
      style={{
        position: 'relative',
        zIndex: 0,
        width: '100%',
        transformStyle: showBack ? 'preserve-3d' : undefined,
      }}
    >
      {/* 正面 */}
      <div
        style={{
          position: 'relative',
          zIndex: 0,
          borderRadius: r(12),
          background: '#fff',
          border: '1px solid #000',
          overflow: 'hidden',
          backfaceVisibility: showBack ? 'hidden' : undefined,
          WebkitBackfaceVisibility: showBack ? 'hidden' : undefined,
        }}
      >
        <div style={{ padding: 4 }}>
          <div
            style={{
              position: 'relative',
              zIndex: 0,
              width: '100%',
              paddingBottom: '100%',
              overflow: 'hidden',
              borderRadius: r(12),
              background: '#F2F2F2',
            }}
          >
            {data.cover_pic ? (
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
            ) : null}
          </div>
        </div>

        <div style={{ boxSizing: 'border-box', width: '100%', padding: `${r(8)} ${r(10)}` }}>
          <div
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              fontSize: 14,
              color: '#000',
              wordBreak: 'break-all',
            }}
          >
            {data.name}
          </div>
          {hasPrice ? (
            <div
              style={{
                marginTop: r(10),
                display: 'flex',
                alignItems: 'baseline',
                color: '#000',
                lineHeight: 1,
              }}
            >
              <span style={{ fontFamily: 'var(--font-outfit)', fontSize: 14, fontWeight: 600 }}>
                {price}
              </span>
              <span style={{ marginLeft: 2, fontSize: 12 }}>{unit}</span>
            </div>
          ) : null}
        </div>
      </div>

      {/* 背面：对齐 child-back.vue */}
      {showBack ? (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            boxSizing: 'border-box',
            width: '100%',
            height: '100%',
            overflow: 'hidden',
            backgroundColor: '#000',
            border: '2px solid #ffffff',
            borderRadius: r(12),
            boxShadow: 'inset 0 0 14px 0 rgba(0, 0, 0, 0.5)',
            transform: 'rotateY(180deg) translateZ(1px)',
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
          }}
        >
          <img
            src="/static/images/logo.png"
            alt=""
            draggable={false}
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              width: '80%',
              height: 'auto',
              transform: 'translate(-50%, -50%)',
            }}
          />
        </div>
      ) : null}
    </div>
  )
}

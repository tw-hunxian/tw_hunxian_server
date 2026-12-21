'use client'

import { CustomLevel } from '@/components/level/custom-level'
import { getLevelConfig } from '@/config/level'
import styles from './prize-card.module.css'

export type KingPrizeCardData = {
  king_prize_id?: number
  boundless_prize_id?: number
  name: string
  cover_pic: string
  level: number
  probability?: number
  price?: number | string
  is_presale?: number
  goods_type?: number
}

// 1:1 对齐 child-prize-boundless.vue（魔王详情 mode=BOUNDLESS）
export function KingPrizeCard({
  data,
  showPrice = true,
  showProbability = true,
  unit = '水晶',
  levelSize = 10, // 旧版 level-size=10 → addUnit → 10px
}: {
  data: KingPrizeCardData
  showPrice?: boolean
  showProbability?: boolean
  unit?: string
  levelSize?: number | string
}) {
  const levelConfig = getLevelConfig('BOUNDLESS', data.level ?? 0)
  const theme = levelConfig?.theme || '#000000'
  const withPrice = showPrice && data.goods_type !== 4

  return (
    <div className={styles.card}>
      <div className={styles.default}>
        {/* 对齐旧版 px-10rpx pt-10rpx，仅放等级 */}
        <div className={styles.levelRow}>
          <CustomLevel mode="BOUNDLESS" level={data.level} size={levelSize} />
        </div>

        {/* 賞品图 */}
        <div className={styles.imageWrap}>
          <div className={styles.imageBox}>
            <div
              className={styles.imageBg}
              style={{ backgroundImage: `linear-gradient(to bottom, ${theme}, transparent)` }}
            />
            <div className={styles.sideText}>
              <div className={styles.sideTextInner}>HUNXIANYIFAN</div>
            </div>
            <img
              className={styles.cover}
              src={data.cover_pic}
              alt={data.name}
              draggable={false}
            />
          </div>
          {Number(data.is_presale) === 1 && (
            <img className={styles.presale} src="/static/images/presale.png" alt="預售" />
          )}
        </div>

        <div className={styles.info} style={{ ['--theme-color' as string]: theme }}>
          <div className={styles.infoBody}>
            {withPrice
              ? (
                  <div className={styles.priceRow}>
                    {data.price != null && data.price !== '' && (
                      <>
                        <span className={styles.priceNum}>{data.price}</span>
                        <span className={styles.priceUnit}>{unit}</span>
                      </>
                    )}
                  </div>
                )
              : <div className={styles.pricePlaceholder} />}
            <div className={`${styles.name} ${withPrice ? '' : styles.nameNoPrice}`}>
              {data.name}
            </div>
          </div>
          <div className={styles.arrows}>
            <div className={styles.arrow} />
            <div className={styles.arrowFlip} />
          </div>
        </div>

        {/* 对齐旧版 absolute right-10rpx top-10rpx；三位小数同 PHP bcdiv */}
        {showProbability && data.probability != null && Number(data.probability) > 0 && (
          <div className={styles.probability}>{`概率: ${Number(data.probability).toFixed(3)}%`}</div>
        )}
      </div>
    </div>
  )
}

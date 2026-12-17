'use client'

import type { BoxItem } from '@/types/home'
import { useEffect, useRef, useState } from 'react'
import { toPrizeTrackItem, trackPrizeClick, trackPrizeExposure } from '@/lib/client/home-track'

/**
 * 盒套卡片，对应 tw_user_frontend 的 card-box。
 * 玩法不同，底部提示文案也不同（一番看剩余、闯关看距终关抽数、其余看等级概率与未出抽数）。
 */
export function BoxCard({ item, unit, onClick }: { item: BoxItem, unit: string, onClick: () => void }) {
  // 记录加载失败的图片地址；换了地址后自动重新尝试加载
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const cardRef = useRef<HTMLDivElement>(null)

  // 曝光：卡片露出超过一半即上报，上报一次后断开观察（对应旧版 card-box 的 exposeObserver）
  useEffect(() => {
    const el = cardRef.current
    if (!el || typeof IntersectionObserver === 'undefined')
      return
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some(entry => entry.intersectionRatio >= 0.5))
        return
      trackPrizeExposure(toPrizeTrackItem(item))
      observer.disconnect()
    }, { threshold: [0, 0.5, 1] })
    observer.observe(el)
    return () => observer.disconnect()
  }, [item])
  // 无地址或加载失败时只显示白底块，不显示浏览器裂图图标与 alt 文字（与旧版 uni-app image 行为一致）
  const showCover = Boolean(item.cover_pic) && failedSrc !== item.cover_pic

  // 有折扣价且有折扣率时展示折扣价，并划掉原价
  const hasDiscount = Boolean(item.real_price && item.discounts_rate)
  const displayPrice = hasDiscount ? Number(item.real_price) : Number(item.price)
  const wishProgress = item.select_goods_total
    ? ((item.light_up_num || 0) / item.select_goods_total) * 100
    : 0

  return (
    <div
      className="hx-card"
      ref={cardRef}
      onClick={() => {
        trackPrizeClick(toPrizeTrackItem(item))
        onClick()
      }}
    >
      <div className="hx-card-image">
        <div className="hx-card-cover-box">
          {showCover
            ? (
                <img
                  className="hx-card-cover"
                  src={item.cover_pic}
                  alt={item.name}
                  onError={() => setFailedSrc(item.cover_pic)}
                />
              )
            : <div className="hx-card-cover" />}

          {item.is_wish_exhibition && (
            <div className="hx-card-wish">
              <img
                className="hx-card-wish-icon"
                src="/static/images/card-wish-new.png"
                alt=""
                style={{ width: item.select_goods_total && item.select_goods_total > 0 ? 'calc(42 * var(--rpx))' : 'calc(56 * var(--rpx))', height: item.select_goods_total && item.select_goods_total > 0 ? 'calc(42 * var(--rpx))' : 'calc(56 * var(--rpx))' }}
              />
              {Boolean(item.select_goods_total && item.select_goods_total > 0) && (
                <div className="hx-card-wish-progress">
                  <div className="hx-card-wish-track">
                    <div className="hx-card-wish-fill" style={{ width: `${wishProgress}%` }} />
                  </div>
                  <div className="hx-card-wish-text">
                    {item.light_up_num || 0}
                    {' / '}
                    {item.select_goods_total}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="hx-card-hot">
            {item.hot_value}
            圍觀
          </div>

          {item.is_finish === 1 && (
            <div className="hx-card-soldout">
              <img src="/static/images/sold-out.png" alt="售罄" />
            </div>
          )}
        </div>
      </div>

      <div className="hx-card-info">
        <div className="hx-card-head">
          {item.tag_text && (
            <span
              className="hx-card-tag"
              style={{ backgroundColor: item.tag_bg_color, color: item.tag_color }}
            >
              {item.tag_text}
            </span>
          )}
          <div className="hx-card-name">{item.name}</div>
        </div>

        {/* 搜索结果不含库存等字段（为 undefined），此时不展示对应统计行，避免显示成 0 */}
        {item.mode === 'LIMITED' && item.total_num !== undefined && (
          <div className="hx-card-meta">
            <span>
              已抽
              {(item.total_num || 0) - (item.stock || 0)}
            </span>
            <span className="hx-card-meta-sep">|</span>
            <span>
              剩餘
              {item.stock || 0}
              /
              {item.total_num || 0}
            </span>
          </div>
        )}

        {item.mode === 'STAGES' && item.last_interval !== undefined && (
          <div className="hx-card-meta">
            <span>
              距到達最終關已過
              {item.last_interval || 0}
              發
            </span>
          </div>
        )}

        {(item.mode === 'BOUNDLESS' || item.mode === 'KING' || item.mode === 'CASING') && item.last_interval !== undefined && (
          <div className="hx-card-meta">
            {item.level_name && (
              <span>
                {item.level_name}
                ：
              </span>
            )}
            <span>
              {item.max_level_probability || 0}
              %
            </span>
            <span className="hx-card-meta-sep">|</span>
            <span>
              {item.last_interval || 0}
              發未出
            </span>
          </div>
        )}

        <div className="hx-card-price-row">
          {Boolean(item.price) && (
            <div className="hx-card-price">
              <div className="hx-card-unit-wrap">
                <div className="hx-card-unit">{unit}</div>
                <div className="hx-card-unit-line" />
              </div>
              <div className="hx-card-price-value">{displayPrice}</div>
              {hasDiscount && <span className="hx-card-origin">{Number(item.price)}</span>}
            </div>
          )}
        </div>
      </div>

      <div className="hx-card-go">GO</div>
    </div>
  )
}

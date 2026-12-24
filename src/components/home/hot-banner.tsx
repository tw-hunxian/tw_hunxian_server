'use client'

import type { RecommendItem } from '@/types/home'

/**
 * 近期热门横滑，对应旧版 home.vue「近期热门」区块（home-hot-bg）。
 */
export function HotBanner({
  list,
  unit,
  onMore,
  onItemClick,
}: {
  list: RecommendItem[]
  unit: string
  onMore: () => void
  onItemClick: (item: RecommendItem) => void
}) {
  if (!list.length) return null // 无推荐数据时整块隐藏

  return (
    <div className="hx-hot">
      <img className="hx-hot-bg" src="/static/images/home-hot-bg.png" alt="" />
      <button type="button" className="hx-hot-more" onClick={onMore}>
        <img src="/static/images/home-hot-more.png" alt="更多" />
      </button>
      <div className="hx-hot-scroll-wrap">
        <div className="hx-xscroll">
          {list.map(item => (
            <div
              className="hx-hot-item"
              key={`${item.box_type}-${item.id}`}
              onClick={() => onItemClick(item)}
            >
              <div className="hx-hot-item-head">
                <div className="hx-hot-item-knob">
                  <div className="hx-hot-item-knob-dot" />
                </div>
                <img className="hx-hot-item-flame" src="/static/images/home-hot.png" alt="" />
                <div className="hx-hot-barcode" />
              </div>
              <div className="hx-hot-item-body">
                <div className="hx-hot-cover-wrap">
                  <div className="hx-hot-cover">
                    <img src={item.cover_pic} alt="" />
                  </div>
                  <div className="hx-hot-price">
                    <div className="hx-hot-price-inner">
                      <span className="hx-hot-price-value">{item.price}</span>
                      <span className="hx-hot-price-unit">{unit}</span>
                    </div>
                  </div>
                </div>
                <div className="hx-hot-name">{item.name}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

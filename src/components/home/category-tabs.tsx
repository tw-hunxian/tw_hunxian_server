'use client'

import type { CategoryTab, FirstClassTab, SortValue } from '@/types/home'
import { useEffect, useState } from 'react'
import { ScrollTabs } from './scroll-tabs'

/** 排序选项，文案与原项目一致（客户端为台湾繁体） */
export const SORT_OPTIONS: { name: string, value: SortValue }[] = [
  { name: '默認排序', value: 'default' },
  { name: '價格從高到低', value: 'desc' },
  { name: '價格從低到高', value: 'asc' },
]

/**
 * 一级玩法分类：未选中为灰度图标，选中后显示静态图并叠加动图。
 * 动图每次激活都重新加载，保证从第一帧播放（对应原项目 playTabWebp）。
 */
export function FirstClassTabs({ tabs, active, onChange }: {
  tabs: FirstClassTab[]
  active: number
  onChange: (index: number) => void
}) {
  // 每次切换激活项都生成新时间戳，让动图 URL 变化后从第一帧重新播放；首帧固定为 0，避免 SSR 与客户端水合不一致
  const [stamp, setStamp] = useState(0)
  useEffect(() => {
    setStamp(Date.now())
  }, [active])
  // 记录已加载完成的动图批次（激活下标 + 时间戳）；批次不匹配时视为未加载，避免沿用上一个分类的加载态
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const currentKey = `${active}-${stamp}`
  const webpLoaded = loadedKey === currentKey

  return (
    <ScrollTabs
      list={tabs}
      active={active}
      gap={6}
      onChange={(index, item) => {
        // skipActive 项（如 DIY）只触发跳转，不切换高亮
        if (item.skipActive)
          return
        onChange(index)
      }}
      renderItem={(item, _index, isActive) => {
        const highlight = isActive && !item.skipActive
        const webpSrc = highlight ? `${item.image_active}?t=${stamp}` : undefined
        return (
          <div className="hx-cat">
            <div className="hx-cat-icon">
              <img
                className={`hx-cat-u ${highlight ? 'hx-cat-img--hidden' : ''} ${highlight ? '' : 'hx-cat-u--gray'}`}
                src={item.image_u}
                alt=""
              />
              <img
                className={`hx-cat-img ${!highlight || webpLoaded ? 'hx-cat-img--hidden' : ''}`}
                src={item.image_static}
                alt=""
              />
              <img
                className={`hx-cat-img ${highlight ? '' : 'hx-cat-img--hidden'}`}
                src={webpSrc}
                alt=""
                onLoad={() => setLoadedKey(currentKey)}
              />
            </div>
            <div className="hx-cat-label-row">
              <div
                className="hx-cat-line"
                style={{ backgroundImage: 'url(/static/images/home-line.png)', opacity: highlight ? 1 : 0 }}
              />
              {highlight
                ? (
                    <div className="tab-name-stroke">
                      <div className="tab-name-stroke__outline">{item.name}</div>
                      <div className="tab-name-stroke__fill">{item.name}</div>
                    </div>
                  )
                : (
                    <div className="hx-cat-name">{item.name}</div>
                  )}
            </div>
          </div>
        )
      }}
    />
  )
}

/** 吸顶二级分类 + 价格排序下拉，对应 home.vue 的 #tabbar 区块 */
export function SecondClassBar({ tabs, active, sort, onChange, onSortChange }: {
  tabs: CategoryTab[]
  active: number
  sort: SortValue
  onChange: (index: number) => void
  onSortChange: (value: SortValue) => void
}) {
  const [sortOpen, setSortOpen] = useState(false)

  return (
    <div className="hx-sub-bar">
      <ScrollTabs
        className="hx-sub-tabs"
        list={tabs}
        active={active}
        gap={12}
        onChange={(index) => onChange(index)}
        renderItem={(item, _index, isActive) => (
          <div className="hx-sub-item">
            <div className={`hx-sub-pill ${isActive ? 'hx-sub-pill--active' : ''}`}>
              <span className="hx-sub-pill-text">{item.name}</span>
              {isActive && <img className="hx-sub-star" src="/static/images/home-tab-star.png" alt="" />}
            </div>
          </div>
        )}
      />
      <div className="hx-sort">
        <div className="hx-sort-btn" onClick={() => setSortOpen(true)}>
          <img
            className="hx-sort-icon"
            src={sort === 'asc' ? '/static/images/order-descending-new.png' : '/static/images/order-ascending-new.png'}
            alt="排序"
          />
        </div>
        <div className={`hx-filter-wrap ${sortOpen ? 'is-show' : ''}`}>
          <div className="hx-filter-bg" onClick={() => setSortOpen(false)} />
          <div className="hx-filters">
            {SORT_OPTIONS.map(option => (
              <div
                key={option.value}
                className={`hx-filter-item ${sort === option.value ? 'hx-filter-item--active' : ''}`}
                onClick={() => {
                  onSortChange(option.value)
                  setSortOpen(false)
                }}
              >
                <span>{option.name}</span>
                {sort === option.value && (
                  <svg width="14" height="14" viewBox="0 0 24 24" style={{ width: 'calc(28 * var(--rpx))', height: 'calc(28 * var(--rpx))' }}>
                    <path d="M4 12.5l5 5L20 6.5" fill="none" stroke="#FFC600" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

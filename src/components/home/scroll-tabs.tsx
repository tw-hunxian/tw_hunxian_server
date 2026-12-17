'use client'

import type { ReactNode } from 'react'
import { useEffect, useRef } from 'react'

interface ScrollTabsProps<T> {
  list: T[]
  /** 当前激活下标 */
  active: number
  /** 子项间距（px） */
  gap: number
  className?: string
  onChange: (index: number, item: T) => void
  renderItem: (item: T, index: number, isActive: boolean) => ReactNode
}

/**
 * 横向滚动 Tab，对应 tw_user_frontend 的 custom-tabs。
 * 激活项会被滚动到中间，与原项目 tabsAnimation 的行为一致。
 */
export function ScrollTabs<T>({ list, active, gap, className = '', onChange, renderItem }: ScrollTabsProps<T>) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const itemRefs = useRef<(HTMLDivElement | null)[]>([])

  useEffect(() => {
    const box = scrollRef.current
    const el = itemRefs.current[active]
    if (!box || !el)
      return
    // 只做横向居中，不影响页面纵向滚动
    box.scrollTo({
      left: el.offsetLeft - box.clientWidth / 2 + el.offsetWidth / 2,
      behavior: 'smooth',
    })
  }, [active, list])

  return (
    <div className={`hx-tabs ${className}`}>
      <div className="hx-tabs-scroll" ref={scrollRef}>
        <div className="hx-tabs-row" style={{ gap: `${gap}px` }}>
          {list.map((item, index) => (
            <div
              key={index}
              ref={(node) => {
                itemRefs.current[index] = node
              }}
              className="hx-tabs-item"
              onClick={() => onChange(index, item)}
            >
              {renderItem(item, index, index === active)}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

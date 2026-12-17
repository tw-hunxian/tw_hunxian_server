'use client'

import type { BannerItem } from '@/types/home'
import { useEffect, useRef, useState } from 'react'

/** 与原项目 custom-media-swiper 的默认轮播间隔一致 */
const INTERVAL_MS = 5000
/** 手动切换后暂停自动轮播的时长，避免刚滑动就被自动翻走 */
const RESUME_MS = 3000
/** 位移超过该值才视为滑动，否则视为点击 */
const SWIPE_THRESHOLD = 40

export function MediaSwiper({ list, onClick }: { list: BannerItem[], onClick: (index: number) => void }) {
  const [current, setCurrent] = useState(0)
  const [autoplay, setAutoplay] = useState(true)
  const startX = useRef(0)
  const moved = useRef(false)
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const len = list.length

  // 自动轮播；页面切到后台时暂停（对应原项目 hideForPage）
  useEffect(() => {
    if (!autoplay || len <= 1)
      return
    const timer = setInterval(() => {
      if (document.hidden)
        return
      setCurrent(prev => (prev + 1) % len)
    }, INTERVAL_MS)
    return () => clearInterval(timer)
  }, [autoplay, len])

  useEffect(() => () => {
    if (resumeTimer.current)
      clearTimeout(resumeTimer.current)
  }, [])

  function pauseThenResume() {
    setAutoplay(false)
    if (resumeTimer.current)
      clearTimeout(resumeTimer.current)
    resumeTimer.current = setTimeout(() => setAutoplay(true), RESUME_MS)
  }

  function go(delta: number) {
    if (!len)
      return
    setCurrent(prev => (prev + delta + len) % len)
    pauseThenResume()
  }

  if (!len)
    return null

  return (
    <div
      className="hx-swiper"
      onTouchStart={(e) => {
        startX.current = e.touches[0].clientX
        moved.current = false
      }}
      onTouchMove={(e) => {
        if (Math.abs(e.touches[0].clientX - startX.current) > 5)
          moved.current = true
      }}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0].clientX - startX.current
        if (Math.abs(dx) >= SWIPE_THRESHOLD) {
          go(dx < 0 ? 1 : -1)
          return
        }
      }}
      onClick={() => {
        // 滑动手势结束后会触发 click，这里忽略，避免误跳转
        if (moved.current) {
          moved.current = false
          return
        }
        onClick(current)
      }}
    >
      <div className="hx-swiper-track" style={{ transform: `translateX(-${current * 100}%)` }}>
        {list.map(item => (
          <div className="hx-swiper-slide" key={item.banner_id}>
            <img src={item.cover_pic} alt="" />
          </div>
        ))}
      </div>
    </div>
  )
}

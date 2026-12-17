'use client'

import { useEffect, useState } from 'react'

/** 顶部导航：Logo + 搜索入口 + 消息角标，对应 home.vue 的 com-navbar */
export function TopBar({ unreadCount, onSearchOpen, onNoticeOpen }: {
  unreadCount: number
  onSearchOpen: () => void
  onNoticeOpen: () => void
}) {
  // PC 端通过壳层 iframe 展示，对应老版 com-navbar 的 isPc（px-4）；放在 effect 里读取避免 SSR 与客户端不一致
  const [inPcShell, setInPcShell] = useState(false)
  useEffect(() => {
    setInPcShell(globalThis.frameElement?.tagName === 'IFRAME')
  }, [])

  return (
    <header className={`hx-navbar${inPcShell ? ' is-pc' : ''}`}>
      <div className="hx-navbar-inner">
        <img className="hx-logo" src="/static/images/logo.png" alt="魂限一番" />
        <div className="hx-search-trigger" onClick={onSearchOpen}>
          {/* 老版 wd-icon search size="16px"；flex-shrink:0 避免被搜索胶囊压窄时缩到不足 16 */}
          <svg className="hx-search-trigger-icon" viewBox="0 0 24 24" fill="none" stroke="#000" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </svg>
          <div className="hx-search-trigger-text">輸入心儀賞品名稱</div>
          <div className="hx-search-btn">搜索</div>
        </div>
        <div className="hx-bell" onClick={onNoticeOpen}>
          <img src="/static/images/my-notic.png" alt="消息" />
          {unreadCount > 0 && <span className="hx-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>}
        </div>
      </div>
    </header>
  )
}

'use client'

import { useEffect, useState } from 'react'

/** 关闭横幅后的记忆键：关闭只在本次会话生效，刷新后会再次出现 */
const CLOSED_KEY = 'hx-pwa-banner-closed'

/**
 * 「添加到主畫面」横幅与引导弹层，对应 home 页的 pwa-banner 与 pwa-guide。
 * 已经以 PWA（standalone）方式打开时不显示。
 */
export function PwaBanner() {
  const [visible, setVisible] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)

  useEffect(() => {
    // 服务端渲染时没有 window，只能在挂载后判断是否已安装为 PWA
    const standalone = window.matchMedia('(display-mode: standalone)').matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true
    let closed = false
    try {
      closed = window.sessionStorage.getItem(CLOSED_KEY) === '1'
    }
    catch {
      closed = false
    }
    setVisible(!standalone && !closed)
  }, [])

  if (!visible)
    return null

  return (
    <>
      <div className="hx-pwa-banner">
        <div className="hx-pwa-main" onClick={() => setGuideOpen(true)}>
          <img className="hx-pwa-logo" src="/static/images/logo-app.png" alt="" />
          <div className="hx-pwa-text">添加到主畫面</div>
        </div>
        <div
          className="hx-pwa-close"
          onClick={(e) => {
            e.stopPropagation()
            try {
              window.sessionStorage.setItem(CLOSED_KEY, '1')
            }
            catch {
              // 无法写入时仅本次页面生效，不影响关闭
            }
            setVisible(false)
          }}
        >
          <div className="hx-pwa-close-btn" />
        </div>
      </div>

      {guideOpen && (
        <div className="hx-overlay" onClick={() => setGuideOpen(false)}>
          <div className="hx-pwa-guide" onClick={e => e.stopPropagation()}>
            <div className="hx-pwa-guide-head">
              <img src="/static/images/pwa-describe-header.png" alt="" />
              <div className="hx-pwa-guide-close" onClick={() => setGuideOpen(false)} />
            </div>
            <div className="hx-pwa-guide-body">
              <img src="/static/images/pwa-describe-content.png" alt="" />
            </div>
          </div>
        </div>
      )}
    </>
  )
}

'use client'

import { useEffect, useState } from 'react'

/**
 * 右下角「新人福利」浮窗，对应 home-welfare.vue。
 * 点击打开客服二维码弹层；二维码与在线时间来自 initConfig（kefu / kefu_time）。
 */
export function WelfareFab({ kefu, kefuTime }: { kefu: string, kefuTime: string }) {
  const [open, setOpen] = useState(false)
  // 动图每次挂载都换时间戳，保证从第一帧播放（对应原项目 webpVersion）
  const [stamp, setStamp] = useState(0)

  useEffect(() => {
    setStamp(Date.now())
  }, [])

  return (
    <>
      <div className="hx-fab" onClick={() => setOpen(true)}>
        <img src={`/static/images/tjh-home-fl.webp?v=${stamp}`} alt="新人福利" />
      </div>

      {open && (
        <div className="hx-overlay" onClick={() => setOpen(false)}>
          <div className="hx-benefit-card" onClick={e => e.stopPropagation()}>
            <div className="hx-benefit-title">新人福利</div>
            <div className="hx-benefit-qr">
              {kefu
                ? <img src={kefu} alt="客服二維碼" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                : '客服二維碼暫未設置'}
            </div>
            <div className="hx-benefit-time">
              客服在綫時間：
              {kefuTime}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

'use client'

import { useEffect, useState, type ReactNode } from 'react'

const MOBILE_AGENTS = ['Android', 'iPhone', 'SymbianOS', 'Windows Phone', 'iPad', 'iPod'] // 原 platform.ts 移动端 UA 白名单
const DESIGN_WIDTH = 430 // 设计稿基准宽
const DESIGN_HEIGHT = 932 // 设计稿基准高
const DESIGN_RADIUS = 56 // 设计稿基准圆角
const CONTAINER_HEIGHT_VH = 90 // 非代售模式容器高度（vh）

interface ShellMetrics {
  width: number
  radius: number
}

function calcShellMetrics(heightVh: number): ShellMetrics {
  const vh = window.innerHeight / 100
  let width = Math.round((vh * heightVh * DESIGN_WIDTH) / DESIGN_HEIGHT)
  if (width % 2 !== 0) width += 1 // 保持偶数宽，避免缩放时出现半像素模糊
  const radius = Math.round((width * DESIGN_RADIUS) / DESIGN_WIDTH) // 圆角随容器宽度等比缩放
  return { width, radius }
}

function shouldRenderPcShell(): boolean {
  const ua = window.navigator.userAgent.toLowerCase()
  const isMobile = MOBILE_AGENTS.some((item) => ua.includes(item.toLowerCase()))
  const inIframe = Boolean(globalThis.frameElement && globalThis.frameElement.tagName === 'IFRAME') // 防止 iframe 内再次套壳死循环
  return !isMobile && !inIframe
}

export function PcShell({ children }: { children: ReactNode }) {
  const [isPcShell, setIsPcShell] = useState(false)
  const [iframeSrc, setIframeSrc] = useState('')
  const [metrics, setMetrics] = useState<ShellMetrics>({ width: DESIGN_WIDTH, radius: DESIGN_RADIUS })

  useEffect(() => {
    if (!shouldRenderPcShell()) return

    setIsPcShell(true)
    setIframeSrc(window.location.href)
    setMetrics(calcShellMetrics(CONTAINER_HEIGHT_VH))

    let timer: ReturnType<typeof setTimeout> | null = null
    const handleResize = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        setMetrics(calcShellMetrics(CONTAINER_HEIGHT_VH)) // 与原 600ms 防抖保持一致
      }, 600)
    }

    window.addEventListener('resize', handleResize)
    return () => {
      window.removeEventListener('resize', handleResize)
      if (timer) clearTimeout(timer)
    }
  }, [])

  if (!isPcShell) {
    return <>{children}</>
  }

  return (
    <div
      className="fixed inset-0 overflow-hidden bg-cover bg-center bg-no-repeat"
      style={{ backgroundImage: "url('/static/images/pagebg.png')" }}
    >
      {/* 左上角品牌 Logo */}
      <div
        className="absolute left-[5%] top-[5%] h-[94px] w-[200px] bg-cover bg-no-repeat"
        style={{ backgroundImage: "url('/static/images/pagelogo.png')" }}
      />

      {/* 居中手机壳与内嵌页面 */}
      <div
        className="absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 bg-center bg-no-repeat text-[0px]"
        style={{
          boxSizing: 'content-box', // 与原 platform.ts 一致，避免 Tailwind border-box 压缩内容区导致 iframe 顶破边框
          width: `${metrics.width}px`,
          minWidth: '375px',
          minHeight: '750px',
          padding: '18px 22px',
          backgroundImage: "url('/static/images/pagephone.png')",
          backgroundSize: '100% 100%',
        }}
      >
        <iframe
          id="pc-content"
          title="魂限一番"
          src={iframeSrc}
          scrolling="no"
          frameBorder={0}
          className="relative z-[11] block w-full border-0 bg-black bg-center bg-no-repeat"
          style={{
            height: `${CONTAINER_HEIGHT_VH}vh`,
            minWidth: '375px',
            minHeight: '750px',
            borderRadius: `${metrics.radius}px`,
            backgroundImage: "url('/static/images/logo.png')",
            backgroundSize: '40% auto',
          }}
        />
        {/* 手机壳底部倒影 */}
        <div
          className="pointer-events-none absolute left-1/2 top-full h-full w-full -translate-x-1/2 bg-no-repeat"
          style={{
            backgroundImage: "url('/static/images/pagephone-dy.png')",
            backgroundSize: '100% auto',
          }}
        />
      </div>

      {/* 右下角客服二維碼 */}
      <div className="absolute bottom-[5%] right-[5%] flex flex-col items-center justify-center gap-[10px]">
        <div
          className="h-[120px] w-[120px] bg-cover bg-no-repeat"
          style={{ backgroundImage: "url('/static/images/pageqrcode.png')" }}
        />
        <div className="text-[18px] text-black">添加客服領取更多福利</div>
      </div>
    </div>
  )
}

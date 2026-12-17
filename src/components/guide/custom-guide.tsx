'use client'

import type { CSSProperties } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { BoxMode } from '@/types/home'
import { GUIDE_STEPS, guideStorageKey, type GuideStep } from '@/config/guide'

const r = (value: number) => `calc(${value} * var(--rpx))`

type GuideRect = { top: number, left: number, width: number, height: number }

function upx2px(upx: number) {
  // 对齐 uni.upx2px：750rpx = 屏宽
  if (typeof window === 'undefined') return upx
  return (upx / 750) * window.innerWidth
}

function measure(selector: string): GuideRect | null {
  const el = document.querySelector(selector)
  if (!el) return null
  const rect = el.getBoundingClientRect()
  if (rect.width > 0 && rect.height > 0) {
    return { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
  }
  return null
}

async function sleep(ms: number) {
  await new Promise(resolve => setTimeout(resolve, ms))
}

async function locate(anchor: string) {
  const selector = `[data-guide="${anchor}"]`
  for (let i = 0; i < 8; i++) {
    const rect = measure(selector)
    if (rect) return rect
    await sleep(200)
  }
  return null
}

/** fixed 元素的定位原点。有 transform 祖先时，top/left 不是相对视口 */
function fixedOrigin() {
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;'
  document.body.appendChild(probe)
  const rect = probe.getBoundingClientRect()
  probe.remove()
  return { top: rect.top, left: rect.left }
}

function place(stepItem: GuideStep, rect: GuideRect, bubbleHeight = 0) {
  const windowWidth = window.innerWidth
  const pad = upx2px(8)
  const gap = upx2px(8)
  const edge = upx2px(24)
  const width = Math.min(upx2px(520), windowWidth - edge * 2)
  const origin = fixedOrigin()
  const hole = {
    top: rect.top - origin.top - pad,
    left: rect.left - origin.left - pad,
    width: rect.width + pad * 2,
    height: rect.height + pad * 2,
    radius: upx2px(16),
  }
  const bubbleLeft = Math.min(
    Math.max(hole.left + hole.width / 2 - width / 2, edge),
    windowWidth - width - edge,
  )
  const bubbleTop = stepItem.placement === 'top'
    ? hole.top - (bubbleHeight || upx2px(220)) - gap
    : hole.top + hole.height + gap
  const bubble = {
    top: Math.max(bubbleTop, edge),
    left: bubbleLeft,
    width,
  }
  const arrowSize = upx2px(100)
  const center = hole.left + hole.width / 2
  const arrowLeft = Math.min(
    Math.max(center - bubbleLeft - arrowSize / 2, 0),
    width - arrowSize,
  )
  return { hole, bubble, arrowLeft }
}

function StrokeText({
  text,
  color = '#fff',
  fontSize,
  className,
  style,
}: {
  text: string
  color?: string
  fontSize: string
  className?: string
  style?: CSSProperties
}) {
  // 对齐 custom-text-stroke：黑描边 + 实心字
  return (
    <span
      className={className}
      style={{
        display: 'block',
        color,
        fontSize,
        fontWeight: 900,
        fontFamily: 'PingFang SC, PingFang TC, sans-serif',
        WebkitTextStroke: '2px #000',
        paintOrder: 'stroke fill',
        whiteSpace: 'pre-line',
        ...style,
      }}
    >
      {text}
    </span>
  )
}

export function CustomGuide({ mode }: { mode: BoxMode }) {
  const steps = GUIDE_STEPS[mode] || []
  const [visible, setVisible] = useState(false)
  const [positioned, setPositioned] = useState(false)
  const [current, setCurrent] = useState(0)
  const [hole, setHole] = useState({ top: 0, left: 0, width: 0, height: 0, radius: 12 })
  const [bubble, setBubble] = useState({ top: 0, left: 0, width: 0 })
  const [arrowLeft, setArrowLeft] = useState(0)
  const activeRectRef = useRef<GuideRect | null>(null)
  const stepRef = useRef<GuideStep | undefined>(undefined)

  const step = steps[current]
  stepRef.current = step
  const isLast = current >= steps.length - 1

  const applyPlace = useCallback((stepItem: GuideStep, rect: GuideRect, bubbleHeight = 0) => {
    const next = place(stepItem, rect, bubbleHeight)
    setHole(next.hole)
    setBubble(next.bubble)
    setArrowLeft(next.arrowLeft)
  }, [])

  const relayout = useCallback(async () => {
    const activeRect = activeRectRef.current
    const stepItem = stepRef.current
    if (!activeRect || !stepItem) return
    await new Promise(resolve => requestAnimationFrame(() => resolve(undefined)))
    const bubbleRect = measure('.guide-bubble')
    if (bubbleRect) applyPlace(stepItem, activeRect, bubbleRect.height)
    setPositioned(true)
  }, [applyPlace])

  const showStep = useCallback(async (index: number) => {
    if (index >= steps.length) {
      setVisible(false)
      return
    }
    const stepItem = steps[index]
    if (!stepItem) {
      setVisible(false)
      return
    }
    const rect = await locate(stepItem.anchor)
    if (!rect) {
      await showStep(index + 1)
      return
    }
    setCurrent(index)
    activeRectRef.current = rect
    setPositioned(false)
    applyPlace(stepItem, rect)
    setVisible(true)
    await relayout()
  }, [steps, applyPlace, relayout])

  function finish() {
    try {
      localStorage.setItem(guideStorageKey(mode), '1')
    }
    catch {
      // ignore quota / private mode
    }
    setVisible(false)
  }

  function next() {
    if (isLast) {
      finish()
      return
    }
    void showStep(current + 1)
  }

  useEffect(() => {
    // 对齐旧版 onMounted(start)：只启动一次，不因 showStep 引用变化重跑
    if (!steps.length) return
    try {
      if (localStorage.getItem(guideStorageKey(mode))) return
    }
    catch {
      return
    }
    const timer = window.setTimeout(() => {
      void showStep(0)
    }, 400)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅 mode 变化时重新引导
  }, [mode])

  if (!visible || !step) return null

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        overflow: 'hidden',
      }}
      onClick={e => e.stopPropagation()}
      onTouchMove={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      <div
        className="guide-hole"
        style={{
          position: 'absolute',
          pointerEvents: 'none',
          top: hole.top,
          left: hole.left,
          width: hole.width,
          height: hole.height,
          borderRadius: hole.radius,
          boxSizing: 'border-box',
          boxShadow: '0 0 0 200vmax rgba(0, 0, 0, 0.55)',
          border: `${r(4)} solid #ffe14a`,
        }}
      />

      <div
        className="guide-bubble"
        style={{
          position: 'absolute',
          top: bubble.top,
          left: bubble.left,
          width: bubble.width,
          opacity: positioned ? 1 : 0,
        }}
      >
        {step.placement === 'bottom' && (
          <img
            className="guide-point guide-point--up"
            src="/static/images/guide-point.png"
            alt=""
            style={{
              display: 'block',
              width: r(100),
              height: r(118),
              marginLeft: arrowLeft,
              transform: 'rotate(180deg)',
            }}
            onLoad={() => void relayout()}
          />
        )}

        <div>
          <div
            style={{
              backgroundImage: 'url(/static/images/guide-container.png)',
              backgroundSize: '100% 100%',
              backgroundPosition: 'center',
              backgroundRepeat: 'no-repeat',
              padding: `${r(36)} ${r(44)}`,
            }}
          >
            <StrokeText text={step.title} color="#E9FF00" fontSize={r(30)} />
            <StrokeText text={step.desc} fontSize={r(24)} style={{ marginTop: r(10) }} />
          </div>
          <div style={{ marginTop: r(16), display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                next()
              }}
              style={{
                width: r(172),
                height: r(65),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 999,
                background: '#FFDB4C',
                border: '2px solid #000',
                cursor: 'pointer',
                padding: 0,
              }}
            >
              <StrokeText text={isLast ? 'OK' : '下一步'} fontSize={r(26)} />
            </button>
          </div>
        </div>

        {step.placement === 'top' && (
          <img
            className="guide-point"
            src="/static/images/guide-point.png"
            alt=""
            style={{
              display: 'block',
              width: r(100),
              height: r(118),
              marginLeft: 0,
            }}
            onLoad={() => void relayout()}
          />
        )}
      </div>
    </div>
  )
}

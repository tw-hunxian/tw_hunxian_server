'use client'

import type { CSSProperties } from 'react'
import type { BoxMode } from '@/types/home'
import type { PoolItem } from './loop-box-weighted-pool'
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import gsap from 'gsap'
import { CustomLevel } from '@/components/level/custom-level'
import { loopboxAsset, playGlobalTickSound, stopGlobalTickSound } from './loop-box-audio'
import { buildWeightedLoopDisplayItems, getLoopBoxNearMissBias } from './loop-box-weighted-pool'

const r = (n: number) => `calc(${n} * var(--rpx))`

export type OpenLoopboxTrackHandle = {
  spin: () => void
  reset: () => void
}

type OpenLoopboxTrackProps = {
  items: PoolItem[]
  targetItem: PoolItem | null
  drawCount?: number
  trackIndex?: number
  mode?: BoxMode
  itemSize?: number
  gap?: number
  duration?: number
  enableSound?: boolean
  isTenTransitioning?: boolean
  hideReel?: boolean
  className?: string
  onFinish?: () => void
  onStart?: () => void
}

const TEN_COVER_STAGGER = 0.14
const TEN_COVER_REVEAL = 0.55
const TEN_COVER_HOLD = 0.9
const TEN_COVER_EXIT = 0.55

function cardGradient(item: PoolItem) {
  const level = Number(item.level)
  if (level >= 6)
    return 'linear-gradient(135deg, #432016 0%, #AC3311 100%)'
  if (level === 5)
    return 'linear-gradient(135deg, #744600 0%, #FFB700 100%)'
  return 'linear-gradient(180deg, #ffffff 0%, #B3B3B3 27.88%, #636363 100%)'
}

export const OpenLoopboxTrack = forwardRef<OpenLoopboxTrackHandle, OpenLoopboxTrackProps>(
  function OpenLoopboxTrack({
    items,
    targetItem,
    drawCount = 1,
    trackIndex = 0,
    mode = 'BOUNDLESS',
    itemSize = 90,
    gap = 8,
    duration = 6.5,
    enableSound = true,
    isTenTransitioning = false,
    hideReel = false,
    className,
    onFinish,
    onStart,
  }, ref) {
    const shellRef = useRef<HTMLDivElement>(null)
    const containerRef = useRef<HTMLDivElement>(null)
    const trackRef = useRef<HTMLDivElement>(null)
    const lightTrackRef = useRef<HTMLDivElement>(null)

    const [displayItems, setDisplayItems] = useState<PoolItem[]>([])
    const displayItemsRef = useRef<PoolItem[]>([])
    const isSpinningRef = useRef(false)
    const tweenStartedRef = useRef(false)
    const roundLockedRef = useRef(false)
    const targetPlacedRef = useRef(false)
    const motionTweenRef = useRef<gsap.core.Tween | null>(null)
    const coverTimelineRef = useRef<gsap.core.Timeline | null>(null)
    const coverTimerRef = useRef(0)
    const resizeObserverRef = useRef<ResizeObserver | null>(null)

    const propsRef = useRef({
      items, targetItem, drawCount, trackIndex, itemSize, gap, duration, enableSound, isTenTransitioning, onFinish, onStart,
    })
    propsRef.current = {
      items, targetItem, drawCount, trackIndex, itemSize, gap, duration, enableSound, isTenTransitioning, onFinish, onStart,
    }

    const totalItems = drawCount >= 10 ? 72 : 60
    const targetIndexBase = drawCount >= 10 ? 64 : drawCount === 3 ? 52 : 48
    const centerIndex = Math.floor(totalItems / 2)
    const actualItemSize = itemSize
    const itemFullSize = actualItemSize + gap

    const resolvedTargetIndex = useMemo(() => {
      if (drawCount <= 1)
        return targetIndexBase
      const offset = (trackIndex % 3 - 1) * 3
      return Math.min(totalItems - 3, Math.max(12, targetIndexBase + offset))
    }, [drawCount, trackIndex, targetIndexBase, totalItems])

    const resolvedDuration = useMemo(() => {
      const base = Math.max(6, duration * 0.56)
      if (drawCount <= 1)
        return base
      const tracks = drawCount >= 10 ? 5 : drawCount
      const offset = (trackIndex - (tracks - 1) / 2) * 0.22
      return base + offset
    }, [drawCount, duration, trackIndex])

    const prepareList = useCallback((placeTarget: boolean, force = false) => {
      if (roundLockedRef.current && !force)
        return
      const p = propsRef.current
      const pool = p.items.length ? p.items : (p.targetItem ? [p.targetItem] : [])
      if (!pool.length)
        return
      const next = buildWeightedLoopDisplayItems({
        items: pool,
        totalItems,
        targetIndex: resolvedTargetIndex,
        centerIndex,
        targetItem: placeTarget ? p.targetItem : null,
      })
      displayItemsRef.current = next
      setDisplayItems(next)
      targetPlacedRef.current = placeTarget && !!p.targetItem
    }, [centerIndex, resolvedTargetIndex, totalItems])

    const restingX = useCallback((containerSize: number) => {
      const centerOfInitItem = centerIndex * itemFullSize + actualItemSize / 2
      return -(centerOfInitItem - containerSize / 2)
    }, [actualItemSize, centerIndex, itemFullSize])

    const initPosition = useCallback(() => {
      const track = trackRef.current
      const container = containerRef.current
      if (!track || !container)
        return
      const containerSize = container.clientWidth
      if (!containerSize)
        return
      gsap.set(track, { x: restingX(containerSize), y: 0 })
      const light = lightTrackRef.current
      if (light)
        gsap.set(light, { x: 0, y: 0 })
    }, [restingX])

    const stopTenCover = useCallback(() => {
      if (coverTimerRef.current) {
        window.clearTimeout(coverTimerRef.current)
        coverTimerRef.current = 0
      }
      coverTimelineRef.current?.kill()
      coverTimelineRef.current = null
    }, [])

    const playTenCover = useCallback((attempt = 0) => {
      if (!propsRef.current.isTenTransitioning)
        return
      const shell = shellRef.current
      const wrap = shell?.querySelector('.ten-cover-wrap') as HTMLElement | null
      const left = shell?.querySelector('.ten-cover-left') as HTMLElement | null
      const right = shell?.querySelector('.ten-cover-right') as HTMLElement | null
      const distance = left?.offsetWidth || 0
      const height = wrap?.offsetHeight || shell?.clientHeight || 0
      if (!wrap || !left || !right || !distance || !height) {
        if (attempt < 10)
          coverTimerRef.current = window.setTimeout(() => playTenCover(attempt + 1), 40)
        return
      }
      stopTenCover()
      const motion = { leftX: -distance, rightX: distance, y: 0 }
      const apply = () => {
        gsap.set(left, { x: motion.leftX, force3D: true })
        gsap.set(right, { x: motion.rightX, force3D: true })
        gsap.set(wrap, { y: motion.y, force3D: true })
      }
      apply()
      coverTimelineRef.current = gsap.timeline({ delay: propsRef.current.trackIndex * TEN_COVER_STAGGER })
      coverTimelineRef.current.to(motion, {
        leftX: 0,
        rightX: 0,
        duration: TEN_COVER_REVEAL,
        ease: 'power2.out',
        onUpdate: apply,
      })
      coverTimelineRef.current.to(motion, {
        y: height,
        duration: TEN_COVER_EXIT,
        ease: 'power4.in',
        onUpdate: apply,
      }, TEN_COVER_REVEAL + TEN_COVER_HOLD)
    }, [stopTenCover])

    const spin = useCallback(() => {
      const p = propsRef.current
      if (isSpinningRef.current || tweenStartedRef.current || !p.targetItem)
        return
      roundLockedRef.current = true
      if (!targetPlacedRef.current)
        prepareList(true, true)
      isSpinningRef.current = true
      p.onStart?.()
      window.setTimeout(() => {
        const track = trackRef.current
        const container = containerRef.current
        if (!track || !container || tweenStartedRef.current)
          return
        const containerSize = container.clientWidth
        if (!containerSize)
          return
        tweenStartedRef.current = true
        const startX = restingX(containerSize)
        gsap.set(track, { x: startX, y: 0 })
        const light = lightTrackRef.current
        if (light)
          gsap.set(light, { x: 0, y: 0 })

        const centerOfTargetItem = resolvedTargetIndex * itemFullSize + actualItemSize / 2
        // 近失偏移：邻格有更高稀有度时微偏过去，否则随机小抖动
        const nearMissBias = getLoopBoxNearMissBias(displayItemsRef.current, resolvedTargetIndex)
        const jitter = nearMissBias === 0
          ? (Math.random() * 0.8 - 0.4) * actualItemSize
          : nearMissBias * (0.18 + Math.random() * 0.22) * actualItemSize
        const distanceToMove = -(centerOfTargetItem - containerSize / 2 + jitter)
        const spinDuration = resolvedDuration

        let lastPassedStepIndex = -1
        const motion = { x: startX }
        motionTweenRef.current?.kill()
        motionTweenRef.current = gsap.to(motion, {
          x: distanceToMove,
          duration: spinDuration,
          ease: 'power3.out',
          onUpdate() {
            gsap.set(track, { x: motion.x, force3D: true })
            if (light)
              gsap.set(light, { x: (motion.x - startX) * 2.2, force3D: true })
            if (!propsRef.current.enableSound)
              return
            const passedStepIndex = Math.floor(Math.abs(motion.x - startX) / (itemFullSize / 2))
            if (passedStepIndex !== lastPassedStepIndex && playGlobalTickSound())
              lastPassedStepIndex = passedStepIndex
          },
          onComplete() {
            isSpinningRef.current = false
            tweenStartedRef.current = false
            if (propsRef.current.enableSound)
              stopGlobalTickSound()
            propsRef.current.onFinish?.()
          },
        })
      }, 50)
    }, [actualItemSize, itemFullSize, prepareList, resolvedDuration, resolvedTargetIndex, restingX])

    const reset = useCallback(() => {
      isSpinningRef.current = false
      tweenStartedRef.current = false
      roundLockedRef.current = false
      targetPlacedRef.current = false
      motionTweenRef.current?.kill()
      motionTweenRef.current = null
      stopGlobalTickSound()
      const track = trackRef.current
      const light = lightTrackRef.current
      if (track)
        gsap.killTweensOf(track)
      if (light) {
        gsap.killTweensOf(light)
        gsap.set(light, { x: 0, y: 0 })
      }
      prepareList(!!propsRef.current.targetItem)
      window.setTimeout(initPosition, 50)
    }, [initPosition, prepareList])

    useImperativeHandle(ref, () => ({ spin, reset }), [spin, reset])

    useEffect(() => {
      prepareList(!!targetItem)
      const raf = window.requestAnimationFrame(() => {
        initPosition()
        const container = containerRef.current
        if (container && typeof ResizeObserver !== 'undefined') {
          resizeObserverRef.current = new ResizeObserver(() => {
            if (!isSpinningRef.current && !roundLockedRef.current)
              initPosition()
          })
          resizeObserverRef.current.observe(container)
        }
      })
      return () => {
        window.cancelAnimationFrame(raf)
        motionTweenRef.current?.kill()
        stopTenCover()
        resizeObserverRef.current?.disconnect()
        const track = trackRef.current
        const light = lightTrackRef.current
        if (track)
          gsap.killTweensOf(track)
        if (light)
          gsap.killTweensOf(light)
      }
      // 仅挂载时初始化
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    useEffect(() => {
      if (!roundLockedRef.current && displayItems.length === 0)
        prepareList(false)
    }, [items, displayItems.length, prepareList])

    useEffect(() => {
      if (drawCount < 10)
        return
      if (isTenTransitioning) {
        const id = window.requestAnimationFrame(() => playTenCover())
        return () => window.cancelAnimationFrame(id)
      }
      stopTenCover()
    }, [drawCount, isTenTransitioning, playTenCover, stopTenCover])

    const coverSrc = loopboxAsset('loopbox-ten-transition-static.png')
    const coverLeftImageStyle: CSSProperties = {
      backgroundImage: `url('${coverSrc}')`,
      backgroundSize: '100% 100%',
      backgroundRepeat: 'no-repeat',
      backgroundPosition: 'left center',
    }
    const coverRightImageStyle: CSSProperties = {
      backgroundImage: `url('${coverSrc}')`,
      backgroundSize: '100% 100%',
      backgroundRepeat: 'no-repeat',
      backgroundPosition: 'right center',
    }

    const itemStyle: CSSProperties = {
      width: `${actualItemSize}px`,
      height: `${actualItemSize}px`,
      marginRight: `${gap}px`,
    }

    // CustomLevel：CASING 走 BOUNDLESS 主题；KING/BOUNDLESS/STAGES/LIMITED 原样
    const levelMode: BoxMode = mode === 'CASING' ? 'BOUNDLESS' : mode
    const useCustomLevel =
      mode === 'BOUNDLESS' || mode === 'STAGES' || mode === 'CASING' || mode === 'LIMITED' || mode === 'KING'

    return (
      <div className={`relative z-[1] size-full bg-transparent ${className ?? ''}`}>
        <div ref={shellRef} className="relative size-full overflow-hidden" style={{ borderRadius: r(12) }}>
          {drawCount === 1 && (
            <div
              className="pointer-events-none absolute inset-0 z-0 overflow-hidden opacity-80"
              style={{ mixBlendMode: 'screen' }}
            >
              <div
                ref={lightTrackRef}
                className="pointer-events-none absolute bottom-0 left-0 top-0"
                style={{
                  width: '50000px',
                  height: '100%',
                  backgroundImage: `url('${loopboxAsset('loopbox-one-container-light.png')}')`,
                  backgroundRepeat: 'repeat-x',
                  backgroundSize: 'auto 100%',
                }}
              />
            </div>
          )}

          <div
            ref={containerRef}
            className={`pointer-events-none relative z-[1] flex h-full w-full items-center justify-center overflow-hidden ${hideReel ? 'opacity-0' : ''}`}
          >
            <div
              className="absolute top-1/2 flex items-center overflow-hidden"
              style={{ left: r(4), right: r(4), transform: 'translateY(-50%)' }}
            >
              <div ref={trackRef} className="flex items-center">
                {displayItems.map((item, idx) => (
                  <div key={idx} className="relative shrink-0" style={itemStyle}>
                    <div
                      className="relative flex h-full w-full items-center justify-center overflow-hidden border border-[#E9E9E9]"
                      style={{ background: cardGradient(item), borderRadius: r(10) }}
                    >
                      {Number(item.level) >= 5 && (
                        <div
                          className="pointer-events-none absolute z-20"
                          style={{ left: r(4), top: r(4) }}
                        >
                          {useCustomLevel ? (
                            <CustomLevel mode={levelMode} level={item.level} size="20rpx" />
                          ) : (
                            <span className="font-bold text-white" style={{ fontSize: '10px' }}>
                              {item.level_name}
                            </span>
                          )}
                        </div>
                      )}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        className="z-10"
                        src={item.cover_pic}
                        alt=""
                        style={{ height: '85%', width: '85%', objectFit: 'contain' }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {drawCount >= 10 && isTenTransitioning && (
            <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
              <div className="ten-cover-wrap absolute inset-0">
                <div
                  className="ten-cover-left absolute inset-y-0 left-0 w-1/2 overflow-hidden"
                  style={{ transform: 'translate3d(-100%, 0, 0)' }}
                >
                  <div className="absolute left-0 top-0 h-full w-[200%]" style={coverLeftImageStyle} />
                </div>
                <div
                  className="ten-cover-right absolute inset-y-0 right-0 w-1/2 overflow-hidden"
                  style={{ transform: 'translate3d(100%, 0, 0)' }}
                >
                  <div className="absolute right-0 top-0 h-full w-[200%]" style={coverRightImageStyle} />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    )
  },
)

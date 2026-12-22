'use client'

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'

const ANIMATION_FRAME_COUNT = 48 // 00000.webp … 00047.webp
const FPS = 60

export type DicePlayerHandle = {
  play: (overridePoints?: number) => void
  stop: () => void
}

type DicePlayerProps = {
  points: number // 1–6
  onComplete?: () => void
}

let isPreloaded = false
let preloadPromise: Promise<void> | null = null

function frameSrc(frame: number, points: number) {
  if (frame < ANIMATION_FRAME_COUNT) {
    const frameStr = String(frame).padStart(5, '0')
    return `/static/dice/animation/${frameStr}.webp`
  }
  return `/static/dice/${points}.webp`
}

function preloadImages(): Promise<void> {
  if (isPreloaded) return Promise.resolve()
  if (preloadPromise) return preloadPromise

  const images: string[] = []
  for (let i = 0; i < ANIMATION_FRAME_COUNT; i++) {
    images.push(`/static/dice/animation/${String(i).padStart(5, '0')}.webp`)
  }
  for (let i = 1; i <= 6; i++) {
    images.push(`/static/dice/${i}.webp`)
  }

  preloadPromise = new Promise((resolve) => {
    if (!images.length) {
      isPreloaded = true
      resolve()
      return
    }
    let loaded = 0
    const done = () => {
      loaded++
      if (loaded >= images.length) {
        isPreloaded = true
        resolve()
      }
    }
    images.forEach((src) => {
      const img = new Image()
      img.onload = done
      img.onerror = done
      img.src = src
    })
  })
  return preloadPromise
}

export const DicePlayer = forwardRef<DicePlayerHandle, DicePlayerProps>(
  function DicePlayer({ points, onComplete }, ref) {
    const [currentFrame, setCurrentFrame] = useState(0)
    const [isEndingAnimation, setIsEndingAnimation] = useState(false)
    const rafIdRef = useRef<number | null>(null)
    const lastTimeRef = useRef(0)
    const frameRef = useRef(0)
    const playingRef = useRef(false)
    const endingRef = useRef(false)
    const onCompleteRef = useRef(onComplete)
    onCompleteRef.current = onComplete
    const pointsRef = useRef(points)
    pointsRef.current = points

    function stop() {
      playingRef.current = false
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current)
        rafIdRef.current = null
      }
    }

    function finishComplete() {
      if (!endingRef.current && !playingRef.current) return
      endingRef.current = false
      setIsEndingAnimation(false)
      stop()
      onCompleteRef.current?.()
    }

    function play(overridePoints?: number) {
      if (overridePoints != null) {
        // 同帧 play 时 props 可能还没 flush，允许直接覆盖点数
        pointsRef.current = Math.min(6, Math.max(1, overridePoints || 1))
      }
      stop()
      playingRef.current = true
      endingRef.current = false
      setIsEndingAnimation(false)
      frameRef.current = 0
      setCurrentFrame(0)

      const totalFrames = ANIMATION_FRAME_COUNT + 1
      const interval = 1000 / FPS
      lastTimeRef.current = Date.now()

      const animate = () => {
        if (!playingRef.current) return
        const now = Date.now()
        const elapsed = now - lastTimeRef.current
        if (elapsed >= interval) {
          if (frameRef.current >= totalFrames - 1) {
            if (rafIdRef.current !== null) {
              cancelAnimationFrame(rafIdRef.current)
              rafIdRef.current = null
            }
            endingRef.current = true
            setIsEndingAnimation(true)
            return
          }
          frameRef.current += 1
          setCurrentFrame(frameRef.current)
          lastTimeRef.current = now - (elapsed % interval)
        }
        rafIdRef.current = requestAnimationFrame(animate)
      }
      rafIdRef.current = requestAnimationFrame(animate)
    }

    useImperativeHandle(ref, () => ({ play, stop }), [])

    useEffect(() => {
      const t = window.setTimeout(() => {
        void preloadImages()
      }, 1000)
      return () => {
        window.clearTimeout(t)
        stop()
      }
    }, [])

    // 结束缩放动画兜底
    useEffect(() => {
      if (!isEndingAnimation) return
      const t = window.setTimeout(finishComplete, 700)
      return () => window.clearTimeout(t)
    }, [isEndingAnimation])

    function handleImageError() {
      if (playingRef.current) {
        stop()
        onCompleteRef.current?.()
      }
    }

    const safePoints = Math.min(6, Math.max(1, pointsRef.current || 1))
    const src = frameSrc(currentFrame, safePoints)

    return (
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          pointerEvents: 'none',
        }}
      >
        <style>{`
          @keyframes hx-dice-end {
            0% { transform: scale(1); }
            40% { transform: scale(1.4) rotate(-5deg); }
            60% { transform: scale(1.4) rotate(5deg); }
            80% { transform: scale(1.2) rotate(-3deg); }
            100% { transform: scale(1) rotate(0); }
          }
        `}</style>
        <img
          src={src}
          alt=""
          draggable={false}
          onError={handleImageError}
          onAnimationEnd={finishComplete}
          style={{
            width: '100%',
            height: '100%',
            display: 'block',
            objectFit: 'contain',
            willChange: 'transform',
            transform: 'translateZ(0)',
            backfaceVisibility: 'hidden',
            animation: isEndingAnimation
              ? 'hx-dice-end 0.4s ease-out 0.3s forwards'
              : undefined,
          }}
        />
      </div>
    )
  },
)

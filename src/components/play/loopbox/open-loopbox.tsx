'use client'

import type { CSSProperties } from 'react'
import type { BoxMode } from '@/types/home'
import type { PoolItem } from './loop-box-weighted-pool'
import type { OpenLoopboxTrackHandle } from './open-loopbox-track'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import gsap from 'gsap'
import { getLevelConfig } from '@/config/level'
import {
  loopboxAsset,
  playGlobalBgmSound,
  playGlobalStopSound,
  playGlobalTickSound,
  playGlobalTransitionSound,
  preloadAndUnlockAudio,
  preloadLoopboxShells,
  stopGlobalBgmSound,
  stopGlobalTickSound,
} from './loop-box-audio'
import { OpenLoopboxTrack } from './open-loopbox-track'

const r = (n: number) => `calc(${n} * var(--rpx))`

export type LoopboxLevelPrizeGroup = {
  level_key?: number
  level?: number
  level_name?: string
  prize_list?: Array<{
    goods_id?: number
    name?: string
    cover_pic?: string
    level?: number
    level_name?: string
  }>
}

type OpenLoopboxPrize = {
  list: Array<{
    name: string
    cover_pic: string
    level: number
    level_name: string
    goods_id?: number
    boundless_prize_id?: number
  }>
  first?: { level?: number, animation_url?: string }
}

type OpenLoopboxProps = {
  open: boolean
  prize: OpenLoopboxPrize
  levelPrizeList: LoopboxLevelPrizeGroup[]
  mode?: 'BOUNDLESS' | 'KING' | 'CASING' | 'STAGES' | 'LIMITED'
  onComplete: () => void
}

const APPEAR_FADE_DURATION = 0.2

// 与轨道内转场时长一致：错开 0.14s，合拢 0.55s，盖住停留 0.9s，下移 0.55s
const TEN_COVER_STAGGER = 0.14
const TEN_COVER_REVEAL = 0.55
const TEN_COVER_HOLD = 0.9
const TEN_COVER_EXIT = 0.55
const tenCoverReadyAt = ((5 - 1) * TEN_COVER_STAGGER + TEN_COVER_REVEAL) * 1000
const tenCoverExitAt = (TEN_COVER_REVEAL + TEN_COVER_HOLD) * 1000
// 五条都盖住之后、第一条开始移走之前，换上后 5 抽
const tenCoverSwitchAt = Math.round(tenCoverReadyAt + (tenCoverExitAt - tenCoverReadyAt) * 0.45)
const tenCoverDoneAt = Math.round(((5 - 1) * TEN_COVER_STAGGER + TEN_COVER_REVEAL + TEN_COVER_HOLD + TEN_COVER_EXIT) * 1000) + 40

function toCard(
  raw: {
    goods_id?: number
    boundless_prize_id?: number
    name?: string
    cover_pic?: string
    level?: number
    level_name?: string
  },
  level: number,
  levelName: string | undefined,
  index: number,
  mode: BoxMode,
): PoolItem {
  const config = getLevelConfig(mode, level)
  return {
    id: String(raw?.goods_id ?? raw?.boundless_prize_id ?? `${level}-${index}-${raw?.name || ''}`),
    name: raw?.name || '',
    cover_pic: raw?.cover_pic || '',
    level: Number(level) || 1,
    level_name: levelName || raw?.level_name || config?.name || '',
    theme: config?.theme || '#666666',
  }
}

function waitFrames(count: number) {
  return new Promise<void>((resolve) => {
    const step = (left: number) => {
      if (left <= 0) {
        resolve()
        return
      }
      window.requestAnimationFrame(() => step(left - 1))
    }
    step(count)
  })
}

export function OpenLoopbox({
  open,
  prize,
  levelPrizeList,
  mode = 'KING',
  onComplete,
}: OpenLoopboxProps) {
  const boxMode = mode as BoxMode
  const machineRef = useRef<HTMLDivElement>(null)
  const trackRefsGroup0 = useRef<(OpenLoopboxTrackHandle | null)[]>([])
  const trackRefsGroup1 = useRef<(OpenLoopboxTrackHandle | null)[]>([])
  const timeoutsRef = useRef<number[]>([])
  const shakeTweenRef = useRef<gsap.core.Tween | null>(null)
  const showTokenRef = useRef(0)
  const hasSkippedRef = useRef(false)
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  const [tenStage, setTenStage] = useState<'before' | 'after'>('before')
  const [isTenTransitioning, setIsTenTransitioning] = useState(false)
  const [transitionPlayId, setTransitionPlayId] = useState(0)
  const [hasSkipped, setHasSkipped] = useState(false)
  // 十连后 5 条轨道：前 5 条停稳后再挂，避免开场同时创建 10 条
  const [showAfterGroup, setShowAfterGroup] = useState(false)
  // 壳子图和布局完成后再淡入，避免和滚动叠在一起
  const [shellVisible, setShellVisible] = useState(false)
  const [roundPool, setRoundPool] = useState<PoolItem[]>([])
  const [roundTargets, setRoundTargets] = useState<PoolItem[]>([])
  const roundPoolRef = useRef<PoolItem[]>([])
  const roundTargetsRef = useRef<PoolItem[]>([])

  const tenStageRef = useRef(tenStage)
  tenStageRef.current = tenStage

  const scheduleTimeout = useCallback((cb: () => void, delay: number) => {
    const id = window.setTimeout(() => {
      const index = timeoutsRef.current.indexOf(id)
      if (index >= 0)
        timeoutsRef.current.splice(index, 1)
      cb()
    }, delay)
    timeoutsRef.current.push(id)
  }, [])

  const clearAllTimeouts = useCallback(() => {
    timeoutsRef.current.forEach(id => window.clearTimeout(id))
    timeoutsRef.current.length = 0
  }, [])

  // 与大奖视频一致：本套配置了动画，且该奖等级达到 first.level
  const isBigLevel = useCallback((level: number) => {
    const first = prize?.first
    if (!first?.animation_url)
      return false
    return Number(level) >= Number(first.level)
  }, [prize?.first])

  const poolItems = useMemo<PoolItem[]>(() => {
    const list: PoolItem[] = []
    let index = 0
    for (const group of levelPrizeList || []) {
      const level = Number(group.level_key || group.level)
      const prizes = Array.isArray(group.prize_list) ? group.prize_list : []
      for (const item of prizes)
        list.push(toCard(item, level, group.level_name, index++, boxMode))
    }
    return list
  }, [boxMode, levelPrizeList])

  const targets = useMemo<PoolItem[]>(() => {
    return (prize?.list || []).map((item, index) =>
      toCard(item, item.level, item.level_name, index, boxMode),
    )
  }, [boxMode, prize?.list])

  const lockRound = useCallback(() => {
    if (roundTargetsRef.current.length || !targets.length)
      return
    const lockedPool = poolItems.map(item => ({ ...item }))
    const lockedTargets = targets.map(item => ({ ...item }))
    roundPoolRef.current = lockedPool
    roundTargetsRef.current = lockedTargets
    setRoundPool(lockedPool)
    setRoundTargets(lockedTargets)
  }, [poolItems, targets])

  const clearRound = useCallback(() => {
    roundPoolRef.current = []
    roundTargetsRef.current = []
    setRoundPool([])
    setRoundTargets([])
  }, [])

  const activePool = roundPool.length ? roundPool : poolItems
  const activeTargets = roundTargets.length ? roundTargets : targets
  const activeTargetsRef = useRef(activeTargets)
  activeTargetsRef.current = activeTargets

  const drawCount = Math.max(1, activeTargets.length)
  const isTenDraw = drawCount >= 10
  const targetsGroup0 = isTenDraw ? activeTargets.slice(0, 5) : activeTargets
  const targetsGroup1 = isTenDraw ? activeTargets.slice(5, 10) : []
  const targetsGroup0Ref = useRef(targetsGroup0)
  targetsGroup0Ref.current = targetsGroup0
  const targetsGroup1Ref = useRef(targetsGroup1)
  targetsGroup1Ref.current = targetsGroup1
  const itemSize = isTenDraw ? 42 : drawCount >= 3 ? 56 : 90
  const gap = isTenDraw ? 6 : 8

  const layout = useMemo(() => {
    if (isTenDraw) {
      return {
        key: 'ten' as const,
        shellHeight: r(1228),
        contentMarginBottom: r(40),
        machineHeight: r(1128),
        machinePaddingTop: undefined as string | undefined,
        trackGap: '6px',
        bottomBg: 'loopbox-ten-bg.png',
        containerBg: 'loopbox-ten-container-bg.png',
        containerLid: 'loopbox-ten-container-lid.png',
        aspectStyle: { top: r(224), width: r(580), aspectRatio: '750 / 924' } as CSSProperties,
      }
    }
    if (drawCount === 3) {
      return {
        key: 'three' as const,
        shellHeight: r(1085),
        contentMarginBottom: r(200),
        machineHeight: r(897),
        machinePaddingTop: r(20),
        trackGap: r(16),
        bottomBg: 'loopbox-one&three-bg.png',
        containerBg: 'loopbox-three-container-bg.png',
        containerLid: 'loopbox-three-container-lid.png',
        aspectStyle: { top: r(210), width: r(600), aspectRatio: '750 / 626' } as CSSProperties,
      }
    }
    return {
      key: 'one' as const,
      shellHeight: r(1085),
      contentMarginBottom: r(260),
      machineHeight: r(746),
      machinePaddingTop: undefined as string | undefined,
      trackGap: '',
      bottomBg: 'loopbox-one&three-bg.png',
      containerBg: 'loopbox-one-container-bg.png',
      containerLid: 'loopbox-one-container-lid.png',
      aspectStyle: { top: r(210), width: r(650), aspectRatio: '750 / 370' } as CSSProperties,
    }
  }, [drawCount, isTenDraw])

  const stopMachineShake = useCallback((settle = true) => {
    shakeTweenRef.current?.kill()
    shakeTweenRef.current = null
    const machine = machineRef.current
    if (!machine)
      return
    if (!settle) {
      gsap.set(machine, { x: 0, y: 0, rotation: 0 })
      return
    }
    gsap.to(machine, { x: 0, y: 0, rotation: 0, duration: 0.22, ease: 'power2.out', overwrite: 'auto' })
  }, [])

  // 滚动越快抖动越大，随着轨道减速逐渐稳住
  const startMachineShake = useCallback(() => {
    const machine = machineRef.current
    if (!machine)
      return
    shakeTweenRef.current?.kill()
    const motion = { p: 0 }
    shakeTweenRef.current = gsap.to(motion, {
      p: 1,
      duration: 5.6,
      ease: 'none',
      onUpdate() {
        const amp = 1.5 * (1 - motion.p) ** 1.55
        if (amp < 0.12) {
          gsap.set(machine, { x: 0, y: 0, rotation: 0 })
          return
        }
        gsap.set(machine, {
          x: (Math.random() - 0.5) * 2 * amp,
          y: (Math.random() - 0.5) * amp,
          rotation: (Math.random() - 0.5) * amp * 0.08,
          force3D: true,
        })
      },
    })
  }, [])

  const spinGroup = useCallback((group: '0' | '1') => {
    const refs = group === '0' ? trackRefsGroup0.current : trackRefsGroup1.current
    const list = group === '0' ? targetsGroup0Ref.current : targetsGroup1Ref.current
    refs.forEach((track, index) => {
      if (list[index])
        track?.spin()
    })
    startMachineShake()
  }, [startMachineShake])

  // 整轮只播一次：有任一大奖用 result，否则 ordinary。十连前 5 抽结束不播
  const playRoundStopSound = useCallback(() => {
    playGlobalStopSound(activeTargetsRef.current.some(item => isBigLevel(item.level)))
  }, [isBigLevel])

  const finishAll = useCallback(() => {
    if (hasSkippedRef.current)
      return
    stopMachineShake()
    stopGlobalTickSound()
    stopGlobalBgmSound()
    onCompleteRef.current()
  }, [stopMachineShake])

  const handleGroup0Finish = useCallback(() => {
    if (hasSkippedRef.current)
      return
    stopMachineShake()
    if (drawCount >= 10 && tenStageRef.current === 'before') {
      setShowAfterGroup(true)
      scheduleTimeout(() => {
        if (hasSkippedRef.current)
          return
        setIsTenTransitioning(true)
        setTransitionPlayId(id => id + 1)
        playGlobalTransitionSound()
        scheduleTimeout(() => {
          if (hasSkippedRef.current)
            return
          setTenStage('after')
        }, tenCoverSwitchAt)
        scheduleTimeout(() => {
          if (hasSkippedRef.current)
            return
          setIsTenTransitioning(false)
          scheduleTimeout(() => {
            if (hasSkippedRef.current)
              return
            playGlobalTickSound(true)
            spinGroup('1')
          }, 80)
        }, tenCoverDoneAt)
      }, 300)
      return
    }
    playRoundStopSound()
    finishAll()
  }, [drawCount, finishAll, playRoundStopSound, scheduleTimeout, spinGroup, stopMachineShake])

  const onGroup0Finish = useCallback((index: number) => {
    if (index === targetsGroup0Ref.current.length - 1)
      handleGroup0Finish()
  }, [handleGroup0Finish])

  const onGroup1Finish = useCallback((index: number) => {
    if (index !== targetsGroup1Ref.current.length - 1)
      return
    playRoundStopSound()
    finishAll()
  }, [finishAll, playRoundStopSound])

  const handleSkip = useCallback(() => {
    if (hasSkippedRef.current)
      return
    hasSkippedRef.current = true
    setHasSkipped(true)
    stopGlobalTickSound()
    stopGlobalBgmSound()
    stopMachineShake(false)
    clearAllTimeouts()
    trackRefsGroup0.current.forEach(track => track?.reset())
    trackRefsGroup1.current.forEach(track => track?.reset())
    onCompleteRef.current()
  }, [clearAllTimeouts, stopMachineShake])

  const shellFilesForCurrentLayout = useCallback(() => {
    return [
      layout.bottomBg,
      layout.containerBg,
      layout.containerLid,
      'loopbox-title.png',
      'loopbox-num-bg.png',
      'loopbox-text.webp',
      'skip.png',
      'loopbox-one-container-light.png',
    ]
  }, [layout.bottomBg, layout.containerBg, layout.containerLid])

  const startShow = useCallback(() => {
    const token = ++showTokenRef.current
    setTenStage('before')
    setIsTenTransitioning(false)
    setShowAfterGroup(false)
    setShellVisible(false)
    trackRefsGroup1.current = []
    hasSkippedRef.current = false
    setHasSkipped(false)
    const alive = () => token === showTokenRef.current && !hasSkippedRef.current
    void (async () => {
      await waitFrames(1)
      if (!alive())
        return
      await Promise.race([
        preloadLoopboxShells(shellFilesForCurrentLayout()),
        new Promise<void>(resolve => window.setTimeout(resolve, 400)),
      ])
      if (!alive())
        return
      await waitFrames(2)
      if (!alive())
        return
      setShellVisible(true)
      playGlobalBgmSound()
      scheduleTimeout(() => {
        if (!alive())
          return
        playGlobalTickSound(true)
        spinGroup('0')
      }, APPEAR_FADE_DURATION * 1000)
    })()
  }, [scheduleTimeout, shellFilesForCurrentLayout, spinGroup])

  useEffect(() => {
    preloadAndUnlockAudio()
    preloadLoopboxShells()
  }, [])

  useEffect(() => {
    if (open) {
      lockRound() // 同步快照本轮奖池，再开壳淡入
      startShow()
    }
    else {
      showTokenRef.current += 1
      setShowAfterGroup(false)
      setShellVisible(false)
      clearAllTimeouts()
      stopGlobalTickSound()
      stopGlobalBgmSound()
      stopMachineShake(false)
      clearRound()
    }
    // open 切换时驱动整场动画；pool/targets 由 lockRound 快照
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    return () => {
      showTokenRef.current += 1
      clearAllTimeouts()
      stopMachineShake(false)
      stopGlobalTickSound()
      stopGlobalBgmSound()
    }
  }, [clearAllTimeouts, stopMachineShake])

  const trackGroupClass = (stage: 'single' | 'before' | 'after') => {
    if (stage === 'single')
      return 'relative z-10 w-full'
    // 图还盖着时，前 5 条留在最上面，只留转场图；后 5 条已经换到下面
    if (stage === 'before' && isTenTransitioning && tenStage === 'after')
      return 'pointer-events-none absolute inset-0 z-20 size-full opacity-100'
    const active = stage === 'before' ? tenStage === 'before' : tenStage === 'after'
    return active
      ? 'relative z-10 size-full opacity-100'
      : 'pointer-events-none absolute inset-0 z-0 size-full opacity-0'
  }

  const trackGroups = useMemo(() => {
    const groups: Array<{
      key: '0' | '1'
      targets: PoolItem[]
      stage: 'single' | 'before' | 'after'
      onFinish: (index: number) => void
    }> = [{
      key: '0',
      targets: targetsGroup0,
      stage: isTenDraw ? 'before' : 'single',
      onFinish: onGroup0Finish,
    }]
    if (isTenDraw && showAfterGroup) {
      groups.push({
        key: '1',
        targets: targetsGroup1,
        stage: 'after',
        onFinish: onGroup1Finish,
      })
    }
    return groups
  }, [isTenDraw, onGroup0Finish, onGroup1Finish, showAfterGroup, targetsGroup0, targetsGroup1])

  const counterText = isTenDraw
    ? (tenStage === 'before' ? 5 : 10)
    : drawCount

  if (!open)
    return null

  return (
    <div
      className="fixed inset-0 z-[999] flex flex-col justify-end overflow-hidden bg-transparent"
      style={{
        opacity: shellVisible ? 1 : 0,
        transition: 'opacity 0.2s ease-out',
        // 保证 rpx 在 fixed 层可用
        ['--rpx' as string]: 'calc(100vw / 750)',
      }}
    >
      <div className="relative flex w-full flex-col justify-end" style={{ height: layout.shellHeight }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="pointer-events-none absolute bottom-0 left-0 h-full w-full"
          src={loopboxAsset(layout.bottomBg)}
          alt=""
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="pointer-events-none absolute left-0"
          src={loopboxAsset('loopbox-title.png')}
          alt=""
          style={{
            top: isTenDraw ? r(-20) : r(-80),
            height: r(80),
            width: r(308),
          }}
        />

        {/* 抽赏数 */}
        <div
          className="absolute"
          style={{ right: r(-20), top: 0, height: r(130), width: r(240) }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="pointer-events-none size-full" src={loopboxAsset('loopbox-num-bg.png')} alt="" />
          <div
            className="absolute inset-0 z-[1] flex items-center justify-center"
            style={{ paddingRight: r(48), perspective: r(240) }}
          >
            <div
              className="flex items-baseline leading-none"
              style={{
                transform: 'rotateX(18deg) rotateY(-26deg) rotateZ(-8deg)',
                transformOrigin: 'center center',
              }}
            >
              <div
                className="font-[PingFang] font-black text-[#111]"
                style={{ fontSize: r(58) }}
              >
                {counterText}
              </div>
              <div
                className="font-[PingFang] font-black text-[#FF4D9A]"
                style={{ fontSize: r(36) }}
              >
                /
              </div>
              <div
                className="font-[PingFang] font-black text-[#111]"
                style={{ fontSize: r(36) }}
              >
                {drawCount}
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 w-full" style={{ marginBottom: layout.contentMarginBottom }}>
          <div
            ref={machineRef}
            className="relative box-border flex w-full flex-col items-center justify-center"
            style={{
              height: layout.machineHeight,
              paddingTop: layout.machinePaddingTop,
            }}
          >
            <div className="pointer-events-none absolute z-0" style={layout.aspectStyle}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="size-full object-cover" src={loopboxAsset(layout.containerBg)} alt="" />
            </div>

            <div className="absolute z-10" style={layout.aspectStyle}>
              <div className="relative flex size-full flex-col items-center">
                {trackGroups.map(group => (
                  <div
                    key={group.key}
                    className={`flex size-full flex-col ${trackGroupClass(group.stage)}`}
                    style={layout.trackGap ? { gap: layout.trackGap } : undefined}
                  >
                    {group.targets.map((target, index) => (
                      <OpenLoopboxTrack
                        key={`${group.key}-${target.id}-${index}`}
                        ref={(el) => {
                          const bucket = group.key === '0' ? trackRefsGroup0 : trackRefsGroup1
                          bucket.current[index] = el
                        }}
                        className="min-h-0 w-full flex-1"
                        items={activePool}
                        targetItem={target}
                        drawCount={drawCount}
                        trackIndex={index}
                        mode={boxMode}
                        itemSize={itemSize}
                        gap={gap}
                        enableSound={index === 0}
                        isTenTransitioning={isTenTransitioning && group.stage === 'before'}
                        hideReel={isTenTransitioning && tenStage === 'after' && group.stage === 'before'}
                        onFinish={() => group.onFinish(index)}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>

            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="pointer-events-none absolute inset-0 z-10 h-full w-full"
              src={loopboxAsset(layout.containerLid)}
              alt=""
            />

            {/* 机器动态文字 */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="pointer-events-none absolute left-1/2 z-10 -translate-x-1/2"
              src={loopboxAsset('loopbox-text.webp')}
              alt=""
              style={{ bottom: r(26), height: r(200), width: r(250) }}
            />
          </div>
        </div>

        {!hasSkipped && (
          <button
            type="button"
            className="absolute left-1/2 z-[130] -translate-x-1/2 active:scale-95"
            style={{ bottom: isTenDraw ? r(10) : '40px' }}
            onClick={handleSkip}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={loopboxAsset('skip.png')}
              alt="跳過"
              style={{ height: r(82), width: r(204) }}
            />
          </button>
        )}
      </div>

      {isTenDraw && isTenTransitioning && (
        <div className="pointer-events-none absolute inset-0 z-[124] bg-black/60" />
      )}
      {isTenDraw && isTenTransitioning && (
        <div className="pointer-events-none absolute inset-0 z-[125] flex items-center justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={transitionPlayId}
            className="h-full w-full object-contain"
            src={loopboxAsset('loopbox-ten-transition-ani.webp')}
            alt=""
          />
        </div>
      )}
    </div>
  )
}

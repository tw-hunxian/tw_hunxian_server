/** LoopBox 音效。素材在 /static/images/loopbox */

function asset(file: string) {
  return `/static/images/loopbox/${file}`
}

let globalAudioCtx: AudioContext | null = null
let globalGainNode: GainNode | null = null

let globalAudioBuffer: AudioBuffer | null = null
let rawAudioArrayBuffer: ArrayBuffer | null = null
let isPreloadingAudio = false

let globalTransitionBuffer: AudioBuffer | null = null
let rawTransitionArrayBuffer: ArrayBuffer | null = null
let isPreloadingTransition = false

let globalBgmBuffer: AudioBuffer | null = null
let rawBgmArrayBuffer: ArrayBuffer | null = null
let isPreloadingBgm = false

let globalResultBuffer: AudioBuffer | null = null
let rawResultArrayBuffer: ArrayBuffer | null = null
let isPreloadingResult = false

let globalOrdinaryBuffer: AudioBuffer | null = null
let rawOrdinaryArrayBuffer: ArrayBuffer | null = null
let isPreloadingOrdinary = false
let currentBgmSourceNode: AudioBufferSourceNode | null = null
let currentBgmAudioElement: HTMLAudioElement | null = null

const globalAudioPool: HTMLAudioElement[] = []
let activeTickSources: AudioBufferSourceNode[] = []
let globalPoolIndex = 0
let globalLastTickTime = 0

function getGlobalAudioContext(): AudioContext | null {
  if (typeof window === 'undefined')
    return null
  if (!globalAudioCtx || globalAudioCtx.state === 'closed') {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (AudioContextClass) {
      try {
        globalAudioCtx = new AudioContextClass()
        globalGainNode = globalAudioCtx.createGain()
        globalGainNode.gain.value = 0.35
        globalGainNode.connect(globalAudioCtx.destination)
      }
      catch {
        globalAudioCtx = null
        globalGainNode = null
      }
    }
  }
  if (globalAudioCtx && globalAudioCtx.state === 'suspended')
    void globalAudioCtx.resume()
  return globalAudioCtx
}

function safeDecodeAudioData(ctx: AudioContext, buffer: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    try {
      const res = ctx.decodeAudioData(buffer, decoded => resolve(decoded), err => reject(err))
      if (res && typeof (res as Promise<AudioBuffer>).then === 'function')
        (res as Promise<AudioBuffer>).then(resolve).catch(reject)
    }
    catch (e) {
      reject(e)
    }
  })
}

function loadBuffer(
  file: string,
  getRaw: () => ArrayBuffer | null,
  setRaw: (buf: ArrayBuffer) => void,
  getDecoded: () => AudioBuffer | null,
  setDecoded: (buf: AudioBuffer) => void,
  getLoading: () => boolean,
  setLoading: (v: boolean) => void,
) {
  const ctx = getGlobalAudioContext()
  if (getDecoded() || !ctx || getLoading())
    return
  const raw = getRaw()
  if (raw) {
    safeDecodeAudioData(ctx, raw.slice(0)).then(setDecoded).catch(() => {})
    return
  }
  setLoading(true)
  fetch(asset(file))
    .then(res => res.arrayBuffer())
    .then((buf) => {
      setRaw(buf)
      return ctx ? safeDecodeAudioData(ctx, buf.slice(0)) : null
    })
    .then((decoded) => {
      if (decoded)
        setDecoded(decoded)
    })
    .catch(() => {})
    .finally(() => setLoading(false))
}

export function preloadAndUnlockAudio() {
  if (typeof window === 'undefined')
    return
  const ctx = getGlobalAudioContext()
  if (ctx && ctx.state === 'suspended')
    void ctx.resume()

  loadBuffer(
    'single.mp3',
    () => rawAudioArrayBuffer,
    (buf) => { rawAudioArrayBuffer = buf },
    () => globalAudioBuffer,
    (buf) => { globalAudioBuffer = buf },
    () => isPreloadingAudio,
    (v) => { isPreloadingAudio = v },
  )
  loadBuffer(
    'transition.mp3',
    () => rawTransitionArrayBuffer,
    (buf) => { rawTransitionArrayBuffer = buf },
    () => globalTransitionBuffer,
    (buf) => { globalTransitionBuffer = buf },
    () => isPreloadingTransition,
    (v) => { isPreloadingTransition = v },
  )
  loadBuffer(
    'background.mp3',
    () => rawBgmArrayBuffer,
    (buf) => { rawBgmArrayBuffer = buf },
    () => globalBgmBuffer,
    (buf) => { globalBgmBuffer = buf },
    () => isPreloadingBgm,
    (v) => { isPreloadingBgm = v },
  )
  loadBuffer(
    'result.mp3',
    () => rawResultArrayBuffer,
    (buf) => { rawResultArrayBuffer = buf },
    () => globalResultBuffer,
    (buf) => { globalResultBuffer = buf },
    () => isPreloadingResult,
    (v) => { isPreloadingResult = v },
  )
  loadBuffer(
    'ordinary.mp3',
    () => rawOrdinaryArrayBuffer,
    (buf) => { rawOrdinaryArrayBuffer = buf },
    () => globalOrdinaryBuffer,
    (buf) => { globalOrdinaryBuffer = buf },
    () => isPreloadingOrdinary,
    (v) => { isPreloadingOrdinary = v },
  )

  if (globalAudioPool.length === 0) {
    for (let i = 0; i < 6; i += 1) {
      const audio = new Audio(asset('single.mp3'))
      audio.volume = 0.35
      audio.preload = 'auto'
      audio.load()
      globalAudioPool.push(audio)
    }
  }
}

const LOOPBOX_SHELL_FILES = [
  'loopbox-one&three-bg.png',
  'loopbox-one-container-bg.png',
  'loopbox-one-container-lid.png',
  'loopbox-one-container-light.png',
  'loopbox-three-container-bg.png',
  'loopbox-three-container-lid.png',
  'loopbox-ten-bg.png',
  'loopbox-ten-container-bg.png',
  'loopbox-ten-container-lid.png',
  'loopbox-title.png',
  'loopbox-num-bg.png',
  'loopbox-text.webp',
  'skip.png',
  'loopbox-ten-transition-static.png',
  'loopbox-ten-transition-ani.webp',
]

const preloadedShells = new Set<string>()

function loadShellImage(file: string) {
  return new Promise<void>((resolve) => {
    if (preloadedShells.has(file)) {
      resolve()
      return
    }
    const img = new Image()
    const done = (ok: boolean) => {
      if (ok)
        preloadedShells.add(file)
      resolve()
    }
    img.onload = () => done(true)
    img.onerror = () => done(false)
    img.src = asset(file)
    if (img.complete && img.naturalWidth > 0)
      done(true)
  })
}

/** 预加载机壳、标题、盖子等开场图。已解码过的会立刻完成 */
export function preloadLoopboxShells(files: string[] = LOOPBOX_SHELL_FILES) {
  if (typeof window === 'undefined')
    return Promise.resolve()
  return Promise.all(files.map(loadShellImage)).then(() => {})
}

if (typeof window !== 'undefined') {
  preloadAndUnlockAudio()
  preloadLoopboxShells()
  const handleUserGesture = () => preloadAndUnlockAudio()
  window.addEventListener('pointerdown', handleUserGesture, { passive: true })
  window.addEventListener('touchstart', handleUserGesture, { passive: true })
  window.addEventListener('click', handleUserGesture, { passive: true })
}

export function stopGlobalTickSound() {
  activeTickSources.forEach((source) => {
    try {
      source.stop()
      source.disconnect()
    }
    catch {}
  })
  activeTickSources = []
}

export function playGlobalTickSound(force = false): boolean {
  if (typeof window === 'undefined')
    return false
  const now = performance.now()
  if (!force && now - globalLastTickTime < 35)
    return false
  globalLastTickTime = now

  const ctx = getGlobalAudioContext()
  if (ctx && ctx.state === 'suspended')
    void ctx.resume()

  if (ctx && globalAudioBuffer) {
    try {
      const source = ctx.createBufferSource()
      source.buffer = globalAudioBuffer
      source.connect(globalGainNode || ctx.destination)
      source.start(0)
      activeTickSources.push(source)
      source.onended = () => {
        activeTickSources = activeTickSources.filter(s => s !== source)
      }
      return true
    }
    catch {}
  }

  if (globalAudioPool.length > 0) {
    const audio = globalAudioPool[globalPoolIndex]
    if (audio) {
      audio.currentTime = 0
      void audio.play().catch(() => {})
    }
    globalPoolIndex = (globalPoolIndex + 1) % globalAudioPool.length
    return true
  }
  return false
}

export function playGlobalTransitionSound() {
  const ctx = getGlobalAudioContext()
  if (ctx && ctx.state === 'suspended')
    void ctx.resume()
  if (ctx && globalTransitionBuffer) {
    try {
      const source = ctx.createBufferSource()
      source.buffer = globalTransitionBuffer
      const gainNode = ctx.createGain()
      gainNode.gain.value = 0.5
      source.connect(gainNode)
      gainNode.connect(ctx.destination)
      source.start(0)
      return
    }
    catch {}
  }
  try {
    const audio = new Audio(asset('transition.mp3'))
    audio.volume = 0.5
    void audio.play().catch(() => {})
  }
  catch {}
}

function playOneShot(buffer: AudioBuffer | null, file: string, volume: number) {
  const ctx = getGlobalAudioContext()
  if (ctx && ctx.state === 'suspended')
    void ctx.resume()
  if (ctx && buffer) {
    try {
      const source = ctx.createBufferSource()
      source.buffer = buffer
      const gainNode = ctx.createGain()
      gainNode.gain.value = volume
      source.connect(gainNode)
      gainNode.connect(ctx.destination)
      source.start(0)
      return
    }
    catch {}
  }
  try {
    const audio = new Audio(asset(file))
    audio.volume = volume
    void audio.play().catch(() => {})
  }
  catch {}
}

/** 轨道停稳：大奖 result.mp3，普通奖 ordinary.mp3 */
export function playGlobalStopSound(isBigPrize: boolean) {
  if (isBigPrize) {
    playOneShot(globalResultBuffer, 'result.mp3', 0.5)
    return
  }
  playOneShot(globalOrdinaryBuffer, 'ordinary.mp3', 0.35)
}

export function playGlobalBgmSound() {
  stopGlobalBgmSound()
  const ctx = getGlobalAudioContext()
  if (ctx && ctx.state === 'suspended')
    void ctx.resume()
  if (ctx && globalBgmBuffer) {
    try {
      const source = ctx.createBufferSource()
      source.buffer = globalBgmBuffer
      source.loop = true
      const gainNode = ctx.createGain()
      gainNode.gain.value = 0.35
      source.connect(gainNode)
      gainNode.connect(ctx.destination)
      source.start(0)
      currentBgmSourceNode = source
      return
    }
    catch {}
  }
  try {
    const audio = new Audio(asset('background.mp3'))
    audio.volume = 0.8
    audio.loop = true
    currentBgmAudioElement = audio
    void audio.play().catch(() => {})
  }
  catch {}
}

export function stopGlobalBgmSound() {
  if (currentBgmSourceNode) {
    try {
      currentBgmSourceNode.stop()
      currentBgmSourceNode.disconnect()
    }
    catch {}
    currentBgmSourceNode = null
  }
  if (currentBgmAudioElement) {
    try {
      currentBgmAudioElement.pause()
      currentBgmAudioElement.currentTime = 0
    }
    catch {}
    currentBgmAudioElement = null
  }
}

export function loopboxAsset(file: string) {
  return asset(file)
}

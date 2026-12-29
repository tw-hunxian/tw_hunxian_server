'use client'

import type { CSSProperties } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'
import { StagesRankFirstModal } from '@/components/stages/stages-rank-first-modal'
import { StagesRankModal } from '@/components/stages/stages-rank-modal'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`

// 对齐旧 custom-text-stroke：白字 + 2px 黑描边
function StrokeText({
  text,
  fontSize,
  fontWeight = 600,
  lineHeight = 1.2,
  style,
}: {
  text: string
  fontSize: string
  fontWeight?: number
  lineHeight?: number | string
  style?: CSSProperties
}) {
  const textStyle: CSSProperties = {
    fontFamily: 'OutfitMedium, PingFang TC, sans-serif',
    fontSize,
    fontWeight,
    lineHeight,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  }
  return (
    <span style={{ position: 'relative', display: 'inline-grid', maxWidth: '100%', ...style }}>
      <span
        aria-hidden
        style={{
          ...textStyle,
          gridArea: '1 / 1',
          color: 'transparent',
          WebkitTextStroke: '2px #000',
          paintOrder: 'stroke fill',
          pointerEvents: 'none',
        }}
      >
        {text}
      </span>
      <span style={{ ...textStyle, gridArea: '1 / 1', position: 'relative', zIndex: 1, color: '#fff' }}>
        {text}
      </span>
    </span>
  )
}

const DETAIL_BACK_KEY = 'hx:detail-back'

function handleDetailBack(router: { back: () => void, replace: (href: string) => void }) {
  if (sessionStorage.getItem(DETAIL_BACK_KEY) === '1') {
    sessionStorage.removeItem(DETAIL_BACK_KEY)
    router.back()
    return
  }
  router.replace('/')
}

type BarrierItem = {
  stages_barrier_id: number
  stages_id: number
  barrier_num: number
  ticket: number
  defender: { nickname?: string, avatar?: string, create_time?: string } | Record<string, never>
}

type BarrierListRes = {
  barrier_list: BarrierItem[]
  last_barrier_prize: Array<{ name: string, cover_pic: string }>
}

type RankPreviewItem = {
  uid: number
  finish_num: number
  nickname: string
  avatar: string
} | null

type RankingListRes = {
  ranking_id?: number
  ranking_list?: Array<{
    uid: number
    finish_num: number
    nickname: string
    avatar: string
  }>
}

const MAP_TOP = '/static/images/stages-map-6-new.png'
const MAP_LIST = [
  '/static/images/stages-map-1-new.png',
  '/static/images/stages-map-2-new.png',
  '/static/images/stages-map-3-new.png',
  '/static/images/stages-map-4-new.png',
  '/static/images/stages-map-5-new.png',
]

function getMapImg(item: BarrierItem, index: number) {
  if (index === 0) return MAP_TOP
  return MAP_LIST[(item.barrier_num - 1) % MAP_LIST.length]!
}

async function fetchApi<T>(path: string, withAuth = false): Promise<{ ok: boolean, data: T | null, msg: string }> {
  const headers: HeadersInit = {}
  if (withAuth) {
    const token = getStoredToken()
    if (token) headers.Authorization = `Bearer ${token}`
  }
  try {
    const res = await fetch(path, { headers, cache: 'no-store' })
    const json = (await res.json()) as ApiResult<T>
    if (json.code !== 0) return { ok: false, data: null, msg: json.msg || '請求失敗' }
    return { ok: true, data: json.data, msg: json.msg }
  }
  catch {
    return { ok: false, data: null, msg: '網絡異常' }
  }
}

function StagesMapInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const stagesId = Number(searchParams.get('box_id') || searchParams.get('stages_id') || 0)
  const reportHotRef = useRef(true)

  const [list, setList] = useState<BarrierItem[]>([]) // 展示用：reverse 后最终关在上
  const [listNormal, setListNormal] = useState<BarrierItem[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')
  const [toast, setToast] = useState('')
  const [isRank, setIsRank] = useState(false)
  const [rankingPreview, setRankingPreview] = useState<RankPreviewItem[]>([null, null, null])
  const [rankOpen, setRankOpen] = useState(false)
  const [firstOpen, setFirstOpen] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(''), 1800)
  }, [])

  const loadRankList = useCallback(async () => {
    if (stagesId < 1) return
    const res = await fetchApi<RankingListRes>(
      `/api/client/ranking/lists?master_id=${stagesId}&page_size=3&is_prev=0`,
      true,
    )
    // 旧版 isEmptyObj(result)：无当期活动时 data 为空对象
    const hasRank = !!(res.ok && res.data && res.data.ranking_id)
    setIsRank(hasRank)
    if (hasRank) {
      const rows = res.data?.ranking_list ?? []
      setRankingPreview(Array.from({ length: 3 }, (_, i) => rows[i] ?? null))
    }
    else {
      setRankingPreview([null, null, null])
    }
  }, [stagesId])

  const loadList = useCallback(async () => {
    if (stagesId < 1) {
      setErrorMsg('參數錯誤')
      setLoading(false)
      return
    }
    const reportQs = reportHotRef.current ? '&report_hot=1' : ''
    reportHotRef.current = false
    const res = await fetchApi<BarrierListRes>(
      `/api/client/stages/barrierList?stages_id=${stagesId}${reportQs}`,
      true,
    )
    if (!res.ok || !res.data) {
      setErrorMsg(res.msg || '加載失敗')
      setLoading(false)
      return
    }
    const normal = [...res.data.barrier_list]
    setListNormal(normal)
    setList([...normal].reverse())
    setLoading(false)

    // 滚到最近有票或第一关
    window.setTimeout(() => {
      const target = [...normal].reverse().find(i => i.ticket > 0) || normal[0]
      if (!target || !scrollRef.current) return
      const el = document.getElementById(`barrier-${target.barrier_num}`)
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 400)
  }, [stagesId])

  useEffect(() => {
    void loadList()
    void loadRankList()
  }, [loadList, loadRankList])

  function handleDetail(item: BarrierItem) {
    const barrierList = listNormal.map(b => ({
      barrier_num: b.barrier_num,
      stages_barrier_id: b.stages_barrier_id,
    }))
    const qs = new URLSearchParams({
      stages_barrier_id: String(item.stages_barrier_id),
      barrier_num: String(item.barrier_num),
      barrier_list: JSON.stringify(barrierList),
    })
    router.push(`/stages/detail?${qs.toString()}`)
  }

  // 对齐旧 flex-page：整页铺满；顶栏 fixed 盖在地图上，不挤占滚动高度
  const pageStyle: CSSProperties = {
    height: '100vh',
    overflow: 'hidden',
    backgroundImage: 'url(/static/images/stages-bg-new-new.png)',
    backgroundSize: '100% 100%',
    backgroundRepeat: 'no-repeat',
    position: 'relative',
  }

  if (loading) {
    return <div className="hx-shell" style={{ ...pageStyle, padding: 40, textAlign: 'center' }}>加載中…</div>
  }

  if (errorMsg) {
    return (
      <div className="hx-shell" style={{ ...pageStyle, padding: 40, textAlign: 'center' }}>
        <div style={{ marginBottom: 16 }}>{errorMsg}</div>
        <button type="button" onClick={() => handleDetailBack(router)}>返回</button>
      </div>
    )
  }

  const lastDefender = list[0]?.defender
  const hasDefender = lastDefender && 'nickname' in lastDefender && lastDefender.nickname

  return (
    <div className="hx-shell" style={pageStyle}>
      {/* 顶栏：对齐旧 fixed left-0 top-0 z-9；有排行时领奖台叠在地图上，不进文档流 */}
      <div style={{ position: 'fixed', left: 0, top: 0, zIndex: 9, width: '100%' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: r(20),
            padding: `${r(20)} ${r(30)} ${r(10)}`,
            boxSizing: 'border-box',
            position: 'relative',
          }}
        >
          <button
            type="button"
            onClick={() => handleDetailBack(router)}
            style={{
              appearance: 'none', border: 'none', background: 'transparent',
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(10), cursor: 'pointer',
            }}
          >
            <img src="/static/images/custom-back.png" alt="" style={{ width: r(60), height: r(60) }} />
            <span style={{ color: '#fff', fontWeight: 800, fontSize: r(22), WebkitTextStroke: '1px #000', paintOrder: 'stroke fill' }}>返回</span>
          </button>
          <div style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', fontSize: r(28), fontWeight: 600, color: '#000' }}>
            闖關賞
          </div>
          <div style={{ display: 'flex', gap: r(24) }}>
            <button
              type="button"
              onClick={() => showToast('規則說明尚未接入')}
              style={{
                appearance: 'none', border: 'none', background: 'transparent',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(10), cursor: 'pointer',
              }}
            >
              <img src="/static/images/custom-xy.png" alt="" style={{ width: r(60), height: r(60) }} />
              <span style={{ color: '#fff', fontWeight: 800, fontSize: r(22), WebkitTextStroke: '1px #000', paintOrder: 'stroke fill' }}>規則</span>
            </button>
            <button
              type="button"
              onClick={() => router.push('/bag')}
              style={{
                appearance: 'none', border: 'none', background: 'transparent',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(10), cursor: 'pointer',
              }}
            >
              <img src="/static/images/custom-bag.png" alt="" style={{ width: r(60), height: r(60) }} />
              <span style={{ color: '#fff', fontWeight: 800, fontSize: r(22), WebkitTextStroke: '1px #000', paintOrder: 'stroke fill' }}>賞袋</span>
            </button>
          </div>
        </div>

        {/* 顶部领奖台：有当期排行活动才显示 */}
        {isRank && (
          <button
            type="button"
            onClick={() => setRankOpen(true)}
            style={{
              appearance: 'none',
              border: 'none',
              backgroundColor: 'transparent',
              padding: 0,
              display: 'block',
              margin: '0 auto',
              position: 'relative',
              width: r(567),
              height: r(222),
              backgroundImage: 'url(/static/images/stages-r-bg.png)',
              backgroundSize: '100% 100%',
              backgroundRepeat: 'no-repeat',
              cursor: 'pointer',
            }}
          >
            {rankingPreview.map((item, index) => {
              const leftMap = [r(254), r(118), r(390)] as const
              const bottomMap = [r(12), r(13), r(14)] as const
              return (
                <div
                  key={index}
                  style={{
                    position: 'absolute',
                    top: r(36),
                    left: leftMap[index],
                    width: r(100),
                    height: r(120),
                  }}
                >
                  {item ? (
                    <div style={{ position: 'relative', width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      <div style={{ position: 'relative', width: r(50), height: r(50) }}>
                        <img
                          src={item.avatar || '/static/images/default-avatar.png'}
                          alt=""
                          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', borderRadius: r(8), objectFit: 'cover' }}
                        />
                        <img
                          src="/static/images/profile-border.png"
                          alt=""
                          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
                        />
                      </div>
                      <span
                        style={{
                          marginTop: r(6),
                          color: '#fff',
                          fontSize: r(18),
                          lineHeight: r(18),
                          fontWeight: 600,
                          WebkitTextStroke: '1px #000',
                          paintOrder: 'stroke fill',
                          maxWidth: '100%',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.nickname}
                      </span>
                      <span
                        style={{
                          position: 'absolute',
                          bottom: bottomMap[index],
                          left: '50%',
                          transform: 'translateX(-50%)',
                          paddingLeft: r(10),
                          color: '#fff',
                          fontSize: r(16),
                          lineHeight: r(16),
                          fontWeight: 600,
                          WebkitTextStroke: '1px #000',
                          paintOrder: 'stroke fill',
                        }}
                      >
                        {item.finish_num}
                      </span>
                    </div>
                  ) : (
                    <div
                      style={{
                        position: 'absolute',
                        left: '50%',
                        top: r(16),
                        width: '100%',
                        transform: 'translateX(-50%)',
                        textAlign: 'center',
                      }}
                    >
                      <span
                        style={{
                          color: '#fff',
                          fontSize: r(18),
                          lineHeight: r(18),
                          fontWeight: 600,
                          WebkitTextStroke: '1px #000',
                          paintOrder: 'stroke fill',
                        }}
                      >
                        虛位以待
                      </span>
                    </div>
                  )}
                </div>
              )
            })}
          </button>
        )}
      </div>

      {/* 左侧入口：有排行活动才显示榜一 + 排行榜 */}
      {isRank && (
        <div style={{ position: 'fixed', bottom: r(200), left: r(10), zIndex: 10, display: 'flex', flexDirection: 'column', gap: r(20) }}>
          <button
            type="button"
            onClick={() => setFirstOpen(true)}
            style={{ appearance: 'none', border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
          >
            <img src="/static/images/stages-first-icon.png" alt="榜一獎勵" style={{ width: r(130), height: r(130) }} />
          </button>
          <button
            type="button"
            onClick={() => setRankOpen(true)}
            style={{ appearance: 'none', border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
          >
            <img src="/static/images/stages-rank-icon.png" alt="排行榜" style={{ width: r(130), height: r(130) }} />
          </button>
        </div>
      )}

      {/* 关卡链：对齐旧 custom-go-top flex-1；顶留白恒为 400rpx（有无排行相同，顶栏 fixed 覆盖） */}
      <div
        ref={scrollRef}
        style={{ height: '100vh', overflowY: 'auto', boxSizing: 'border-box' }}
      >
        <div
          className={list.length > 0 ? 'hx-stages-map-list hx-stages-map-list--show' : 'hx-stages-map-list'}
          style={{ paddingBottom: r(250) }}
        >
          <div style={{ height: r(400) }} />
          <div>
            {list.map((item, index) => {
              const unlocked = item.ticket > 0 || item.barrier_num === 1
              const alignRight = index % 2 === 0
              const isLast = index === list.length - 1
              // 旧版：首项 !-mb-40rpx；非末项 margin-bottom:-150rpx 叠岛
              let itemMb = 0
              if (!isLast) itemMb = -150
              if (index === 0) itemMb = -40
              return (
                <div
                  key={item.stages_barrier_id}
                  style={{
                    position: 'relative',
                    marginBottom: r(itemMb),
                  }}
                >
                  <div id={`barrier-${item.barrier_num}`} style={{ position: 'absolute', top: r(-200), height: r(200) }} />
                  {index !== 0 && (
                    <img
                      src={
                        index === 1
                          ? (index % 2 === 0
                              ? '/static/images/stages-barrier-chain-l-new.png'
                              : '/static/images/stages-barrier-chain-r-new.png')
                          : (index % 2 === 0
                              ? '/static/images/stages-barrier-chain-l.png'
                              : '/static/images/stages-barrier-chain-r.png')
                      }
                      alt=""
                      style={{
                        position: 'absolute',
                        left: '50%',
                        top: index === 1 ? r(-80) : 0,
                        width: index === 1 ? r(78) : r(169),
                        height: index === 1 ? r(318) : r(224),
                        transform: 'translateX(-50%)',
                        marginLeft: index % 2 !== 0 ? r(30) : 0,
                        pointerEvents: 'none',
                      }}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => handleDetail(item)}
                    className={unlocked ? 'hx-stages-map-vibrate' : undefined}
                    style={{
                      appearance: 'none',
                      border: 'none',
                      background: 'transparent',
                      padding: 0,
                      position: 'relative',
                      zIndex: 2,
                      width: r(458),
                      marginLeft: index === 0 ? 'auto' : (alignRight ? 'auto' : 0),
                      marginRight: index === 0 ? 'auto' : (alignRight ? 0 : 'auto'),
                      display: 'block',
                      cursor: 'pointer',
                      filter: unlocked ? 'none' : 'grayscale(1)',
                      animationDelay: `${index * -0.5}s`,
                    }}
                  >
                    <img src={getMapImg(item, index)} alt="" style={{ width: '100%', height: 'auto', display: 'block' }} />
                    {item.ticket > 0 && item.barrier_num !== 1 && (
                      <div
                        style={{
                          position: 'absolute',
                          bottom: '34%',
                          left: '50%',
                          zIndex: 2,
                          boxSizing: 'border-box',
                          display: 'flex',
                          alignItems: 'center',
                          width: 'fit-content',
                          minWidth: r(152),
                          height: r(50),
                          paddingLeft: r(96),
                          paddingRight: r(10),
                          transform: 'translateX(-50%)',
                          background: 'rgba(0, 0, 0, 0.5)',
                          border: '2px solid rgba(255, 255, 255, 0.9)',
                          borderRadius: 999,
                        }}
                      >
                        <img
                          src="/static/images/stages-piao-icon.png"
                          alt=""
                          style={{
                            position: 'absolute',
                            top: '50%',
                            left: r(-4),
                            width: r(96),
                            height: r(58),
                            transform: 'translateY(-50%)',
                          }}
                        />
                        <div
                          style={{
                            display: 'flex',
                            flexShrink: 0,
                            alignItems: 'center',
                            justifyContent: 'center',
                            minWidth: r(48),
                            height: '100%',
                            padding: `0 ${r(4)}`,
                            color: '#fff',
                          }}
                        >
                          <span style={{ fontSize: r(24), fontWeight: 600, lineHeight: 1 }}>x</span>
                          <span style={{ marginLeft: 2, fontSize: r(30), fontWeight: 700, lineHeight: 1 }}>{item.ticket}</span>
                        </div>
                      </div>
                    )}
                    <div
                      style={{
                        position: 'absolute',
                        bottom: r(104),
                        left: r(40),
                        width: 'fit-content',
                        padding: `${r(8)} ${r(14)}`,
                        backgroundImage: 'url(/static/images/stages-barrier-bg.png)',
                        backgroundSize: '100% 100%',
                        backgroundRepeat: 'no-repeat',
                        color: '#fff',
                        fontSize: r(22),
                        lineHeight: 1,
                        filter: unlocked ? 'none' : 'grayscale(1)',
                      }}
                    >
                      {`第 ${item.barrier_num} 關`}
                    </div>
                    {!unlocked && (
                      <img
                        src="/static/images/stages-lock.png"
                        alt=""
                        style={{
                          position: 'absolute',
                          left: '50%',
                          top: '50%',
                          width: r(92),
                          height: r(92),
                          transform: 'translate(-50%, -50%)',
                        }}
                      />
                    )}
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <style>{`
        .hx-stages-map-list { opacity: 0; }
        .hx-stages-map-list--show {
          animation: hx-stages-map-list-show 0.5s ease-in-out both;
        }
        @keyframes hx-stages-map-list-show {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        .hx-stages-map-vibrate {
          transform-origin: center bottom;
          animation: hx-stages-map-vibrate 2.4s ease-in-out infinite both;
        }
        @keyframes hx-stages-map-vibrate {
          0%, 100% { transform: translateY(0) scale(1); }
          50% { transform: translateY(calc(6 * var(--rpx))) scale(1.08); }
        }
      `}</style>

      {/* 关主：1:1 旧版 fixed + relative overflow + image absolute + flex 内容 */}
      {hasDefender && lastDefender && (
        <div
          style={{
            position: 'fixed',
            bottom: r(150),
            right: r(10),
            zIndex: 3,
            width: r(216),
            height: r(296),
          }}
        >
          {/* relative box-border size-full overflow-hidden */}
          <div style={{ position: 'relative', boxSizing: 'border-box', width: '100%', height: '100%', overflow: 'hidden' }}>
            {/* image absolute inset-0 size-full */}
            <img
              src="/static/images/stages-guanzhu-bg-new.png"
              alt=""
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', objectFit: 'fill' }}
            />
            {/* relative box-border size-full flex flex-col items-center px-10rpx pt-70rpx */}
            <div
              style={{
                position: 'relative',
                boxSizing: 'border-box',
                width: '100%',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                padding: `${r(70)} ${r(10)} 0`,
              }}
            >
              {/* size-78rpx shrink-0 rounded-full bg-#fff p-3rpx b-1px-#000 */}
              <div
                style={{
                  boxSizing: 'border-box',
                  width: r(78),
                  height: r(78),
                  flexShrink: 0,
                  borderRadius: '50%',
                  background: '#fff',
                  padding: r(3),
                  border: '1px solid #000',
                }}
              >
                <div style={{ width: '100%', height: '100%', overflow: 'hidden', borderRadius: '50%' }}>
                  <img
                    src={lastDefender.avatar || '/static/images/default-avatar.png'}
                    alt=""
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                </div>
              </div>
              {/* custom-text-stroke：mt-8rpx w-full text-center text-20rpx */}
              <StrokeText
                text={lastDefender.nickname || ''}
                fontSize={r(20)}
                style={{ marginTop: r(8), width: '100%', textAlign: 'center', justifyItems: 'center' }}
              />
              <div style={{ height: r(10) }} />
              {/* 旧：relative mb-[-14rpx] rounded-full bg-#fff p-2px b-1px-#000 */}
              <div
                style={{
                  position: 'relative',
                  zIndex: 1, // relative 压住下方紫块重叠区
                  marginBottom: r(-14),
                  flexShrink: 0,
                  borderRadius: 999,
                  background: '#fff',
                  padding: '2px', // 旧 p-2px，非 rpx
                  border: '1px solid #000',
                  boxSizing: 'border-box',
                }}
              >
                {/* 旧：overflow-hidden rounded-full bg-#FFE84D px-10rpx py-10rpx text-20rpx text-#000 font-bold lh-1 */}
                <div
                  style={{
                    overflow: 'hidden',
                    borderRadius: 999,
                    background: '#FFE84D',
                    padding: `${r(10)} ${r(10)}`,
                    fontSize: r(20),
                    fontWeight: 700,
                    color: '#000',
                    WebkitTextFillColor: '#000', // 避免继承透明 fill / 描边字色
                    WebkitTextStroke: '0',
                    lineHeight: 1,
                    textAlign: 'center',
                    whiteSpace: 'nowrap',
                  }}
                >
                  通關時間
                </div>
              </div>
              {/* rounded-12rpx bg-#9C75FF px-6rpx pb-8rpx pt-14rpx text-16rpx b-1px-#32167C */}
              <div
                style={{
                  borderRadius: r(12),
                  background: '#9C75FF',
                  padding: `${r(14)} ${r(6)} ${r(8)}`,
                  fontSize: r(16),
                  color: '#fff',
                  border: '1px solid #32167C',
                  boxSizing: 'border-box',
                }}
              >
                {lastDefender.create_time}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 底部通告 */}
      <div
        style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          zIndex: 3,
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: r(10),
          background: '#ffed8e',
          padding: `${r(28)} 0`,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          borderTop: '1px solid #fff',
          boxSizing: 'border-box',
        }}
      >
        <img src="/static/images/stages-warn.png" alt="" style={{ width: r(38), height: r(38) }} />
        <span
          style={{
            color: '#fff',
            fontSize: r(24),
            fontWeight: 600,
            WebkitTextStroke: '1px #000',
            paintOrder: 'stroke fill',
            textAlign: 'center',
          }}
        >
          通關票每日0點準時清空，請注意時間避免損失
        </span>
      </div>

      <StagesRankModal open={rankOpen} stagesId={stagesId} onClose={() => setRankOpen(false)} />
      <StagesRankFirstModal open={firstOpen} stagesId={stagesId} onClose={() => setFirstOpen(false)} />

      {toast && (
        <div
          style={{
            position: 'fixed',
            left: '50%',
            top: '40%',
            transform: 'translate(-50%, -50%)',
            zIndex: 1000,
            background: 'rgba(0,0,0,0.78)',
            color: '#fff',
            padding: `${r(20)} ${r(32)}`,
            borderRadius: 8,
            fontSize: r(26),
            maxWidth: '80%',
            textAlign: 'center',
          }}
        >
          {toast}
        </div>
      )}
    </div>
  )
}

export function StagesMapPage() {
  return (
    <Suspense fallback={<div style={{ padding: 40, textAlign: 'center' }}>加載中…</div>}>
      <StagesMapInner />
    </Suspense>
  )
}

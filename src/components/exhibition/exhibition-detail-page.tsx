'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchUserInfo, getStoredToken, LoginModal, type ClientUserInfo } from '@/components/auth/login-modal'
import { ExhibitionChannelModal } from '@/components/exhibition/channel-modal'
import { ExhibitionReceiveModal, type ExhibitionRewardItem } from '@/components/exhibition/receive-modal'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`
const PAGE_SIZE = 20

type ExhibitionInfo = {
  end_date: string
  is_receive: number // 0不可 1可领 2已领
  lightup_num: number
  name: string
  start_date: string
  total: number
}

type GoodsItem = {
  goods_id: number
  cover_pic: string
  is_lightup: number
  name: string
}

async function authJson<T>(path: string, init?: RequestInit) {
  const token = getStoredToken()
  const res = await fetch(path, {
    ...init,
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  })
  if (res.status === 401) return { ok: false, unauthorized: true as const, data: null as T | null, msg: '請先登入' }
  const body = (await res.json()) as ApiResult<T>
  return { ok: body.code === 0, unauthorized: false as const, data: body.code === 0 ? body.data : null, msg: body.msg }
}

function formatDate(date: string) {
  if (!date) return '--'
  return date
}

export function ExhibitionDetailPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const exhibitionId = Number(searchParams.get('exhibition_id') || 0)

  const [loginOpen, setLoginOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [user, setUser] = useState<ClientUserInfo | null>(null)
  const [coinNames, setCoinNames] = useState({ integral: '幣', points: '積分', boxCoin: '盲盒幣' })
  const [exhibition, setExhibition] = useState<ExhibitionInfo>({
    end_date: '',
    is_receive: 0,
    lightup_num: 0,
    name: '',
    start_date: '',
    total: 0,
  })
  const [goodsList, setGoodsList] = useState<GoodsItem[]>([])
  const [rewardList, setRewardList] = useState<ExhibitionRewardItem[]>([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [receiveOpen, setReceiveOpen] = useState(false)
  const [channelOpen, setChannelOpen] = useState(false)
  const [channelGoodsId, setChannelGoodsId] = useState(0)
  const [busy, setBusy] = useState(false)

  function showToast(message: string) {
    setToast(message)
    window.setTimeout(() => setToast(null), 1800)
  }

  const rewardGoods = useMemo(() => {
    if (!rewardList.length) return { pic: '', name: '', num: undefined as number | undefined }
    const first = rewardList[0]
    const map: Record<number, { pic: string, name: string, num?: number }> = {
      1: { pic: first.cover_pic, name: first.name },
      2: { pic: '/static/images/monopoly-jl-6.png', name: first.name },
      3: { pic: '/static/images/custom-biggold-icon.png', name: coinNames.integral, num: first.reward_value },
      4: { pic: '/static/images/monopoly-jl-3.png', name: coinNames.points, num: first.reward_value },
      5: { pic: '/static/images/monopoly-jl-4.png', name: coinNames.boxCoin, num: first.reward_value },
    }
    return map[first.reward_type] || { pic: first.cover_pic, name: first.name }
  }, [rewardList, coinNames])

  const loadPage = useCallback(async (pageNo: number, append: boolean) => {
    if (!exhibitionId) return
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    if (append) setLoadingMore(true)
    try {
      const res = await authJson<{
        exhibition: ExhibitionInfo
        goods_list: { list: GoodsItem[], total: number }
        reward_list: ExhibitionRewardItem[]
      }>(`/api/client/exhibition/getExhibitionGoods?exhibition_id=${exhibitionId}&page=${pageNo}&page_size=${PAGE_SIZE}`)
      if (res.unauthorized) {
        setLoginOpen(true)
        return
      }
      if (!res.ok || !res.data) {
        showToast(res.msg || '加載失敗')
        return
      }
      setExhibition(res.data.exhibition)
      setRewardList(res.data.reward_list ?? [])
      setTotal(res.data.goods_list?.total ?? 0)
      setPage(pageNo)
      setGoodsList(prev => append ? [...prev, ...(res.data!.goods_list.list ?? [])] : (res.data!.goods_list.list ?? []))
    }
    finally {
      setLoadingMore(false)
    }
  }, [exhibitionId])

  useEffect(() => {
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    fetchUserInfo(token).then(setUser).catch(() => setUser(null))
    void authJson<{ integral_name?: string, points_name?: string, box_coin_name?: string }>('/api/client/global/initConfig')
      .then((res) => {
        if (!res.ok || !res.data) return
        setCoinNames({
          integral: res.data.integral_name || '幣',
          points: res.data.points_name || '積分',
          boxCoin: res.data.box_coin_name || '盲盒幣',
        })
      })
    void loadPage(1, false)
  }, [loadPage])

  // 对齐旧版 onShow：从其他页返回 / bfcache 恢复时刷新点亮进度（首次进入由上面 effect 负责）
  useEffect(() => {
    function reloadVisible() {
      if (document.visibilityState !== 'visible') return
      if (!exhibitionId || !getStoredToken()) return
      void loadPage(1, false)
      fetchUserInfo(getStoredToken()).then(setUser).catch(() => setUser(null))
    }
    function onVisibility() {
      if (document.visibilityState === 'visible') reloadVisible()
    }
    function onPageShow(e: PageTransitionEvent) {
      if (e.persisted) reloadVisible() // 仅 bfcache 恢复，避免与首屏 effect 重复请求
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pageshow', onPageShow)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pageshow', onPageShow)
    }
  }, [exhibitionId, loadPage])

  async function handleReceive() {
    if (busy) return
    setBusy(true)
    showToast('領取中...')
    try {
      const res = await authJson<null>('/api/client/exhibition/receiveReward', {
        method: 'POST',
        body: JSON.stringify({ exhibition_id: exhibitionId }),
      })
      if (res.unauthorized) {
        setLoginOpen(true)
        return
      }
      if (!res.ok) {
        showToast(res.msg || '領取失敗')
        return
      }
      showToast('領取成功')
      setReceiveOpen(false)
      await loadPage(1, false)
    }
    finally {
      setBusy(false)
    }
  }

  function handleScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget
    if (loadingMore || goodsList.length >= total) return
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) {
      void loadPage(page + 1, true)
    }
  }

  return (
    <div
      className="hx-shell"
      style={{
        backgroundColor: '#fff',
        backgroundImage: 'url(/static/images/exhibition-bg.png)',
        backgroundSize: '100% auto',
        backgroundRepeat: 'no-repeat',
      }}
    >
      {/* 对齐旧版 com-navbar height=60 */}
      <div
        style={{
          position: 'relative',
          flexShrink: 0,
          zIndex: 10,
          height: 60,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'transparent',
        }}
      >
        <button
          type="button"
          onClick={() => router.back()}
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            border: 'none',
            background: 'transparent',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: r(4),
            cursor: 'pointer',
            padding: '0 12px',
          }}
        >
          <img src="/static/images/roll-back.png" alt="" style={{ width: 30, height: 30 }} />
          <span style={{ fontSize: 12, fontWeight: 600, lineHeight: 1 }}>返回</span>
        </button>
        <div
          style={{
            maxWidth: '60%',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            fontSize: 16,
            fontWeight: 600,
            color: 'rgba(0,0,0,0.9)',
          }}
        >
          {exhibition.name || '展館'}
        </div>
      </div>

      {/* 进度卡：结构/尺寸对齐旧版 detail/index.vue（高度由右侧 296rpx 奖励卡撑开） */}
      <div
        style={{
          position: 'relative',
          flexShrink: 0,
          margin: `0 ${r(20)}`,
          padding: `${r(54)} ${r(20)} ${r(16)}`,
          overflow: 'visible',
          backgroundImage: 'url(/static/images/exhibition-prize-bg.png)',
          backgroundSize: '100% 100%',
          backgroundRepeat: 'no-repeat',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: '14%',
            top: '22%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: r(10),
          }}
        >
          <img
            src={user?.avatar || '/static/images/user-default-avatar.png'}
            alt=""
            style={{
              boxSizing: 'border-box',
              width: r(82),
              height: r(82),
              borderRadius: '50%',
              border: '2px solid #FFD451',
              objectFit: 'cover',
            }}
          />
          <div
            style={{
              width: r(210),
              textAlign: 'center',
              fontSize: r(24),
              fontWeight: 700,
              color: '#fff',
              lineHeight: 1,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              wordBreak: 'break-all',
            }}
          >
            {user?.nickname || ''}
          </div>
        </div>
        <div style={{ position: 'absolute', bottom: r(38), left: r(90), color: '#fff' }}>
          <div style={{ fontSize: r(28), fontWeight: 700, lineHeight: 1 }}>
            當前進度：
            <span style={{ color: '#FFEA4B' }}>{exhibition.lightup_num}</span>
            {`/${exhibition.total}`}
          </div>
          <div style={{ marginTop: 12, fontSize: r(18), lineHeight: 1 }}>
            {`有效期：${formatDate(exhibition.end_date)}`}
          </div>
        </div>
        <div
          role="button"
          tabIndex={0}
          onClick={() => setReceiveOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') setReceiveOpen(true)
          }}
          style={{
            position: 'relative',
            marginLeft: 'auto',
            boxSizing: 'border-box',
            width: r(246),
            height: r(296),
            padding: `${r(10)} ${r(12)} 0 ${r(10)}`,
            cursor: 'pointer',
          }}
        >
          <img
            src={exhibition.is_receive === 1
              ? '/static/images/exhibition-prize-goods-bg-ac.png'
              : '/static/images/exhibition-prize-goods-bg.png'}
            alt=""
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
          />
          <div style={{ position: 'relative', overflow: 'hidden', borderRadius: r(12), background: '#FFFDED', paddingBottom: '90%' }}>
            {rewardGoods.pic ? (
              <img src={rewardGoods.pic} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : null}
          </div>
          {exhibition.is_receive !== 0 && (
            <div
              style={{
                position: 'absolute',
                bottom: 0,
                left: 0,
                right: 0,
                height: r(66),
                textAlign: 'center',
                fontSize: r(22),
                fontWeight: 600,
                color: '#fff',
                lineHeight: r(66),
              }}
            >
              {exhibition.is_receive === 2 ? '已領取' : ''}
            </div>
          )}
          <img
            src="/static/images/exhibition-prize-title.png"
            alt=""
            style={{
              position: 'absolute',
              left: '50%',
              top: r(-16),
              width: r(152),
              height: r(34),
              transform: 'translateX(-50%)',
            }}
          />
        </div>
      </div>

      <div className="hx-scroll" onScroll={handleScroll}>
        {/* 对齐旧版 grid-cols-4 gap-x-12rpx gap-y-8rpx p-20rpx */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            columnGap: r(12),
            rowGap: r(8),
            padding: r(20),
            alignItems: 'start',
          }}
        >
          {goodsList.map(item => (
            <div
              key={item.goods_id}
              role="button"
              tabIndex={0}
              onClick={() => {
                setChannelGoodsId(item.goods_id)
                setChannelOpen(true)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  setChannelGoodsId(item.goods_id)
                  setChannelOpen(true)
                }
              }}
              style={{
                // minWidth:0 防止大图固有尺寸撑破 1fr；filter 不能与 padding% 方图同层（会按错误宽度算高）
                boxSizing: 'border-box',
                width: '100%',
                minWidth: 0,
                cursor: 'pointer',
              }}
            >
              <div
                style={{
                  boxSizing: 'border-box',
                  width: '100%',
                  backgroundImage: 'url(/static/images/exhibition-goods-item-bg.png)',
                  backgroundSize: '100% 100%',
                  backgroundRepeat: 'no-repeat',
                  padding: `${r(44)} ${r(12)} ${r(14)}`, // pt-44rpx px-12rpx pb-14rpx
                  filter: item.is_lightup === 0 ? 'grayscale(100%)' : 'none',
                }}
              >
                {/* 用 aspect-ratio 代替 pb-full，避免 filter 下百分比 padding 按视口宽度计算 */}
                <div
                  style={{
                    position: 'relative',
                    boxSizing: 'border-box',
                    width: '100%',
                    aspectRatio: '1',
                    overflow: 'hidden',
                    borderRadius: r(14),
                    background: '#fff',
                    border: '1px solid #000',
                  }}
                >
                  {/* 旧版 image 无 mode，默认 scaleToFill ≈ object-fit:fill */}
                  <img
                    src={item.cover_pic}
                    alt=""
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'fill' }}
                  />
                </div>
                {/* 旧版 line-clamp-1 mt-10rpx break-all text-16rpx font-600 lh-[1] */}
                <div
                  style={{
                    marginTop: r(10),
                    fontSize: r(16),
                    fontWeight: 600,
                    lineHeight: 1,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    wordBreak: 'break-all',
                  }}
                >
                  {item.name}
                </div>
              </div>
            </div>
          ))}
        </div>
        {loadingMore && <div className="hx-loadmore">加載中…</div>}
        {!loadingMore && goodsList.length === 0 && (
          <div style={{ textAlign: 'center', color: '#999', padding: r(40) }}>暫無數據</div>
        )}
        {!loadingMore && goodsList.length > 0 && goodsList.length >= total && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px 0',
              gap: r(16),
            }}
          >
            <div style={{ flex: 1, maxWidth: '26%', height: 1, background: '#e5e5e5' }} />
            <span style={{ fontSize: 12, color: '#999', whiteSpace: 'nowrap' }}>已全部加載</span>
            <div style={{ flex: 1, maxWidth: '26%', height: 1, background: '#e5e5e5' }} />
          </div>
        )}
      </div>

      <ExhibitionReceiveModal
        open={receiveOpen}
        receive={exhibition.is_receive === 1}
        list={rewardList}
        coinNames={coinNames}
        onClose={() => setReceiveOpen(false)}
        onReceive={() => void handleReceive()}
      />
      <ExhibitionChannelModal
        open={channelOpen}
        goodsId={channelGoodsId}
        coinUnit={coinNames.integral}
        onClose={() => setChannelOpen(false)}
      />

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={(u) => {
          setLoginOpen(false)
          setUser(u)
          void loadPage(1, false)
        }}
      />
      {toast && <div className="hx-toast">{toast}</div>}
    </div>
  )
}

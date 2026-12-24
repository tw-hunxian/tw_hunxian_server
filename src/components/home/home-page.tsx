'use client'

import type { ApiResult } from '@/lib/response'
import type { BannerItem, BoxItem, CategoryTab, DanmuItem, RecommendItem, SortValue } from '@/types/home'
import type { UIEvent } from 'react'
import { useRouter } from 'next/navigation'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { fetchUserInfo, getStoredToken, LoginModal } from '@/components/auth/login-modal'
import { COIN_UNIT, diyFirstClassTab, firstClassTabs } from '@/lib/home-mock'
import { AdPopup } from './ad-popup'
import { BottomTabbar } from './bottom-tabbar'
import { BoxCard } from './box-card'
import { Danmaku } from './danmaku'
import { FirstClassTabs, SecondClassBar } from './category-tabs'
import { MediaSwiper } from './media-swiper'
import { PwaBanner } from './pwa-banner'
import { HotBanner } from './hot-banner'
import { SearchPopup } from './search-popup'
import { TopBar } from './top-bar'
import { WelfareFab } from './welfare-fab'

const ALL_CATEGORY: CategoryTab = { category_id: 0, name: '全部' } // 与原 home.vue getCategoryList 头部插入「全部」一致
const HOME_FIRST_PID_KEY = 'hx:home-first-pid' // 记住一级玩法，详情返回后仍停在该玩法
const DETAIL_BACK_KEY = 'hx:detail-back' // 站内从首页进详情，返回时走 history.back
const HOME_SCROLL_KEY = 'hx:home-scroll' // 进详情前记下 scrollTop，返回后滚回玩法区（对齐旧 tab 保活）

function readSavedHomePid(): number | null {
  const raw = sessionStorage.getItem(HOME_FIRST_PID_KEY)
  if (raw == null) return null // 勿 Number(null)===0 误当成 DIY
  const saved = Number(raw)
  if (!Number.isInteger(saved) || saved === 0) return null
  return saved
}

const PLAY_LIST_ENDPOINT: Record<number, string> = {
  1: '/api/client/boundless/lists',
  2: '/api/client/limited/lists',
  3: '/api/client/stages/lists',
  4: '/api/client/casing/lists',
  6: '/api/client/king/lists',
  7: '/api/client/touch/lists',
}

interface PlayListResp {
  list: BoxItem[]
  total: number
}

// 对应 initConfig 接口中首页需要的字段（其余字段暂未用到）
interface InitConfig {
  kefu: string
  kefu_time: string
  integral_name: string
}

// 玩法列表查询参数：与旧版 getBoxList 一致，排序仅支持按价格
function buildBoxQuery(page: number, categoryId: number, sort: SortValue): string {
  const query = new URLSearchParams({ page: String(page), page_size: '20', channel: '16' })
  if (categoryId > 0)
    query.set('category_id', String(categoryId))
  if (sort !== 'default') {
    query.set('sort_field', 'price')
    query.set('sort_value', sort)
  }
  return query.toString()
}

// 未读消息数，带 token 才会返回真实数量
function fetchUnreadCount(token: string): Promise<number> {
  return fetchClientApi<{ unread_count: number }>(
    '/api/client/global/unreadMsgCount',
    token ? { Authorization: `Bearer ${token}` } : undefined,
  ).then(data => data?.unread_count ?? 0)
}

async function fetchClientApi<T>(path: string, headers?: Record<string, string>): Promise<T | null> {
  try {
    const res = await fetch(path, { cache: 'no-store', headers })
    const body = (await res.json()) as ApiResult<T>
    return body.code === 0 ? body.data : null
  }
  catch {
    return null
  }
}

// 与原 home.vue getHighLevelRecords 一致：不足 5 条时循环补齐到 5 条
function padDanmuList(list: DanmuItem[]): DanmuItem[] {
  const targetLength = 5
  if (list.length === 0 || list.length >= targetLength) return list
  const originalLength = list.length
  let next = list
  while (next.length < targetLength) {
    next = next.concat(list.slice(0, originalLength))
  }
  return next.slice(0, targetLength)
}

export function HomePage() {
  const router = useRouter()
  const [unreadCount, setUnreadCount] = useState(0)
  const [vipLevel, setVipLevel] = useState(0)
  // 一级玩法切换中：对应旧版 handleFirstClassClick 的「請稍候」loading，分类返回后关闭
  const [firstSwitchPending, setFirstSwitchPending] = useState(false)
  // SSR 无 window，勿在 useState 读 sessionStorage（会写成 0 再盖掉已存玩法）
  const [firstIndex, setFirstIndex] = useState(0)
  const [secondIndex, setSecondIndex] = useState(0)
  const homeTabRestoredRef = useRef(false) // 客户端恢复完成前不依赖派生 pid 写回
  const pendingScrollRef = useRef<number | null>(null) // 详情返回待恢复的 scrollTop；null=无需恢复
  const sawBoxLoadingRef = useRef(false) // 须等列表请求真正开始过，避免首屏 boxLoading=false 时提前滚完
  // 详情返回：先藏滚动区，滚到位再显示（水合后须在 layout 里再设 true，不能只靠 useState 初值）
  const [scrollRestoring, setScrollRestoring] = useState(false)
  const [sort, setSort] = useState<SortValue>('default')
  const [searchOpen, setSearchOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [banners, setBanners] = useState<BannerItem[]>([])
  const [danmu, setDanmu] = useState<DanmuItem[]>([])
  const [hotList, setHotList] = useState<RecommendItem[]>([])
  const [categoryState, setCategoryState] = useState<{ pid: number, list: CategoryTab[] }>({ pid: -1, list: [] })
  const [boxes, setBoxes] = useState<BoxItem[]>([])
  const [boxLoading, setBoxLoading] = useState(false)
  const [boxPage, setBoxPage] = useState(1)
  const [boxTotal, setBoxTotal] = useState(0)
  const [boxLoadingMore, setBoxLoadingMore] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)
  // 平台币单位、客服信息来自 initConfig；接口返回前使用默认占位
  const [coinUnit, setCoinUnit] = useState(COIN_UNIT)
  const [kefu, setKefu] = useState('')
  const [kefuTime, setKefuTime] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickyRef = useRef<HTMLDivElement>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // 列表请求序号：切换分类/排序后递增，丢弃过期请求的结果
  const boxSeq = useRef(0)
  // 分页请求进行中标记，用 ref 防止滚动事件连续触发重复请求
  const loadingMoreRef = useRef(false)

  // 对应旧版 syncFirstClassTabs：VIP（vip_level>0）才显示 DIY，插在对对碰之后
  const displayFirstTabs = useMemo(() => {
    if (vipLevel <= 0) return firstClassTabs
    const tabs = [...firstClassTabs]
    const insertAt = tabs.findIndex(item => item.pid === 7)
    // 去掉 skipActive，让点击能回调到 handleFirstChange 做 VIP 等级校验
    tabs.splice(insertAt >= 0 ? insertAt + 1 : tabs.length, 0, { ...diyFirstClassTab, skipActive: false })
    return tabs
  }, [vipLevel])

  const firstTab = displayFirstTabs[firstIndex] ?? firstClassTabs[0]
  const pid = firstTab.pid
  const subTabs = useMemo(
    () => [ALL_CATEGORY, ...(categoryState.pid === pid ? categoryState.list : [])],
    [categoryState, pid],
  )
  const categoryId = subTabs[secondIndex]?.category_id ?? 0

  useEffect(() => {
    // 未读数需要带 token；未登录时接口返回 0
    const token = getStoredToken()
    fetchClientApi<{ unread_count: number }>(
      '/api/client/global/unreadMsgCount',
      token ? { Authorization: `Bearer ${token}` } : undefined,
    ).then(data => setUnreadCount(data?.unread_count ?? 0))

    // 用户 vip_level 决定是否显示 DIY 入口；未登录或获取失败按非 VIP 处理
    if (token) {
      fetchUserInfo(token)
        .then(user => setVipLevel(user?.vip_level ?? 0))
        .catch(() => setVipLevel(0))
    }
  }, [])

  useEffect(() => {
    fetchClientApi<{ list: BannerItem[] }>('/api/client/global/bannerList?position_id=1&channel=16')
      .then(data => setBanners(data?.list ?? []))
    fetchClientApi<{ list: DanmuItem[] }>('/api/client/prizeRecord/getHighLevelRecords?page=1&page_size=20')
      .then(data => setDanmu(padDanmuList(data?.list ?? [])))
    // 近期热门：对齐旧 recommendListAPI({ page:1, page_size:10 })，channel 默认 31
    const token = getStoredToken()
    fetchClientApi<{ list: RecommendItem[] }>(
      '/api/client/global/recommendList?page=1&page_size=10',
      token ? { Authorization: `Bearer ${token}` } : undefined,
    ).then(data => setHotList(data?.list ?? []))
  }, [])

  // 全局配置：客服二维码、在线时间、平台币单位（与旧版 configStore.initConfig 一致）
  useEffect(() => {
    const token = getStoredToken()
    fetchClientApi<InitConfig>(
      '/api/client/global/initConfig',
      token ? { Authorization: `Bearer ${token}` } : undefined,
    ).then((data) => {
      if (!data)
        return
      setKefu(data.kefu)
      setKefuTime(data.kefu_time)
      setCoinUnit(data.integral_name || COIN_UNIT)
    })
  }, [])

  useEffect(() => {
    let ignore = false
    fetchClientApi<CategoryTab[]>(`/api/client/global/categoryList?pid=${pid}`).then((data) => {
      if (!ignore) setCategoryState({ pid, list: data ?? [] })
    })
    return () => { ignore = true }
  }, [pid])

  // 分类列表已是当前一级玩法的数据时关闭「請稍候」
  useEffect(() => {
    if (firstSwitchPending && categoryState.pid === pid) setFirstSwitchPending(false)
  }, [firstSwitchPending, categoryState.pid, pid])

  // 客户端首屏恢复玩法；详情返回时接管滚动，避免 Next/浏览器先滚顶再被我们纠正
  useLayoutEffect(() => {
    const prevRestoration = history.scrollRestoration
    history.scrollRestoration = 'manual'
    sessionStorage.removeItem(DETAIL_BACK_KEY)
    const rawScroll = sessionStorage.getItem(HOME_SCROLL_KEY)
    sessionStorage.removeItem(HOME_SCROLL_KEY)
    if (rawScroll != null) {
      const top = Number(rawScroll)
      pendingScrollRef.current = Number.isFinite(top) ? Math.max(0, top) : 0
      setScrollRestoring(true) // 必须在 paint 前藏住，修水合初值 false 的闪顶
      if (scrollRef.current) {
        scrollRef.current.style.visibility = 'hidden' // 不依赖本次 setState 重绘，当帧就藏
        scrollRef.current.scrollTop = pendingScrollRef.current
      }
    }
    const saved = readSavedHomePid()
    if (saved != null) {
      const idx = displayFirstTabs.findIndex(t => t.pid === saved)
      if (idx >= 0) setFirstIndex(idx)
    }
    homeTabRestoredRef.current = true
    return () => {
      history.scrollRestoration = prevRestoration
    }
    // 仅挂载时恢复；VIP 插入 DIY 后由下方 effect 按 pid 对齐
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // VIP 变化导致 DIY 插入后，按已存 pid 重新对齐下标（不写 sessionStorage）
  useEffect(() => {
    if (!homeTabRestoredRef.current) return
    const saved = readSavedHomePid()
    if (saved == null) return
    const idx = displayFirstTabs.findIndex(t => t.pid === saved)
    if (idx >= 0) setFirstIndex(idx)
  }, [displayFirstTabs])

  // 详情返回：列表高度撑开后再设同一 scrollTop 并揭开，对齐旧版「直接落在进来前位置」
  useEffect(() => {
    if (boxLoading) sawBoxLoadingRef.current = true
    const pending = pendingScrollRef.current
    if (pending == null || !homeTabRestoredRef.current || !sawBoxLoadingRef.current || boxLoading) return
    const timer = window.setTimeout(() => {
      if (pendingScrollRef.current == null) return
      const scroll = scrollRef.current
      if (!scroll) {
        setScrollRestoring(false)
        return
      }
      scroll.scrollTop = pending
      pendingScrollRef.current = null
      requestAnimationFrame(() => {
        if (scrollRef.current) scrollRef.current.style.visibility = ''
        setScrollRestoring(false)
      })
    }, 50)
    return () => window.clearTimeout(timer)
  }, [boxLoading, firstIndex, boxes.length, banners.length])

  // 兜底：异常未滚完时最多藏 800ms，避免一直空白
  useEffect(() => {
    if (!scrollRestoring) return
    const timer = window.setTimeout(() => {
      if (scrollRef.current) scrollRef.current.style.visibility = ''
      setScrollRestoring(false)
    }, 800)
    return () => window.clearTimeout(timer)
  }, [scrollRestoring])

  // 切换一级/二级分类或排序时重新加载第一页；序号递增后旧请求的结果会被丢弃
  useEffect(() => {
    const seq = ++boxSeq.current
    loadingMoreRef.current = false
    setBoxLoadingMore(false)
    const endpoint = PLAY_LIST_ENDPOINT[pid]
    if (!endpoint) return
    setBoxLoading(true)
    setBoxPage(1)
    fetchClientApi<PlayListResp>(`${endpoint}?${buildBoxQuery(1, categoryId, sort)}`).then((data) => {
      if (seq !== boxSeq.current) return
      setBoxes(data?.list ?? [])
      setBoxTotal(data?.total ?? 0)
      setBoxLoading(false)
    })
  }, [pid, categoryId, sort])

  // 滚动到底部加载下一页；已加载条数达到 total 或请求进行中时不重复请求
  function loadMoreBoxes() {
    const endpoint = PLAY_LIST_ENDPOINT[pid]
    if (!endpoint || boxLoading || loadingMoreRef.current || boxes.length === 0 || boxes.length >= boxTotal)
      return
    const seq = boxSeq.current
    const nextPage = boxPage + 1
    loadingMoreRef.current = true
    setBoxLoadingMore(true)
    fetchClientApi<PlayListResp>(`${endpoint}?${buildBoxQuery(nextPage, categoryId, sort)}`).then((data) => {
      if (seq !== boxSeq.current) return
      const list = data?.list ?? []
      setBoxes(prev => [...prev, ...list])
      setBoxPage(nextPage)
      // 后端返回空页时把 total 视为已加载完，避免滚动时反复请求
      if (list.length === 0) setBoxTotal(0)
      loadingMoreRef.current = false
      setBoxLoadingMore(false)
    })
  }

  function handleListScroll(e: UIEvent<HTMLDivElement>) {
    const el = e.currentTarget
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 120)
      loadMoreBoxes()
  }

  const leftList = boxes.filter((_, index) => index % 2 === 0)
  const rightList = boxes.filter((_, index) => index % 2 !== 0)

  function jumpToList() {
    const scroll = scrollRef.current
    const sticky = stickyRef.current
    if (!scroll || !sticky) return
    scroll.scrollTo({ top: sticky.offsetTop, behavior: 'smooth' })
  }

  function showToast(message: string) {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 1500)
  }

  function handleFirstChange(index: number) {
    // DIY 不切换高亮，只做校验后跳转；与旧版 handleFirstClassClick 的 pid===0 分支一致
    const nextPid = displayFirstTabs[index]?.pid
    if (nextPid === 0) {
      if (vipLevel < 2) showToast('VIP2及以上用戶才能購買')
      else router.push('/diy')
      return
    }
    setFirstIndex(index)
    // 只在用户切玩法时写入，避免 mount 用默认一番赏盖掉已存 pid
    if (nextPid != null) sessionStorage.setItem(HOME_FIRST_PID_KEY, String(nextPid))
    setFirstSwitchPending(true)
    setSecondIndex(0)
    jumpToList()
  }

  function handleSecondChange(index: number) {
    setSecondIndex(index)
    jumpToList()
  }

  function handleSortChange(value: SortValue) {
    setSort(value)
    jumpToList()
  }

  // 一番賞 / 魔王賞 / 無限賞 / 闖關賞 / 盒中盒 / 對對碰已接入详情；其余玩法详情页尚未迁移
  function handleBoxClick(item: BoxItem) {
    if (item.mode === 'LIMITED' || item.mode === 'KING' || item.mode === 'BOUNDLESS' || item.mode === 'STAGES' || item.mode === 'CASING' || item.mode === 'TOUCH') {
      // 进详情前再写一次当前玩法，避免仅默认停留未点 tab 时 storage 为空
      if (pid !== 0) sessionStorage.setItem(HOME_FIRST_PID_KEY, String(pid))
      sessionStorage.setItem(DETAIL_BACK_KEY, '1') // 供详情返回走 back
      sessionStorage.setItem(HOME_SCROLL_KEY, String(scrollRef.current?.scrollTop ?? 0)) // 返回后滚回玩法区
      const href = item.mode === 'LIMITED'
        ? `/limited?box_id=${item.id}`
        : item.mode === 'KING'
          ? `/king?box_id=${item.id}`
          : item.mode === 'BOUNDLESS'
            ? `/boundless?box_id=${item.id}`
            : item.mode === 'CASING'
              ? `/casing?box_id=${item.id}`
              : item.mode === 'TOUCH'
                ? `/touch?box_id=${item.id}`
                : `/stages?box_id=${item.id}`
      router.push(href)
      return
    }
    showToast('賞品詳情頁尚未接入')
  }

  // 热门卡片 box_type → 详情路由（对齐旧 handleBoxClick activityList 分支）
  function handleHotClick(item: RecommendItem) {
    const hrefMap: Record<number, string> = {
      1: `/boundless?box_id=${item.id}`,
      2: `/limited?box_id=${item.id}`,
      3: `/stages?box_id=${item.id}`,
      4: `/casing?box_id=${item.id}`,
    }
    const href = hrefMap[item.box_type]
    if (!href) {
      showToast('賞品詳情頁尚未接入')
      return
    }
    if (pid !== 0) sessionStorage.setItem(HOME_FIRST_PID_KEY, String(pid))
    sessionStorage.setItem(DETAIL_BACK_KEY, '1')
    sessionStorage.setItem(HOME_SCROLL_KEY, String(scrollRef.current?.scrollTop ?? 0))
    router.push(href)
  }

  return (
    <div className="hx-shell">
      <TopBar unreadCount={unreadCount} onSearchOpen={() => setSearchOpen(true)} onNoticeOpen={() => router.push('/notice')} />

      <div
        className="hx-scroll"
        ref={scrollRef}
        onScroll={handleListScroll}
        style={scrollRestoring ? { visibility: 'hidden' } : undefined} // 恢复滚动前隐藏，消掉先顶后跳
      >
        <div className="hx-swiper-wrap hx-swiper-wrap--hot">
          <MediaSwiper list={banners} onClick={() => showToast('活動頁面尚未接入')} />
          <div className="hx-danmu-layer">
            <Danmaku items={danmu} />
          </div>
        </div>

        <HotBanner
          list={hotList}
          unit={coinUnit}
          onMore={jumpToList}
          onItemClick={handleHotClick}
        />

        <div className="hx-stickyline" ref={stickyRef}>
          <div className="hx-first-section">
            <FirstClassTabs tabs={displayFirstTabs} active={firstIndex} onChange={handleFirstChange} />
          </div>

          <div className="hx-box-list">
            <SecondClassBar
              tabs={subTabs}
              active={secondIndex}
              sort={sort}
              onChange={handleSecondChange}
              onSortChange={handleSortChange}
            />

            <div className="hx-list">
              <div className="hx-content">
                <div className="hx-col">
                  {leftList.map(item => (
                    <BoxCard key={item.id} item={item} unit={coinUnit} onClick={() => handleBoxClick(item)} />
                  ))}
                </div>
                <div className="hx-col">
                  {rightList.map(item => (
                    <BoxCard key={item.id} item={item} unit={coinUnit} onClick={() => handleBoxClick(item)} />
                  ))}
                </div>
              </div>

              {!boxLoading && boxes.length === 0 && (
                <div className="hx-empty">
                  <img src="/static/images/custom-empty.png" alt="" />
                  <div>暫無數據</div>
                </div>
              )}
              {boxLoadingMore && <div className="hx-loadmore">加載中</div>}
              {!boxLoading && !boxLoadingMore && boxes.length > 0 && boxes.length >= boxTotal && (
                <div className="hx-loadmore">已全部加載</div>
              )}
            </div>
          </div>
        </div>
      </div>

      <BottomTabbar active="home" />
      <WelfareFab kefu={kefu} kefuTime={kefuTime} />
      <PwaBanner />

      <SearchPopup
        open={searchOpen}
        unit={coinUnit}
        onClose={() => setSearchOpen(false)}
        onToast={showToast}
        onBoxClick={handleBoxClick}
      />

      <AdPopup
        onNeedLogin={() => setLoginOpen(true)}
        onToast={showToast}
        onDone={() => handleFirstChange(0)}
      />

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={(user) => {
          setLoginOpen(false)
          setVipLevel(user.vip_level)
          // 登录后刷新未读数与 DIY 入口（与旧版 settingStore 监听登录状态一致）
          fetchUnreadCount(getStoredToken()).then(setUnreadCount)
        }}
      />

      {firstSwitchPending && <div className="hx-toast">請稍候</div>}
      {toast && <div className="hx-toast">{toast}</div>}
    </div>
  )
}

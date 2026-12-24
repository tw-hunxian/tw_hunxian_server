'use client'

import type { ApiResult } from '@/lib/response'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ClientUserInfo } from '@/components/auth/login-modal'
import { fetchUserInfo, getStoredToken, LoginModal } from '@/components/auth/login-modal'
import { BagCard, type BagCardItem } from '@/components/bag/bag-card'
import { BagFilter } from '@/components/bag/bag-filter'
import { saveBagGoodsData } from '@/components/bag/bag-goods-storage'
import { BagOpenModal, type BagOpenTarget } from '@/components/bag/bag-open-modal'
import { BottomTabbar } from '@/components/home/bottom-tabbar'

const TABS = [
  { label: '賞品', icon: '/static/images/bag-tab-1.png', action: 0 },
  { label: '保險箱', icon: '/static/images/bag-tab-2.png', action: 1 },
  { label: '寶箱', icon: '/static/images/bag-tab-3.png', action: 6 },
] as const

const SORT_OPTIONS = [
  { name: '默認排序', value: 'default' },
  { name: '價格從高到低', value: 'desc' },
  { name: '價格從低到高', value: 'asc' },
] as const

type BagListResp = { total: number, list: BagCardItem[] }

type BagPermConfig = {
  give_switch: number | string
  give_vip_change_value: number | string
  decompose_switch: number | string
  vip_change_value: number | string
}

function formatFilterTime(ms: number, endOfDay: boolean): string {
  const d = new Date(ms)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return endOfDay ? `${y}-${m}-${day} 23:59:59` : `${y}-${m}-${day} 00:00:00`
}

// 对齐旧版 usePermission.isEnabled：开关 +（普通用户）VIP 门槛；营销/主播身份跳过 VIP
function isBagModuleEnabled(
  switchOn: number | string,
  vipRequired: number | string,
  user: ClientUserInfo | null,
): boolean {
  if (!(Number(switchOn) === 1 || switchOn === '1')) return false
  if (!user) return false
  const identity = Number(user.user_identity ?? 0)
  // 1营销 2主播：特殊身份不校验 VIP
  if (identity === 1 || identity === 2) return true
  const needVip = Number(vipRequired) || 0
  if (!needVip) return true
  return (user.vip_level || 0) >= needVip
}

export function BagPage() {
  const router = useRouter()
  const [tabIndex, setTabIndex] = useState(0)
  const [list, setList] = useState<BagCardItem[]>([])
  const [loading, setLoading] = useState(false)
  const [logined, setLogined] = useState(false)
  const [userInfo, setUserInfo] = useState<ClientUserInfo | null>(null)
  const [permConfig, setPermConfig] = useState<BagPermConfig | null>(null)
  const [loginOpen, setLoginOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [sortShow, setSortShow] = useState(false)
  const [sortValue, setSortValue] = useState<string>('default')
  const [filterOpen, setFilterOpen] = useState(false)
  const [startTime, setStartTime] = useState<number | null>(null)
  const [endTime, setEndTime] = useState<number | null>(null)
  const [openTarget, setOpenTarget] = useState<BagOpenTarget | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const showToast = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 1500)
  }, [])

  // 权限开关来自 initConfig（对齐旧版 permissionStore）
  useEffect(() => {
    fetch('/api/client/global/initConfig', { cache: 'no-store' })
      .then(res => res.json() as Promise<ApiResult<BagPermConfig>>)
      .then((body) => {
        if (body.code === 0 && body.data) setPermConfig(body.data)
      })
      .catch(() => {})
  }, [])

  // 恢复登录态 + area_code（市集 FAB 仅台湾号显示）
  useEffect(() => {
    const token = getStoredToken()
    if (!token) {
      setLogined(false)
      setUserInfo(null)
      return
    }
    setLogined(true)
    fetchUserInfo(token).then((user) => {
      if (!user) {
        setLogined(false)
        setUserInfo(null)
        return
      }
      setUserInfo(user)
    }).catch(() => {
      setLogined(false)
      setUserInfo(null)
    })
  }, [])

  const loadList = useCallback(async () => {
    const token = getStoredToken()
    if (!token) {
      setLogined(false)
      setUserInfo(null)
      setList([])
      return
    }
    setLogined(true)
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setLoading(true)

    const action = TABS[tabIndex].action
    const params = new URLSearchParams({
      page: '1',
      page_size: '1000',
      action: String(action),
    })
    // 宝箱 Tab 不带排序/筛选（对齐旧版 getBagList）
    if (tabIndex !== 2) {
      if (sortValue !== 'default') {
        params.set('sort_field', 'recovery_price')
        params.set('sort_value', sortValue)
      }
      if (startTime) params.set('start_time', formatFilterTime(startTime, false))
      if (endTime) params.set('end_time', formatFilterTime(endTime, true))
    }

    try {
      const res = await fetch(`/api/client/prizeBag/lists?${params}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      })
      if (res.status === 401) {
        setLogined(false)
        setUserInfo(null)
        setList([])
        return
      }
      const body = (await res.json()) as ApiResult<BagListResp>
      if (body.code !== 0 || !body.data) {
        showToast(body.msg || '加載失敗')
        return
      }
      setList(body.data.list.map(item => ({
        ...item,
        selected: false,
        change_num: item.num,
      })))
    }
    catch (err) {
      if ((err as Error).name === 'AbortError') return
      showToast('系統繁忙,請稍後重試')
    }
    finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [tabIndex, sortValue, startTime, endTime, showToast])

  useEffect(() => {
    void loadList()
    return () => abortRef.current?.abort()
  }, [loadList])

  const selectedList = useMemo(() => list.filter(item => item.selected), [list])
  const allSelect = list.length > 0 && selectedList.length === list.length
  const bagTotal = useMemo(() => list.reduce((sum, item) => sum + item.num, 0), [list])
  const hasSelected = selectedList.length > 0
  const hasPresale = selectedList.some(item => item.is_presale === 1)
  const btnOther = hasSelected
  const btnSend = hasSelected && !hasPresale
  const filterActive = !!(startTime || endTime)
  // 对齐旧版 isEnabled('DECOMPOSE'/'GIVE')
  const canDecompose = isBagModuleEnabled(
    permConfig?.decompose_switch ?? 0,
    permConfig?.vip_change_value ?? 0,
    userInfo,
  )
  const canGive = isBagModuleEnabled(
    permConfig?.give_switch ?? 0,
    permConfig?.give_vip_change_value ?? 0,
    userInfo,
  )
  // 对齐旧版 bag.vue：仅 area_code=886 展示市集 FAB（兼容数字/字符串）
  const showMarketFab = logined && String(userInfo?.area_code ?? '') === '886'

  function requireLogin(then?: () => void) {
    if (!getStoredToken()) {
      setLoginOpen(true)
      return
    }
    then?.()
  }

  function handleTabClick(index: number) {
    requireLogin(() => {
      setTabIndex(index)
      setSortShow(false)
    })
  }

  function toggleAllSelect() {
    const next = !allSelect
    setList(prev => prev.map(item => ({
      ...item,
      selected: next,
      change_num: next ? item.num : item.change_num,
    })))
  }

  function toggleSelect(goodsId: number, casingBoxId?: number) {
    setList(prev => prev.map((item) => {
      const same = item.goods_id === goodsId
        && (item.casing_box_id ?? 0) === (casingBoxId ?? 0)
      if (!same) return item
      const selected = !item.selected
      return { ...item, selected, change_num: selected ? item.num : item.change_num }
    }))
  }

  function changeNum(goodsId: number, num: number, casingBoxId?: number) {
    setList(prev => prev.map((item) => {
      const same = item.goods_id === goodsId
        && (item.casing_box_id ?? 0) === (casingBoxId ?? 0)
      return same ? { ...item, change_num: num } : item
    }))
  }

  function handleCardClick(item: BagCardItem) {
    // 宝箱 Tab：未拆箱(5) / 盲盒(7) 打开开箱弹层
    if (tabIndex === 2 && (item.action_status === 5 || item.action_status === 7)) {
      setOpenTarget({
        action_status: Number(item.action_status),
        goods_id: item.goods_id,
        casing_box_id: item.casing_box_id,
        num: item.num,
        name: item.name,
      })
    }
  }

  function buildSelectedGoodsPayload() {
    return selectedList.map(item => ({
      goods_id: item.goods_id,
      name: item.name,
      cover_pic: item.cover_pic,
      recovery_price: item.recovery_price,
      change_num: item.change_num ?? item.num,
      num: item.num,
      is_presale: item.is_presale,
    }))
  }

  function handleMove(action: number) {
    if (selectedList.length === 0) {
      showToast('請選擇賞品')
      return
    }
    requireLogin(() => {
      void (async () => {
        const token = getStoredToken()
        if (!token) return
        try {
          const goods_data = JSON.stringify(selectedList.map(item => ({
            goods_id: item.goods_id,
            num: item.change_num ?? item.num,
          })))
          const res = await fetch('/api/client/prizeBag/lock', {
            method: 'POST',
            cache: 'no-store',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ action, goods_data }),
          })
          if (res.status === 401) {
            setLogined(false)
            setLoginOpen(true)
            return
          }
          const body = (await res.json()) as ApiResult<null>
          if (body.code !== 0) {
            showToast(body.msg || (action === 1 ? '移入失敗' : '移出失敗'))
            return
          }
          showToast(action === 1 ? '已移入保險箱' : '已移出保險箱')
          void loadList()
        }
        catch {
          showToast('系統繁忙,請稍後重試')
        }
      })()
    })
  }

  function handleDecompose() {
    if (selectedList.length === 0) {
      showToast('請選擇賞品')
      return
    }
    requireLogin(() => {
      saveBagGoodsData(buildSelectedGoodsPayload())
      router.push('/bag/decompose')
    })
  }

  function handleGive() {
    if (selectedList.length === 0) {
      showToast('請選擇賞品')
      return
    }
    showToast('贈送功能尚未接入')
  }

  function handleSend() {
    if (selectedList.length === 0) {
      showToast('請選擇賞品')
      return
    }
    if (selectedList.some(item => item.is_presale === 1)) {
      showToast('預售賞品暫不支持發貨')
      return
    }
    requireLogin(() => {
      saveBagGoodsData(buildSelectedGoodsPayload())
      router.push('/bag/express')
    })
  }

  function handleMarketFab() {
    requireLogin(() => showToast('市集頁尚未接入'))
  }

  return (
    <div className="hx-shell hx-bag-page">
      <div className="hx-bag-tabs">
        {TABS.map((tab, index) => (
          <button
            key={tab.label}
            type="button"
            className={`hx-bag-tab${tabIndex === index ? ' is-active' : ''}`}
            onClick={() => handleTabClick(index)}
          >
            <img src={tab.icon} alt="" />
            <span>{tab.label}</span>
            <i />
          </button>
        ))}
      </div>

      {logined ? (
        <>
          <div className="hx-bag-toolbar">
            <div className="hx-bag-total">共{bagTotal}個</div>
            <div className="hx-bag-toolbar-right">
              <button
                type="button"
                className="hx-bag-tool-btn"
                onClick={(e) => {
                  e.stopPropagation()
                  setSortShow(true)
                }}
              >
                <img className="hx-bag-tool-btn-bg" src="/static/images/bag-search-btn.png" alt="" />
                <span className="hx-bag-tool-btn-inner">
                  <img
                    src={sortValue === 'asc' ? '/static/images/bag-asc.png' : '/static/images/bag-desc.png'}
                    alt=""
                  />
                  <span>排序</span>
                </span>
              </button>
              <button
                type="button"
                className={`hx-bag-tool-btn${filterActive ? '' : ' is-muted'}`}
                onClick={() => setFilterOpen(true)}
              >
                <img className="hx-bag-tool-btn-bg" src="/static/images/bag-search-btn.png" alt="" />
                <span className="hx-bag-tool-btn-inner">
                  <img src="/static/images/bag-filter.png" alt="" />
                  <span>篩選</span>
                </span>
              </button>
            </div>

            {sortShow && (
              <div className="hx-bag-sort-wrap is-show">
                <div className="hx-bag-sort-bg" onClick={() => setSortShow(false)} />
                <div className="hx-bag-sort-content">
                  <div className="hx-bag-sort-list">
                    {SORT_OPTIONS.map(item => (
                      <button
                        key={item.value}
                        type="button"
                        className="hx-bag-sort-item"
                        onClick={() => {
                          setSortValue(item.value)
                          setSortShow(false)
                        }}
                      >
                        <span className={sortValue === item.value ? 'is-on' : ''}>{item.name}</span>
                        {sortValue === item.value && <span className="hx-bag-sort-check">✓</span>}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="hx-bag-scroll">
            <div className="hx-bag-list">
              {list.map(item => (
                <div
                  key={`${item.goods_id}-${item.casing_box_id ?? 0}`}
                  onClick={() => handleCardClick(item)}
                >
                  <BagCard
                    data={item}
                    isSelect={tabIndex !== 2}
                    onToggleSelect={() => toggleSelect(item.goods_id, item.casing_box_id)}
                    onChangeNum={num => changeNum(item.goods_id, num, item.casing_box_id)}
                  />
                </div>
              ))}
            </div>
            {loading && <div className="hx-bag-loading">加載中…</div>}
            {!loading && list.length === 0 && (
              <div className="hx-bag-empty">
                <img src="/static/images/custom-empty.png" alt="" />
                <span>暫無數據</span>
              </div>
            )}
          </div>

          {tabIndex !== 2 && (
            <div className="hx-bag-footer">
              <button type="button" className="hx-bag-all" onClick={toggleAllSelect}>
                <img
                  src={allSelect ? '/static/images/bag-select.png' : '/static/images/bag-unselect.png'}
                  alt=""
                />
                <span>全選</span>
              </button>
              <div className="hx-bag-footer-btns">
                {tabIndex === 0 && (
                  <>
                    <button
                      type="button"
                      className={`hx-bag-action${btnOther ? ' is-on' : ''}`}
                      onClick={() => handleMove(1)}
                    >
                      移入保險箱
                    </button>
                    {canDecompose && (
                      <button
                        type="button"
                        className={`hx-bag-action${btnOther ? ' is-on' : ''}`}
                        onClick={handleDecompose}
                      >
                        分解
                      </button>
                    )}
                    {canGive && (
                      <button
                        type="button"
                        className={`hx-bag-action${btnOther ? ' is-on' : ''}`}
                        onClick={handleGive}
                      >
                        贈送
                      </button>
                    )}
                    <button
                      type="button"
                      className={`hx-bag-action${btnSend ? ' is-on' : ''}`}
                      onClick={handleSend}
                    >
                      發貨
                    </button>
                  </>
                )}
                {tabIndex === 1 && (
                  <button
                    type="button"
                    className={`hx-bag-action${btnOther ? ' is-on' : ''}`}
                    onClick={() => handleMove(2)}
                  >
                    移出保險箱
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="hx-bag-login">
          <button type="button" className="hx-bag-login-btn" onClick={() => setLoginOpen(true)}>
            登入後查看
          </button>
        </div>
      )}

      {/* 市集入口：对齐 bag.vue wd-fab，代售页未迁仅 toast */}
      {showMarketFab && (
        <button type="button" className="hx-bag-market-fab" onClick={handleMarketFab}>
          <img src="/static/images/bag-yjds.png" alt="" />
          <span className="hx-bag-market-fab-label" data-text="市集">市集</span>
        </button>
      )}

      <BottomTabbar active="bag" />

      <BagFilter
        open={filterOpen}
        startTime={startTime}
        endTime={endTime}
        onClose={() => setFilterOpen(false)}
        onConfirm={(start, end) => {
          setStartTime(start)
          setEndTime(end)
          setFilterOpen(false)
        }}
        onToast={showToast}
      />

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={(user) => {
          setLoginOpen(false)
          setLogined(true)
          setUserInfo(user)
          void loadList()
        }}
      />

      <BagOpenModal
        open={!!openTarget}
        target={openTarget}
        onClose={() => setOpenTarget(null)}
        onOpened={() => { void loadList() }}
        onToast={showToast}
      />

      {toast && <div className="hx-toast">{toast}</div>}
    </div>
  )
}

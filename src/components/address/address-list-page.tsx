'use client'

import type { UIEvent } from 'react'
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`
const NAV_HEIGHT = 60
const PAGE_SIZE = 20

export type AddressItem = {
  address_id: number
  username: string
  phone: string
  city_id: number
  city: string
  district_id: number
  district: string
  detail: string
  is_default: number
}

function AddressListPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const fromExpress = searchParams.get('from') === 'express'
  const [loginOpen, setLoginOpen] = useState(false)
  const [list, setList] = useState<AddressItem[]>([])
  const [loading, setLoading] = useState(false)
  const [finished, setFinished] = useState(false)
  const [page, setPage] = useState(1)
  const [toast, setToast] = useState<string | null>(null)
  const [confirmItem, setConfirmItem] = useState<AddressItem | null>(null)
  const loadingRef = useRef(false)

  function showToast(message: string) {
    setToast(message)
    setTimeout(() => setToast(null), 1500)
  }

  const load = useCallback(async (pageNum: number, reset: boolean) => {
    if (loadingRef.current) return
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    loadingRef.current = true
    setLoading(true)
    try {
      const qs = new URLSearchParams({
        page: String(pageNum),
        page_size: String(PAGE_SIZE),
      })
      const res = await fetch(`/api/client/address/addressList?${qs}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.status === 401) {
        setLoginOpen(true)
        if (reset) setList([])
        setFinished(true)
        return
      }
      const json = (await res.json()) as ApiResult<{ total: number, list: AddressItem[] }>
      if (json.code !== 0 || !json.data) {
        if (reset) setList([])
        setFinished(true)
        return
      }
      const rows = json.data.list ?? []
      setList(prev => (reset ? rows : [...prev, ...rows]))
      setFinished(rows.length < PAGE_SIZE)
      setPage(pageNum)
    }
    catch {
      if (reset) setList([])
      setFinished(true)
    }
    finally {
      loadingRef.current = false
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(1, true)
  }, [load])

  function onScroll(e: UIEvent<HTMLDivElement>) {
    if (finished || loading) return
    const el = e.currentTarget
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 40) {
      void load(page + 1, false)
    }
  }

  // 來自發貨頁：選中後寫 sessionStorage 並返回
  function handleSelectAddress(item: AddressItem) {
    if (!fromExpress) return
    try {
      sessionStorage.setItem('selected_address', JSON.stringify(item))
    }
    catch {
      // sessionStorage 不可用时仍返回
    }
    router.back()
  }

  async function setDefaultAddress(item: AddressItem) {
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    try {
      const res = await fetch('/api/client/address/editAddress', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ...item, is_default: 1 }),
        cache: 'no-store',
      })
      const json = (await res.json()) as ApiResult<null>
      if (json.code === 0) {
        setList(prev => prev.map(it => ({
          ...it,
          is_default: it.address_id === item.address_id ? 1 : 0,
        })))
        showToast('設置成功')
      }
      else {
        showToast(json.msg || '設置失敗')
      }
    }
    catch {
      showToast('設置失敗')
    }
  }

  function handleSetDefault(item: AddressItem) {
    if (item.is_default === 1) return
    void setDefaultAddress(item)
  }

  async function delAddress(item: AddressItem) {
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    if (!item.address_id) {
      showToast('地址不存在')
      return
    }
    try {
      const res = await fetch('/api/client/address/delAddress', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ address_id: item.address_id }),
        cache: 'no-store',
      })
      const json = (await res.json()) as ApiResult<null>
      if (json.code === 0) {
        showToast('刪除成功')
        void load(1, true)
      }
      else {
        showToast(json.msg || '刪除失敗')
      }
    }
    catch {
      showToast('刪除失敗')
    }
  }

  function handleEdit(item: AddressItem) {
    try {
      sessionStorage.setItem('edit_address_data', JSON.stringify(item))
    }
    catch {
      // ignore
    }
    router.push('/address/detail')
  }

  function handleAdd() {
    try {
      sessionStorage.removeItem('edit_address_data')
    }
    catch {
      // ignore
    }
    router.push('/address/detail')
  }

  return (
    <div className="hx-shell" style={{ backgroundColor: '#fff', backgroundImage: 'none' }}>
      <header
        className="relative shrink-0"
        style={{
          boxSizing: 'content-box',
          height: NAV_HEIGHT,
          paddingTop: 'env(safe-area-inset-top)',
        }}
      >
        <div className="relative flex h-full items-center justify-center" style={{ paddingLeft: 15, paddingRight: 15 }}>
          <button
            type="button"
            onClick={() => router.back()}
            style={{
              position: 'absolute',
              left: 15,
              appearance: 'none',
              border: 'none',
              background: 'transparent',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: r(4),
              cursor: 'pointer',
              padding: 0,
            }}
          >
            <img src="/static/images/roll-back.png" alt="" style={{ width: 30, height: 30 }} />
            <span style={{ fontSize: 12, fontWeight: 600, lineHeight: 1 }}>返回</span>
          </button>
          <div style={{ fontSize: r(32), fontWeight: 700 }}>地址管理</div>
        </div>
      </header>

      <div className="hx-scroll" style={{ backgroundColor: '#F8F8F8', paddingBottom: 80 }} onScroll={onScroll}>
        <div style={{ padding: r(24), display: 'flex', flexDirection: 'column', gap: r(20) }}>
          {list.map(item => (
            <div
              key={item.address_id}
              role={fromExpress ? 'button' : undefined}
              onClick={() => handleSelectAddress(item)}
              style={{
                borderRadius: r(16),
                background: '#fff',
                padding: r(24),
                cursor: fromExpress ? 'pointer' : 'default',
              }}
            >
              <div
                className="flex items-center font-bold"
                style={{ gap: r(16), fontSize: r(28), color: '#191919' }}
              >
                <span>{item.username}</span>
                <span>{item.phone}</span>
                {item.is_default === 1 ? (
                  <span
                    style={{
                      fontSize: r(20),
                      fontWeight: 600,
                      color: '#000',
                      background: '#FFEA4B',
                      padding: `${r(4)} ${r(10)}`,
                      borderRadius: r(4),
                    }}
                  >
                    默認
                  </span>
                ) : null}
              </div>
              <div style={{ marginTop: r(24), fontSize: r(26), color: '#191919', lineHeight: 1.4 }}>
                {item.city}
                {' '}
                {item.district}
                {' '}
                {item.detail}
              </div>
              <div
                className="flex items-end justify-between"
                style={{ marginTop: r(26), gap: r(16) }}
                onClick={e => e.stopPropagation()}
              >
                <label
                  className="flex items-center"
                  style={{ gap: r(8), fontSize: r(24), cursor: 'pointer' }}
                >
                  <input
                    type="checkbox"
                    checked={item.is_default === 1}
                    onChange={() => handleSetDefault(item)}
                    style={{ width: r(28), height: r(28), accentColor: '#f00' }}
                  />
                  設為默認
                </label>
                <div className="flex" style={{ gap: r(24) }}>
                  <button
                    type="button"
                    onClick={() => setConfirmItem(item)}
                    style={{
                      appearance: 'none',
                      border: '1px solid #ddd',
                      background: '#f5f5f5',
                      padding: `${r(10)} ${r(24)}`,
                      borderRadius: r(8),
                      fontSize: r(24),
                      cursor: 'pointer',
                    }}
                  >
                    刪除
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEdit(item)}
                    style={{
                      appearance: 'none',
                      border: '1px solid #ddd',
                      background: '#f5f5f5',
                      padding: `${r(10)} ${r(24)}`,
                      borderRadius: r(8),
                      fontSize: r(24),
                      cursor: 'pointer',
                    }}
                  >
                    編輯
                  </button>
                </div>
              </div>
            </div>
          ))}

          {loading && list.length === 0 ? (
            <div className="text-center text-[#999]" style={{ padding: r(40), fontSize: r(24) }}>
              載入中…
            </div>
          ) : null}
          {!loading && list.length === 0 ? (
            <div className="text-center text-[#999]" style={{ padding: r(40), fontSize: r(24) }}>
              暫無資料
            </div>
          ) : null}
        </div>
      </div>

      <div
        className="shrink-0 bg-white"
        style={{ padding: `${r(24)} ${r(24)} ${r(40)}` }}
      >
        <button
          type="button"
          onClick={handleAdd}
          className="w-full font-semibold"
          style={{
            height: r(88),
            borderRadius: r(12),
            background: '#FFEA4B',
            border: 'none',
            fontSize: r(28),
            cursor: 'pointer',
          }}
        >
          新建地址
        </button>
      </div>

      {confirmItem ? (
        <div
          className="hx-overlay"
          onClick={() => setConfirmItem(null)}
        >
          <div
            className="bg-white"
            style={{
              width: '80%',
              maxWidth: 320,
              borderRadius: r(16),
              padding: r(32),
            }}
            onClick={e => e.stopPropagation()}
          >
            <div className="font-bold text-center" style={{ fontSize: r(28) }}>確定刪除嗎？</div>
            <div style={{ marginTop: r(16), fontSize: r(24), color: '#666', lineHeight: 1.5 }}>
              {confirmItem.username}
              {' '}
              {confirmItem.phone}
              {' '}
              {confirmItem.city}
              {' '}
              {confirmItem.district}
              {' '}
              {confirmItem.detail}
            </div>
            <div className="flex" style={{ marginTop: r(32), gap: r(16) }}>
              <button
                type="button"
                onClick={() => setConfirmItem(null)}
                style={{
                  flex: 1,
                  height: r(72),
                  borderRadius: r(12),
                  border: '1px solid #ddd',
                  background: '#fff',
                  fontSize: r(26),
                  cursor: 'pointer',
                }}
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  const item = confirmItem
                  setConfirmItem(null)
                  void delAddress(item)
                }}
                style={{
                  flex: 1,
                  height: r(72),
                  borderRadius: r(12),
                  border: 'none',
                  background: '#FFEA4B',
                  fontSize: r(26),
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                確定
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => {
          setLoginOpen(false)
          void load(1, true)
        }}
      />

      {toast ? <div className="hx-toast">{toast}</div> : null}
    </div>
  )
}

export function AddressListPage() {
  return (
    <Suspense fallback={<div className="hx-shell" style={{ background: '#fff' }} />}>
      <AddressListPageInner />
    </Suspense>
  )
}

'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import { BagCard } from '@/components/bag/bag-card'
import {
  type BagGoodsPayload,
  clearBagGoodsData,
  readBagGoodsData,
} from '@/components/bag/bag-goods-storage'
import { LimitedPreviewModal } from '@/components/pay/preview-modal'
import { RechargeModal } from '@/components/pay/recharge-modal'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`
const PLATFORM_COIN = '水晶'

type AddressItem = {
  address_id: number
  username: string
  phone: string
  city: string
  district: string
  detail: string
  is_default: number
  city_id?: number
  district_id?: number
}

type ExpressPreview = {
  default_address: AddressItem | null
  freight_price: number
}

export function BagExpressPage() {
  const router = useRouter()
  const [loginOpen, setLoginOpen] = useState(false)
  const [addressPickerOpen, setAddressPickerOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [rechargeOpen, setRechargeOpen] = useState(false)
  const [goods, setGoods] = useState<BagGoodsPayload[]>([])
  const [express, setExpress] = useState<ExpressPreview>({ default_address: null, freight_price: 0 })
  const [addressList, setAddressList] = useState<AddressItem[]>([])
  const [toast, setToast] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const lockRef = useRef(false)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [form, setForm] = useState({
    username: '',
    phone: '',
    city: '',
    district: '',
    detail: '',
    is_default: 1,
  })

  function showToast(message: string) {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 1800)
  }

  const totalPrice = useMemo(
    () => goods.reduce((sum, item) => sum + Number(item.recovery_price || 0) * Number(item.change_num || 0), 0),
    [goods],
  )

  const goodsDataStr = useMemo(
    () => JSON.stringify(goods.map(item => ({ goods_id: item.goods_id, num: item.change_num }))),
    [goods],
  )

  const loadPreview = useCallback(async (list: BagGoodsPayload[]) => {
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    setLoading(true)
    try {
      const goods_data = JSON.stringify(list.map(item => ({ goods_id: item.goods_id, num: item.change_num })))
      const res = await fetch('/api/client/prizeBag/expressPreview', {
        method: 'POST',
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ goods_data }),
      })
      if (res.status === 401) {
        setLoginOpen(true)
        return
      }
      const body = (await res.json()) as ApiResult<ExpressPreview>
      if (body.code !== 0 || !body.data) {
        showToast(body.msg || '預覽失敗')
        return
      }
      setExpress({
        default_address: body.data.default_address,
        freight_price: Number(body.data.freight_price ?? 0),
      })
    }
    catch {
      showToast('系統繁忙,請稍後重試')
    }
    finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const list = readBagGoodsData()
    if (list.length === 0) {
      showToast('請選擇賞品')
      router.replace('/bag')
      return
    }
    setGoods(list)
    void loadPreview(list)
  }, [router, loadPreview])

  async function loadAddressList() {
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    const res = await fetch('/api/client/address/addressList?page=1&page_size=50', {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${token}` },
    })
    if (res.status === 401) {
      setLoginOpen(true)
      return
    }
    const body = (await res.json()) as ApiResult<{ list: AddressItem[] }>
    if (body.code === 0 && body.data) setAddressList(body.data.list ?? [])
  }

  async function handleCreateAddress() {
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    if (!form.username.trim() || !form.phone.trim() || !form.city.trim() || !form.district.trim() || !form.detail.trim()) {
      showToast('請填寫完整地址')
      return
    }
    const res = await fetch('/api/client/address/createAddress', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        username: form.username.trim(),
        phone: form.phone.trim(),
        city: form.city.trim(),
        district: form.district.trim(),
        detail: form.detail.trim(),
        city_id: 0,
        district_id: 0,
        is_default: form.is_default,
      }),
    })
    const body = (await res.json()) as ApiResult<{ address_id: number }>
    if (body.code !== 0) {
      showToast(body.msg || '新增失敗')
      return
    }
    setCreateOpen(false)
    setAddressPickerOpen(false)
    await loadPreview(goods)
    showToast('地址已新增')
  }

  function handleSubmit() {
    if (lockRef.current) return
    if (goods.length === 0) {
      showToast('請選擇賞品')
      return
    }
    if (!express.default_address?.address_id) {
      showToast('請先添加收貨地址')
      return
    }
    if (express.freight_price > 0) {
      showToast('現金支付尚未接入')
      return
    }
    lockRef.current = true
    setPreviewOpen(true)
    window.setTimeout(() => { lockRef.current = false }, 800)
  }

  const addr = express.default_address
  const submitLabel = express.freight_price > 0
    ? `需支付郵費 NT$${express.freight_price}`
    : '立即發貨'

  return (
    <div className="hx-shell flex flex-col" style={{ background: '#F8F8F8' }}>
      <header
        className="relative shrink-0 bg-white"
        style={{
          boxSizing: 'content-box',
          height: 44,
          paddingTop: 'env(safe-area-inset-top)',
        }}
      >
        <div className="relative flex h-full items-center justify-center">
          <button
            type="button"
            onClick={() => router.back()}
            style={{
              appearance: 'none',
              border: 'none',
              background: 'transparent',
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              padding: 8,
              cursor: 'pointer',
            }}
          >
            <img src="/static/images/roll-back.png" alt="" style={{ width: 24, height: 24 }} />
          </button>
          <div style={{ fontSize: 16, fontWeight: 700 }}>發貨</div>
        </div>
      </header>

      {/* 地址 — 对齐旧版 rounded-16rpx / 默認标签 / 請選擇地址 */}
      <div style={{ padding: r(24) }}>
        <button
          type="button"
          onClick={() => {
            void loadAddressList().then(() => setAddressPickerOpen(true))
          }}
          className="flex w-full items-center justify-between bg-white text-left"
          style={{
            borderRadius: r(16),
            padding: r(24),
            border: 'none',
            cursor: 'pointer',
          }}
        >
          <div className="flex min-w-0 flex-1 flex-col" style={{ gap: r(20), paddingRight: r(24) }}>
            {addr?.address_id
              ? (
                  <>
                    <div
                      className="flex items-center"
                      style={{ gap: r(16), fontSize: r(28), fontWeight: 700, color: '#191919', lineHeight: 1 }}
                    >
                      <span style={{ lineHeight: 1 }}>{addr.username}</span>
                      <span style={{ lineHeight: 1 }}>{addr.phone}</span>
                      {Number(addr.is_default) === 1 && (
                        <span
                          style={{
                            background: '#FFEA4B',
                            color: '#000',
                            fontSize: r(20),
                            padding: `${r(4)} ${r(10)}`,
                            borderRadius: 4,
                            fontWeight: 600,
                            lineHeight: 1.2,
                          }}
                        >
                          默認
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: r(26), color: '#191919', lineHeight: 1.4 }}>
                      {addr.city}
                      {' '}
                      {addr.district}
                      {' '}
                      {addr.detail}
                    </div>
                  </>
                )
              : (
                  <div className="flex items-baseline" style={{ gap: r(10), color: '#191919', fontSize: r(28) }}>
                    <span style={{ fontSize: r(28), lineHeight: 1 }}>+</span>
                    <span style={{ lineHeight: 1 }}>請選擇地址</span>
                  </div>
                )}
          </div>
          <span style={{ color: '#191919', fontSize: r(24), flexShrink: 0 }}>›</span>
        </button>
      </div>

      {/* 賞品列表 — 旧版 card-bag，无「賞品(n)」标题 */}
      <div className="min-h-0 flex-1 overflow-hidden" style={{ padding: `0 ${r(24)} ${r(24)}` }}>
        <div
          className="h-full overflow-y-auto bg-white"
          style={{ borderRadius: r(16) }}
        >
          <div className="flex flex-col" style={{ gap: r(16), padding: r(24) }}>
            {goods.map(item => (
              <BagCard
                key={item.goods_id}
                data={{
                  goods_id: item.goods_id,
                  name: item.name,
                  cover_pic: item.cover_pic,
                  recovery_price: item.recovery_price,
                  is_presale: item.is_presale,
                  num: item.change_num,
                  change_num: item.change_num,
                  selected: false,
                }}
                isSelect={false}
                onToggleSelect={() => {}}
                onChangeNum={() => {}}
              />
            ))}
          </div>
        </div>
      </div>

      {/* 底栏 — 總價值 + 立即發貨 / 需支付郵費 */}
      <div
        className="shrink-0 bg-white"
        style={{ padding: `${r(24)} ${r(24)} calc(${r(24)} + env(safe-area-inset-bottom))` }}
      >
        <div className="flex items-center justify-between" style={{ gap: r(16) }}>
          <div className="flex items-baseline" style={{ flex: 2, minWidth: 0 }}>
            <span style={{ fontSize: r(20), color: '#000' }}>總價值：</span>
            <span
              style={{
                fontFamily: 'Outfit, OutfitMedium, sans-serif',
                fontSize: r(30),
                color: '#FF9F07',
                fontWeight: 600,
              }}
            >
              {totalPrice}
              <span style={{ fontSize: r(20) }}>{PLATFORM_COIN}</span>
            </span>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={handleSubmit}
            style={{
              flex: 1,
              height: 40,
              border: 'none',
              borderRadius: 999,
              background: '#F8CB10',
              color: '#000',
              fontSize: r(26),
              fontWeight: 700,
              opacity: loading ? 0.6 : 1,
              cursor: loading ? 'not-allowed' : 'pointer',
              whiteSpace: 'nowrap',
              padding: `0 ${r(16)}`,
            }}
          >
            {submitLabel}
          </button>
        </div>
      </div>

      {addressPickerOpen && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 960, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'flex-end' }}
          onClick={() => setAddressPickerOpen(false)}
        >
          <div
            className="w-full bg-white"
            style={{ maxHeight: '70vh', borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingBottom: 'env(safe-area-inset-bottom)' }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ padding: 16, textAlign: 'center', fontWeight: 700 }}>選擇地址</div>
            <div style={{ maxHeight: '45vh', overflowY: 'auto', padding: 16 }}>
              {addressList.length === 0 && (
                <div style={{ textAlign: 'center', color: '#999', padding: 24 }}>暫無地址</div>
              )}
              {addressList.map(item => (
                <button
                  key={item.address_id}
                  type="button"
                  onClick={() => {
                    setExpress(prev => ({ ...prev, default_address: item }))
                    setAddressPickerOpen(false)
                  }}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    border: item.address_id === addr?.address_id ? '1px solid #F8CB10' : '1px solid #eee',
                    borderRadius: 8,
                    background: item.address_id === addr?.address_id ? '#FFF8C5' : '#fff',
                    padding: 12,
                    marginBottom: 10,
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ fontWeight: 600 }}>
                    {item.username}
                    {' '}
                    {item.phone}
                  </div>
                  <div style={{ fontSize: 13, color: '#666', marginTop: 4 }}>
                    {item.city}
                    {' '}
                    {item.district}
                    {' '}
                    {item.detail}
                  </div>
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 12, padding: 16 }}>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                style={{
                  flex: 1,
                  height: 40,
                  borderRadius: 999,
                  border: 'none',
                  background: '#F8CB10',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                新增地址
              </button>
            </div>
          </div>
        </div>
      )}

      {createOpen && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 970, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'flex-end' }}
          onClick={() => setCreateOpen(false)}
        >
          <div
            className="w-full bg-white"
            style={{ borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ textAlign: 'center', fontWeight: 700, marginBottom: 12 }}>新增地址</div>
            {([
              ['username', '收件人'],
              ['phone', '手機號'],
              ['city', '城市'],
              ['district', '地區'],
              ['detail', '詳細地址'],
            ] as const).map(([key, label]) => (
              <label key={key} style={{ display: 'block', marginBottom: 10, fontSize: 13, color: '#666' }}>
                {label}
                <input
                  value={form[key]}
                  onChange={e => setForm(prev => ({ ...prev, [key]: e.target.value }))}
                  style={{
                    display: 'block',
                    width: '100%',
                    marginTop: 4,
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid #ddd',
                    fontSize: 14,
                  }}
                />
              </label>
            ))}
            <label className="flex items-center gap-2" style={{ fontSize: 14, marginBottom: 12 }}>
              <input
                type="checkbox"
                checked={form.is_default === 1}
                onChange={e => setForm(prev => ({ ...prev, is_default: e.target.checked ? 1 : 0 }))}
              />
              設為默認地址
            </label>
            <button
              type="button"
              onClick={() => void handleCreateAddress()}
              style={{
                width: '100%',
                height: 44,
                border: 'none',
                borderRadius: 999,
                background: '#F8CB10',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              保存
            </button>
          </div>
        </div>
      )}

      <LimitedPreviewModal
        open={previewOpen}
        mode="FREIGHT"
        unit="運費"
        params={previewOpen && addr?.address_id
          ? { address_id: addr.address_id, goods_data: goodsDataStr }
          : null}
        onClose={() => setPreviewOpen(false)}
        onNeedLogin={() => {
          setPreviewOpen(false)
          setLoginOpen(true)
        }}
        onNeedRecharge={() => setRechargeOpen(true)}
        onSuccess={() => {
          clearBagGoodsData()
          showToast('發貨成功')
          window.setTimeout(() => router.replace('/bag'), 800)
        }}
        onToast={showToast}
      />

      <RechargeModal
        open={rechargeOpen}
        onClose={() => setRechargeOpen(false)}
        onNeedLogin={() => {
          setRechargeOpen(false)
          setLoginOpen(true)
        }}
        onToast={showToast}
      />

      <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} onLoggedIn={() => setLoginOpen(false)} />
      {toast && <div className="hx-toast">{toast}</div>}
    </div>
  )
}

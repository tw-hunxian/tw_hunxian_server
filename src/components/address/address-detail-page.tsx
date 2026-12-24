'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import type { DistrictNode } from '@/lib/client/district-data'
import type { ApiResult } from '@/lib/response'
import type { AddressItem } from '@/components/address/address-list-page'

const r = (value: number) => `calc(${value} * var(--rpx))`
const NAV_HEIGHT = 60

type FormModel = {
  address_id: number
  username: string
  phone: string
  city: string
  city_id: number
  district: string
  district_id: number
  detail: string
  is_default: number
}

const EMPTY_FORM: FormModel = {
  address_id: 0,
  username: '',
  phone: '',
  city: '',
  city_id: 0,
  district: '',
  district_id: 0,
  detail: '',
  is_default: 0,
}

export function AddressDetailPage() {
  const router = useRouter()
  const [loginOpen, setLoginOpen] = useState(false)
  const [model, setModel] = useState<FormModel>(EMPTY_FORM)
  const [area, setArea] = useState<DistrictNode[]>([])
  const [pickerOpen, setPickerOpen] = useState(false)
  const [cityIdx, setCityIdx] = useState(0)
  const [districtIdx, setDistrictIdx] = useState(0)
  const [toast, setToast] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  function showToast(message: string) {
    setToast(message)
    setTimeout(() => setToast(null), 1500)
  }

  const addressText = useMemo(() => {
    if (model.city && model.district) return `${model.city} ${model.district}`
    return ''
  }, [model.city, model.district])

  const districts = area[cityIdx]?.children ?? []

  useEffect(() => {
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }

    // 编辑态：从列表页写入的 sessionStorage 恢复
    try {
      const raw = sessionStorage.getItem('edit_address_data')
      if (raw) {
        const data = JSON.parse(raw) as AddressItem
        setModel({
          address_id: Number(data.address_id) || 0,
          username: data.username || '',
          phone: data.phone || '',
          city: data.city || '',
          city_id: Number(data.city_id) || 0,
          district: data.district || '',
          district_id: Number(data.district_id) || 0,
          detail: data.detail || '',
          is_default: Number(data.is_default) || 0,
        })
        sessionStorage.removeItem('edit_address_data')
      }
    }
    catch {
      // ignore
    }

    void (async () => {
      try {
        const res = await fetch('/api/client/address/districtList', {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` },
        })
        if (res.status === 401) {
          setLoginOpen(true)
          return
        }
        const json = (await res.json()) as ApiResult<DistrictNode[]>
        if (json.code === 0 && Array.isArray(json.data)) {
          setArea(json.data)
        }
      }
      catch {
        // ignore
      }
    })()
  }, [])

  // 有市区数据后，按已选 city_id / district_id 对齐 picker 下标
  useEffect(() => {
    if (area.length === 0) return
    const cIdx = Math.max(0, area.findIndex(c => c.value === model.city_id))
    const safeCityIdx = cIdx >= 0 ? cIdx : 0
    setCityIdx(safeCityIdx)
    const dList = area[safeCityIdx]?.children ?? []
    const dIdx = Math.max(0, dList.findIndex(d => d.value === model.district_id))
    setDistrictIdx(dIdx >= 0 ? dIdx : 0)
  }, [area, model.city_id, model.district_id])

  function openPicker() {
    if (area.length === 0) {
      showToast('地區資料載入中')
      return
    }
    setPickerOpen(true)
  }

  function confirmPicker() {
    const city = area[cityIdx]
    const district = city?.children?.[districtIdx]
    if (!city || !district) {
      showToast('請選擇地址')
      return
    }
    setModel(prev => ({
      ...prev,
      city: city.label,
      city_id: city.value,
      district: district.label,
      district_id: district.value,
    }))
    setPickerOpen(false)
  }

  async function saveAddress() {
    if (!model.username.trim()) {
      showToast('請輸入收貨人姓名')
      return
    }
    if (!model.phone.trim()) {
      showToast('請輸入聯係電話')
      return
    }
    if (!model.city_id || !model.district_id) {
      showToast('請選擇地址')
      return
    }
    if (!model.detail.trim()) {
      showToast('請輸入詳細地址')
      return
    }

    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }

    setSaving(true)
    try {
      const isEdit = model.address_id > 0
      const url = isEdit
        ? '/api/client/address/editAddress'
        : '/api/client/address/createAddress'
      const body = isEdit
        ? { ...model }
        : {
            username: model.username,
            phone: model.phone,
            city_id: model.city_id,
            city: model.city,
            district_id: model.district_id,
            district: model.district,
            detail: model.detail,
            is_default: model.is_default,
          }
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
        cache: 'no-store',
      })
      const json = (await res.json()) as ApiResult<null>
      if (json.code === 0) {
        showToast('保存成功')
        setTimeout(() => router.back(), 800)
      }
      else {
        showToast(json.msg || '保存失敗')
      }
    }
    catch {
      showToast('保存失敗')
    }
    finally {
      setSaving(false)
    }
  }

  return (
    <div className="hx-shell" style={{ backgroundColor: '#F8F8F8', backgroundImage: 'none' }}>
      <header
        className="relative shrink-0 bg-white"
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

      <div className="hx-scroll">
        <div style={{ padding: r(24) }}>
          <div
            className="overflow-hidden bg-white"
            style={{ borderRadius: 10 }}
          >
            {(
              [
                { key: 'username' as const, label: '收貨人', placeholder: '請輸入收貨人姓名' },
                { key: 'phone' as const, label: '聯係電話', placeholder: '請輸入聯係電話' },
              ] as const
            ).map(field => (
              <div
                key={field.key}
                className="flex items-center"
                style={{
                  borderBottom: '1px solid #f0f0f0',
                  padding: `${r(24)} ${r(24)}`,
                  gap: r(16),
                }}
              >
                <div style={{ width: r(160), fontSize: r(28), flexShrink: 0 }}>{field.label}</div>
                <input
                  value={model[field.key]}
                  onChange={e => setModel(prev => ({ ...prev, [field.key]: e.target.value }))}
                  placeholder={field.placeholder}
                  className="flex-1 outline-none"
                  style={{ border: 'none', background: 'transparent', fontSize: r(28) }}
                />
              </div>
            ))}

            <button
              type="button"
              onClick={openPicker}
              className="flex w-full items-center"
              style={{
                appearance: 'none',
                border: 'none',
                background: 'transparent',
                borderBottom: '1px solid #f0f0f0',
                padding: `${r(24)} ${r(24)}`,
                gap: r(16),
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <div style={{ width: r(160), fontSize: r(28), flexShrink: 0 }}>地址</div>
              <div
                className="flex-1"
                style={{ fontSize: r(28), color: addressText ? '#000' : '#999' }}
              >
                {addressText || '請選擇地址'}
              </div>
            </button>

            <div
              className="flex"
              style={{
                borderBottom: '1px solid #f0f0f0',
                padding: `${r(24)} ${r(24)}`,
                gap: r(16),
              }}
            >
              <div style={{ width: r(160), fontSize: r(28), flexShrink: 0, paddingTop: r(8) }}>詳細地址</div>
              <textarea
                value={model.detail}
                onChange={e => setModel(prev => ({ ...prev, detail: e.target.value.slice(0, 100) }))}
                placeholder="請輸入詳細地址"
                rows={3}
                className="flex-1 outline-none resize-none"
                style={{ border: 'none', background: 'transparent', fontSize: r(28) }}
              />
            </div>

            <div
              className="flex items-center justify-between"
              style={{ padding: `${r(24)} ${r(24)}` }}
            >
              <div style={{ fontSize: r(28) }}>是否默認</div>
              <button
                type="button"
                onClick={() => setModel(prev => ({ ...prev, is_default: prev.is_default === 1 ? 0 : 1 }))}
                style={{
                  width: r(88),
                  height: r(48),
                  borderRadius: r(24),
                  border: 'none',
                  background: model.is_default === 1 ? '#FFEA4B' : '#ddd',
                  position: 'relative',
                  cursor: 'pointer',
                  padding: 0,
                }}
                aria-label="是否默認"
              >
                <span
                  style={{
                    position: 'absolute',
                    top: r(4),
                    left: model.is_default === 1 ? r(44) : r(4),
                    width: r(40),
                    height: r(40),
                    borderRadius: '50%',
                    background: '#fff',
                    transition: 'left 0.2s',
                  }}
                />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="shrink-0" style={{ padding: `${r(24)} ${r(24)} ${r(40)}` }}>
        <button
          type="button"
          disabled={saving}
          onClick={() => void saveAddress()}
          className="w-full font-semibold"
          style={{
            height: r(88),
            borderRadius: r(12),
            background: '#FFEA4B',
            border: 'none',
            fontSize: r(28),
            cursor: saving ? 'wait' : 'pointer',
            opacity: saving ? 0.7 : 1,
          }}
        >
          保存
        </button>
      </div>

      {pickerOpen ? (
        <div className="hx-overlay" style={{ alignItems: 'flex-end' }} onClick={() => setPickerOpen(false)}>
          <div
            className="w-full bg-white"
            style={{ borderRadius: `${r(24)} ${r(24)} 0 0`, maxHeight: '60vh' }}
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between" style={{ padding: r(24) }}>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                style={{ appearance: 'none', border: 'none', background: 'transparent', fontSize: r(28), color: '#999', cursor: 'pointer' }}
              >
                取消
              </button>
              <div style={{ fontSize: r(28), fontWeight: 600 }}>選擇地址</div>
              <button
                type="button"
                onClick={confirmPicker}
                style={{ appearance: 'none', border: 'none', background: 'transparent', fontSize: r(28), color: '#000', fontWeight: 600, cursor: 'pointer' }}
              >
                確定
              </button>
            </div>
            <div className="flex" style={{ height: r(400) }}>
              <div className="flex-1 overflow-y-auto" style={{ borderRight: '1px solid #f0f0f0' }}>
                {area.map((city, idx) => (
                  <button
                    key={city.value}
                    type="button"
                    onClick={() => {
                      setCityIdx(idx)
                      setDistrictIdx(0)
                    }}
                    style={{
                      display: 'block',
                      width: '100%',
                      appearance: 'none',
                      border: 'none',
                      background: idx === cityIdx ? '#fffbe6' : 'transparent',
                      padding: `${r(24)} ${r(20)}`,
                      fontSize: r(26),
                      fontWeight: idx === cityIdx ? 600 : 400,
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    {city.label}
                  </button>
                ))}
              </div>
              <div className="flex-1 overflow-y-auto">
                {districts.map((d, idx) => (
                  <button
                    key={d.value}
                    type="button"
                    onClick={() => setDistrictIdx(idx)}
                    style={{
                      display: 'block',
                      width: '100%',
                      appearance: 'none',
                      border: 'none',
                      background: idx === districtIdx ? '#fffbe6' : 'transparent',
                      padding: `${r(24)} ${r(20)}`,
                      fontSize: r(26),
                      fontWeight: idx === districtIdx ? 600 : 400,
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => setLoginOpen(false)}
      />

      {toast ? <div className="hx-toast">{toast}</div> : null}
    </div>
  )
}

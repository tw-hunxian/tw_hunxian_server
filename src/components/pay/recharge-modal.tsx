'use client'

import type { CSSProperties, ReactNode } from 'react'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'
import type { ApiResult } from '@/lib/response'
import { COIN_UNIT } from '@/lib/home-mock'

const r = (value: number) => `calc(${value} * var(--rpx))`
const fontOutfit: CSSProperties = { fontFamily: 'var(--font-outfit)' }
const AGREED_KEY = 'hx_order_agreed' // 与玩法 preview-modal 共用

type RechargeOptionItem = {
  recharge_options_id: number
  recharge_options: number
  gift_options: number
  status: number
}

type CashPayChannel = {
  pay_channel: string
  name: string
}

// 对齐旧 usePay.payTypeMapCn（储值仅用现金通道 is_integral=0）
const PAY_TYPE_MAP_CN: Record<string, string> = {
  mini_program: '微信支付',
  tong_lian: '通联支付',
  tong_zhi: '通吱付',
  easy: '易生支付',
  app_alipay: '支付宝支付',
  wap_alipay: '支付宝',
  ec: 'ECPay',
  line: 'LINE Pay',
  payuni: 'PAYUNi',
  jko: 'JKOPAY',
  tappay: 'TapPay',
  usdt: 'USDT',
  perfect: 'VISA/MasterCard',
  maicoin: 'MaiCoin',
}

// 对齐旧 payChannelInvoiceMap：需填发票的现金通道
const PAY_CHANNEL_NEEDS_INVOICE = new Set(['ec', 'line', 'payuni', 'jko', 'tappay', 'maicoin'])

const INVOICE_TYPE_MAP: Record<number, string> = {
  1: '電子發票-電子郵箱',
  2: '電子發票-手機條碼',
  3: '捐贈發票',
}

// 对齐旧 GlobalService::$donateFund（donateFundList 暂未迁接口，先内置）
const DONATE_FUNDS = [
  { fund_id: 1, fund_name: '家扶基金會', love_code: '024' },
  { fund_id: 2, fund_name: '創世基金會', love_code: '919' },
  { fund_id: 3, fund_name: '華山基金會', love_code: '111' },
  { fund_id: 4, fund_name: '台灣世界展望會', love_code: '7000' },
  { fund_id: 5, fund_name: '伊甸基金會', love_code: '25885' },
  { fund_id: 6, fund_name: '勵馨基金會', love_code: '9118595' },
  { fund_id: 7, fund_name: '球芽基金', love_code: '5216' },
  { fund_id: 8, fund_name: '蘋果慈善基金會', love_code: '240245' },
  { fund_id: 9, fund_name: '弘道老人福利基金會', love_code: '590' },
  { fund_id: 10, fund_name: '喜憨兒基金會', love_code: '88432' },
]

const RATIO = 1 // 对齐旧 child-recharge ratio 默认 1：NT$1 = 1 平台币

function readBool(key: string, fallback: boolean) {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return fallback
    return raw === '1'
  }
  catch {
    return fallback
  }
}

function writeBool(key: string, value: boolean) {
  try {
    localStorage.setItem(key, value ? '1' : '0')
  }
  catch {
    // ignore
  }
}

function divideGold(fen: number) {
  return Math.trunc(fen / 100).toLocaleString('en-US')
}

function ratioGold(fen: number, ratio: number) {
  return String(Math.trunc((fen / 100) * ratio))
}

function normalizePayChannel(raw: unknown): string[] {
  if (!raw) return []
  if (Array.isArray(raw)) {
    return raw.map(String).map(s => s.trim().toLowerCase()).filter(Boolean)
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    // 兼容 JSON 数组字符串，如 ["payuni","ec"]
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed) as unknown
        if (Array.isArray(parsed)) {
          return parsed.map(String).map(s => s.trim().toLowerCase()).filter(Boolean)
        }
      }
      catch {
        // fall through to comma split
      }
    }
    return trimmed.split(/[,，]/).map(s => s.trim().toLowerCase()).filter(Boolean)
  }
  return []
}

function toCashChannels(raw: unknown): CashPayChannel[] {
  return normalizePayChannel(raw).map(code => ({
    pay_channel: code,
    name: PAY_TYPE_MAP_CN[code] || code,
  }))
}

function channelNeedsInvoice(payChannel: string) {
  return PAY_CHANNEL_NEEDS_INVOICE.has(payChannel)
}

function CheckRow({
  checked,
  onToggle,
  children,
}: {
  checked: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onToggle()
      }}
      style={{
        width: 'fit-content',
        display: 'flex',
        alignItems: 'center',
        gap: r(12),
        cursor: 'pointer',
        userSelect: 'none',
      }}
    >
      <img
        src={checked ? '/static/images/order-select.png' : '/static/images/order-unselect.png'}
        alt=""
        style={{ width: r(30), height: r(30), display: 'block', flexShrink: 0 }}
      />
      <div style={{ fontSize: r(22), color: '#999999', lineHeight: 1 }}>{children}</div>
    </div>
  )
}

export function RechargeModal({
  open,
  unit = COIN_UNIT,
  onClose,
  onNeedLogin,
  onToast,
}: {
  open: boolean
  unit?: string
  onClose: () => void
  onNeedLogin: () => void
  onToast: (msg: string) => void
}) {
  const [list, setList] = useState<RechargeOptionItem[]>([])
  const [loading, setLoading] = useState(false)
  const [selectedId, setSelectedId] = useState(0)
  const [selectedPrice, setSelectedPrice] = useState('')
  const [cashChannels, setCashChannels] = useState<CashPayChannel[]>([])
  const [payChannel, setPayChannel] = useState('')
  const [channelPickerOpen, setChannelPickerOpen] = useState(false)
  const [invoicePickerOpen, setInvoicePickerOpen] = useState(false)
  const [invoiceType, setInvoiceType] = useState(1)
  const [invoiceValue, setInvoiceValue] = useState('')
  const [invoiceDraftType, setInvoiceDraftType] = useState(1)
  const [invoiceDraftValue, setInvoiceDraftValue] = useState('')
  const [agreed, setAgreed] = useState(true)
  const onCloseRef = useRef(onClose)
  const onNeedLoginRef = useRef(onNeedLogin)
  const onToastRef = useRef(onToast)

  useEffect(() => { onCloseRef.current = onClose }, [onClose])
  useEffect(() => { onNeedLoginRef.current = onNeedLogin }, [onNeedLogin])
  useEffect(() => { onToastRef.current = onToast }, [onToast])

  useEffect(() => {
    if (!open) {
      setList([])
      setSelectedId(0)
      setSelectedPrice('')
      setCashChannels([])
      setPayChannel('')
      setChannelPickerOpen(false)
      setInvoicePickerOpen(false)
      setInvoiceType(1)
      setInvoiceValue('')
      setLoading(false)
      return
    }

    setAgreed(readBool(AGREED_KEY, true))

    let cancelled = false
    setLoading(true)
    const token = getStoredToken()
    if (!token) {
      onNeedLoginRef.current()
      onCloseRef.current()
      return
    }

    const headers = { Authorization: `Bearer ${token}` }

    void Promise.all([
      fetch('/api/client/recharge/getUserRechargeOPtions?page=1&page_size=50', {
        cache: 'no-store',
        headers,
      }).then(async (res) => {
        if (res.status === 401) return { unauthorized: true as const, list: [] as RechargeOptionItem[] }
        const body = (await res.json()) as ApiResult<{ list: RechargeOptionItem[] }>
        if (body.code !== 0 || !body.data) {
          onToastRef.current(body.msg || '加載失敗')
          return { unauthorized: false as const, list: [] as RechargeOptionItem[] }
        }
        return { unauthorized: false as const, list: body.data.list ?? [] }
      }),
      fetch('/api/client/global/initConfig', {
        cache: 'no-store',
        headers,
      }).then(async (res) => {
        const body = (await res.json()) as ApiResult<{ app_pay_channel?: string | string[] }>
        if (body.code !== 0 || !body.data) return [] as CashPayChannel[]
        return toCashChannels(body.data.app_pay_channel)
      }).catch(() => [] as CashPayChannel[]),
    ])
      .then(([optionsRes, channels]) => {
        if (cancelled) return
        if (optionsRes.unauthorized) {
          onNeedLoginRef.current()
          onCloseRef.current()
          return
        }
        setList(optionsRes.list)
        setCashChannels(channels)
        setPayChannel(channels[0]?.pay_channel ?? '')
      })
      .catch(() => {
        if (!cancelled) onToastRef.current('系統繁忙,請稍後重試')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [open])

  if (!open) return null

  const showInvoice = channelNeedsInvoice(payChannel)
  const selectedChannelName = cashChannels.find(c => c.pay_channel === payChannel)?.name
    || (cashChannels.length === 0 ? '暫無可用付款方式' : '請選擇')
  const invoiceName = INVOICE_TYPE_MAP[invoiceType] || '請選擇'

  function handleSelect(item: RechargeOptionItem) {
    setSelectedId(item.recharge_options_id)
    setSelectedPrice(divideGold(item.recharge_options))
  }

  function toggleAgreed() {
    setAgreed((v) => {
      const next = !v
      writeBool(AGREED_KEY, next)
      return next
    })
  }

  function openInvoicePicker() {
    setInvoiceDraftType(invoiceType)
    setInvoiceDraftValue(invoiceValue || (invoiceType === 3 ? String(DONATE_FUNDS[0].fund_id) : ''))
    setInvoicePickerOpen(true)
  }

  function confirmInvoice() {
    if (!invoiceDraftValue) {
      if (invoiceDraftType === 1) onToast('請輸入發票電子郵箱')
      else if (invoiceDraftType === 2) onToast('請輸入發票手機條碼')
      else onToast('請選擇捐贈單位')
      return
    }
    if (
      invoiceDraftType === 1
      && !/^[\w.%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(invoiceDraftValue)
    ) {
      onToast('請輸入正確的電子郵箱')
      return
    }
    setInvoiceType(invoiceDraftType)
    setInvoiceValue(invoiceDraftValue)
    setInvoicePickerOpen(false)
  }

  // 对齐旧 handleConfirm 校验顺序：协议 → 面额 → 付款方式 → 发票
  function handlePay() {
    if (!agreed) {
      onToast('請先勾選協議')
      return
    }
    if (!selectedId) {
      onToast('請先選擇儲值面額')
      return
    }
    if (!payChannel) {
      onToast('請先選擇付款方式')
      return
    }
    if (channelNeedsInvoice(payChannel) && !invoiceValue) {
      if (invoiceType === 1) onToast('請先輸入發票電子郵箱')
      else if (invoiceType === 2) onToast('請先輸入發票手機條碼')
      else onToast('請先選擇發票捐贈單位')
      return
    }
    // 第三方支付暂未接入；参数已齐，后续接 TapPay/JKO 时从此处下单
    onToast('付款通道暫未開放')
  }

  const overlay: CSSProperties = {
    position: 'fixed',
    inset: 0,
    zIndex: 960,
    background: 'rgba(0,0,0,0.45)',
    display: 'flex',
    alignItems: 'flex-end',
  }
  const panel: CSSProperties = {
    position: 'relative',
    width: '100%',
    maxHeight: '80vh',
    overflow: 'hidden',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    background: '#fff',
    display: 'flex',
    flexDirection: 'column',
  }
  const card: CSSProperties = {
    margin: `0 ${r(30)} ${r(24)}`,
    borderRadius: 8,
    background: '#F8F8F8',
    overflow: 'hidden',
  }

  return (
    <div style={overlay} onClick={onClose}>
      <div style={panel} onClick={e => e.stopPropagation()}>
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: '100%',
            background: 'linear-gradient(to bottom, #FFF8C5, #FFFFFF)',
            pointerEvents: 'none',
          }}
        >
          <img src="/static/images/custom-order-bg.png" alt="" style={{ width: '100%', height: 'auto', display: 'block' }} />
        </div>

        <div style={{ position: 'relative', padding: 12, textAlign: 'center', flexShrink: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: '#000' }}>確認訂單</div>
          <button
            type="button"
            aria-label="關閉"
            onClick={onClose}
            style={{
              position: 'absolute',
              right: 0,
              top: '50%',
              transform: 'translateY(-50%)',
              border: 'none',
              background: 'transparent',
              padding: 12,
              cursor: 'pointer',
              color: '#333',
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div style={{ position: 'relative', flex: 1, minHeight: 0, overflowY: 'auto' }}>
          <div style={{ padding: r(20) }}>
            {loading && (
              <div style={{ textAlign: 'center', color: '#999', fontSize: r(24), padding: r(40) }}>加載中…</div>
            )}
            {!loading && list.length === 0 && (
              <div style={{ textAlign: 'center', color: '#999', fontSize: r(24), padding: r(40) }}>暫無儲值面額</div>
            )}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: r(20),
              }}
            >
              {list.map(item => {
                const active = selectedId === item.recharge_options_id
                return (
                  <button
                    key={item.recharge_options_id}
                    type="button"
                    onClick={() => handleSelect(item)}
                    style={{
                      overflow: 'hidden',
                      borderRadius: r(14),
                      border: active ? '1px solid #ffb219' : '1px solid #e5e5e5',
                      background: active ? '#ffedc9' : '#fff',
                      padding: 0,
                      cursor: 'pointer',
                      fontWeight: 700,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: r(4),
                        background: active ? '#ffb219' : '#e5e5e5',
                        color: '#333',
                        fontSize: r(26),
                        padding: `${r(12)} 0`,
                      }}
                    >
                      <img
                        src="/static/images/custom-gold-icon.png"
                        alt=""
                        style={{ width: r(24), height: r(24) }}
                      />
                      <span style={fontOutfit}>{ratioGold(item.recharge_options, RATIO)}</span>
                    </div>
                    <div
                      style={{
                        ...fontOutfit,
                        padding: `${r(30)} 0`,
                        textAlign: 'center',
                        fontSize: r(30),
                        color: '#000',
                      }}
                    >
                      <span style={{ fontSize: r(20) }}>NT$</span>
                      {divideGold(item.recharge_options)}
                    </div>
                  </button>
                )
              })}
            </div>

            <div style={{ marginTop: r(30), paddingLeft: r(10), fontSize: r(20), color: '#7d7d7d', fontWeight: 400 }}>
              {`* 兌換比例：NT$1 = ${RATIO}${unit}`}
            </div>
            <div style={{ marginTop: r(10), paddingLeft: r(10), fontSize: r(20), color: '#7d7d7d', fontWeight: 400 }}>
              * 連續刷卡有機率會被銀行鎖卡,請務必確認好購買金額,避免損失
            </div>
            <div style={{ marginTop: r(10), paddingLeft: r(10), fontSize: r(20), color: '#7d7d7d', fontWeight: 400 }}>
              * 若填寫錯誤發票資訊,將會默認捐贈發票給家扶基金會
            </div>
          </div>

          <div style={card}>
            <button
              type="button"
              onClick={() => {
                // 有通道即可打开选择层（即使仅一项，避免“不可选”的观感）
                if (cashChannels.length >= 1) setChannelPickerOpen(true)
              }}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 15px',
                border: 'none',
                background: 'transparent',
                cursor: cashChannels.length >= 1 ? 'pointer' : 'default',
                fontSize: 14,
              }}
            >
              <span style={{ color: '#999', width: r(150), flexShrink: 0, textAlign: 'left' }}>付款方式</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: r(8), color: '#000', fontWeight: 600 }}>
                {selectedChannelName}
                {cashChannels.length >= 1 && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
                    <path d="M9 6l6 6-6 6" stroke="#bbb" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </span>
            </button>
          </div>

          {showInvoice && (
            <div style={card}>
              <button
                type="button"
                onClick={openInvoicePicker}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 15px',
                  border: 'none',
                  background: 'transparent',
                  cursor: 'pointer',
                  fontSize: 14,
                }}
              >
                <span style={{ color: '#999', width: r(150), flexShrink: 0, textAlign: 'left' }}>發票資訊</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: r(8), color: '#000', fontWeight: 600 }}>
                  {invoiceValue ? invoiceName : '請選擇'}
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
                    <path d="M9 6l6 6-6 6" stroke="#bbb" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </button>
            </div>
          )}

          <div style={card}>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-end',
                gap: 8,
                padding: `12px ${r(18)} 8px 0`,
              }}
            >
              <div style={{ fontSize: r(26), color: '#6b7280' }}>需支付</div>
              <div style={{ display: 'flex', alignItems: 'baseline' }}>
                <span style={{ paddingRight: r(4), fontSize: r(30), fontWeight: 700, color: '#000' }}>NT$</span>
                <span
                  style={{
                    ...fontOutfit,
                    fontSize: r(60),
                    fontWeight: 700,
                    color: '#000',
                    lineHeight: 1,
                  }}
                >
                  {selectedPrice || '0'}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div style={{ position: 'relative', flexShrink: 0, padding: `16px 16px calc(16px + env(safe-area-inset-bottom))` }}>
          <div style={{ paddingBottom: 8 }}>
            <CheckRow checked={agreed} onToggle={toggleAgreed}>
              <span>
                我已閱讀並同意
                <Link
                  href="/article?id=3"
                  onClick={e => e.stopPropagation()}
                  style={{ color: '#FFB219', textDecoration: 'none' }}
                >
                  《購買說明》
                </Link>
                <Link
                  href="/article?id=4"
                  onClick={e => e.stopPropagation()}
                  style={{ color: '#FFB219', textDecoration: 'none' }}
                >
                  《發貨須知》
                </Link>
              </span>
            </CheckRow>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={handlePay}
            style={{
              width: '100%',
              height: 44,
              border: 'none',
              borderRadius: 999,
              background: '#F8CB10',
              color: '#000',
              fontSize: 16,
              fontWeight: 700,
              lineHeight: 1,
              opacity: loading ? 0.6 : 1,
              cursor: loading ? 'not-allowed' : 'pointer',
            }}
          >
            確認支付
          </button>
        </div>

        {channelPickerOpen && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 5,
              background: 'rgba(0,0,0,0.45)',
              display: 'flex',
              alignItems: 'flex-end',
            }}
            onClick={() => setChannelPickerOpen(false)}
          >
            <div
              style={{
                width: '100%',
                maxHeight: '50vh',
                background: '#fff',
                borderTopLeftRadius: 16,
                borderTopRightRadius: 16,
                paddingBottom: 'env(safe-area-inset-bottom)',
              }}
              onClick={e => e.stopPropagation()}
            >
              <div style={{ padding: 16, textAlign: 'center', fontWeight: 700, borderBottom: '1px solid #f0f0f0' }}>
                付款方式
              </div>
              <div style={{ maxHeight: '40vh', overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
                {cashChannels.map(item => {
                  const active = payChannel === item.pay_channel
                  return (
                    <button
                      key={item.pay_channel}
                      type="button"
                      onClick={() => {
                        setPayChannel(item.pay_channel)
                        // 切换通道时清空发票，避免沿用上一通道值
                        if (!channelNeedsInvoice(item.pay_channel)) {
                          setInvoiceValue('')
                        }
                        setChannelPickerOpen(false)
                      }}
                      style={{
                        position: 'relative',
                        width: '100%',
                        textAlign: 'left',
                        border: active ? '1px solid #ffc107' : '1px solid transparent',
                        borderRadius: 8,
                        background: active ? 'rgba(255,193,7,0.1)' : '#f8f8f8',
                        padding: 16,
                        cursor: 'pointer',
                        fontSize: r(24),
                        fontWeight: 700,
                        color: '#000',
                      }}
                    >
                      {item.name}
                      {active && (
                        <span style={{ position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)', color: '#07c160' }}>
                          ✓
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {invoicePickerOpen && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 6,
              background: 'rgba(0,0,0,0.45)',
              display: 'flex',
              alignItems: 'flex-end',
            }}
            onClick={() => setInvoicePickerOpen(false)}
          >
            <div
              style={{
                width: '100%',
                maxHeight: '70vh',
                background: '#fff',
                borderTopLeftRadius: 16,
                borderTopRightRadius: 16,
                paddingBottom: 'env(safe-area-inset-bottom)',
              }}
              onClick={e => e.stopPropagation()}
            >
              <div style={{ padding: 16, textAlign: 'center', fontWeight: 700, borderBottom: '1px solid #f0f0f0' }}>
                發票資訊
              </div>
              <div style={{ padding: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {[
                  { label: '電子郵箱', value: 1 },
                  { label: '手機條碼', value: 2 },
                  { label: '捐贈單位', value: 3 },
                ].map(item => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => {
                      setInvoiceDraftType(item.value)
                      setInvoiceDraftValue(item.value === 3 ? String(DONATE_FUNDS[0].fund_id) : '')
                    }}
                    style={{
                      border: invoiceDraftType === item.value ? '1px solid #ffb219' : '1px solid #ddd',
                      borderRadius: 999,
                      background: invoiceDraftType === item.value ? '#FFF8C5' : '#fff',
                      padding: `${r(10)} ${r(20)}`,
                      fontSize: r(24),
                      cursor: 'pointer',
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {invoiceDraftType === 1 && (
                <div style={{ padding: '0 16px 16px' }}>
                  <input
                    value={invoiceDraftValue}
                    onChange={e => setInvoiceDraftValue(e.target.value)}
                    placeholder="請輸入電子郵箱"
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      border: 'none',
                      borderRadius: 8,
                      background: 'rgba(233,233,233,0.5)',
                      padding: 12,
                      fontSize: 14,
                    }}
                  />
                </div>
              )}
              {invoiceDraftType === 2 && (
                <div style={{ padding: '0 16px 16px' }}>
                  <input
                    value={invoiceDraftValue}
                    onChange={e => setInvoiceDraftValue(e.target.value)}
                    placeholder="請輸入/開頭, 共8碼之手機條碼載具編號"
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      border: 'none',
                      borderRadius: 8,
                      background: 'rgba(233,233,233,0.5)',
                      padding: 12,
                      fontSize: 14,
                    }}
                  />
                </div>
              )}
              {invoiceDraftType === 3 && (
                <div style={{ maxHeight: 200, overflowY: 'auto', padding: '0 16px 16px' }}>
                  {DONATE_FUNDS.map(fund => {
                    const active = invoiceDraftValue === String(fund.fund_id)
                    return (
                      <button
                        key={fund.fund_id}
                        type="button"
                        onClick={() => setInvoiceDraftValue(String(fund.fund_id))}
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          border: active ? '1px solid #ffb219' : '1px solid #eee',
                          borderRadius: 8,
                          background: active ? '#FFF8C5' : '#fff',
                          padding: 12,
                          marginBottom: 8,
                          cursor: 'pointer',
                          fontSize: 14,
                        }}
                      >
                        {`${fund.fund_name} (${fund.love_code})`}
                      </button>
                    )
                  })}
                </div>
              )}

              <div style={{ padding: 16 }}>
                <button
                  type="button"
                  onClick={confirmInvoice}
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
                  確定
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

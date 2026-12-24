'use client'

import type { CSSProperties, ReactNode } from 'react'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { getStoredToken } from '@/components/auth/login-modal'
import type { ApiResult } from '@/lib/response'

const r = (value: number) => `calc(${value} * var(--rpx))`

const SKIP_ANIM_KEY = 'hx_skip_draw_animation'
const AGREED_KEY = 'hx_order_agreed'

export type LimitedPreviewData = {
  limited_id?: number
  limited_box_id?: number
  king_id?: number
  boundless_id?: number
  stages_id?: number
  stages_barrier_id?: number
  casing_id?: number
  touch_id?: number
  name: string
  cover_pic: string
  price: number
  num: number
  total_price: number
  discounts_rate: number
  free_lottery_num: number
  user_integral: number
  user_box_coin: number
}

export type PayOrderDetail = {
  list: Array<{
    cover_pic: string
    name: string
    level: number
    level_name: string
    price: number
    cost_price: number
    recovery_price: number
    animation_url: string
  }>
  first: { name: string, level: number, animation_url: string } | Record<string, never>
  order_id?: number // TOUCH：支付成功后带订单 id
  wish_list?: Array<{ wish_digit: number, icon: string }> // TOUCH：许愿道具列表
}

export type PreviewPlayMode = 'LIMITED' | 'KING' | 'BOUNDLESS' | 'STAGES' | 'CASING' | 'TOUCH' | 'DIY' | 'MALL_POINTS' | 'FREIGHT'

type LimitedPreviewParams = {
  limited_box_id: number
  num: number
  is_all: number
}

type KingPreviewParams = {
  king_id: number
  num: number
}

type BoundlessPreviewParams = {
  boundless_id: number
  num: number
  monopoly_log_id?: number // 大富翁免费抽；有值时走 /api/client/monopoly
}

type CasingPreviewParams = {
  casing_id: number
  num: number
}

type TouchPreviewParams = {
  touch_id: number
  num: number
}

type DiyPreviewParams = {
  wish_id: number
  floors_id: number
  wish_probability: number | string
  compute_price: number | string
  num: number
}

type StagesPreviewParams = {
  stages_barrier_id: number
  num: number
}

type MallPointsPreviewParams = {
  points_mall_id: number
  num: number
}

type FreightPreviewParams = {
  address_id: number
  goods_data: string // JSON [{goods_id,num}]
}

type PreviewParams = LimitedPreviewParams | KingPreviewParams | BoundlessPreviewParams | CasingPreviewParams | TouchPreviewParams | DiyPreviewParams | StagesPreviewParams | MallPointsPreviewParams | FreightPreviewParams

type UsableCouponItem = {
  user_coupon_id: number
  name: string
  attr_type: number
  attr_value: number
  min_price: number
  expire_time: number
  status: number
}

function isLimitedParams(params: PreviewParams): params is LimitedPreviewParams {
  return 'limited_box_id' in params
}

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

// 对齐旧 platformCoinBalance：numeral(integral).format('0,0')
function formatBalance(value: number | string) {
  const n = Math.trunc(Number(value) || 0)
  return n.toLocaleString('en-US')
}

async function authJson<T>(path: string, init?: RequestInit): Promise<{ ok: boolean, unauthorized: boolean, data: T | null, msg: string }> {
  const token = getStoredToken()
  const res = await fetch(path, {
    ...init,
    cache: 'no-store',
    headers: {
      ...(init?.headers ?? {}),
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    },
  })
  if (res.status === 401) return { ok: false, unauthorized: true, data: null, msg: '請先登入' }
  const body = (await res.json()) as ApiResult<T>
  return { ok: body.code === 0, unauthorized: false, data: body.code === 0 ? body.data : null, msg: body.msg }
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

// LIMITED / KING / BOUNDLESS / CASING / STAGES：平台币；STAGES 关卡>1 用通关票（无券无支付方式）
function isInsufficientBalanceMsg(msg: string) {
  return msg.includes('平台幣不足') || msg.includes('餘額不足')
}

export function LimitedPreviewModal({
  open,
  params,
  mode = 'LIMITED',
  barrierNum = 1, // STAGES：1 走 previewFirst；>1 走 submitOther
  unit = '水晶',
  onClose,
  onNeedLogin,
  onNeedRecharge,
  onSuccess,
  onFail,
  onToast,
}: {
  open: boolean
  params: PreviewParams | null
  mode?: PreviewPlayMode
  barrierNum?: number
  unit?: string
  onClose: () => void
  onNeedLogin: () => void
  onNeedRecharge?: () => void // 平台币不足时引导储值（对齐旧 askRecharge）
  onSuccess: (detail: PayOrderDetail, meta: { skipAnimation: boolean }) => void
  onFail?: (msg: string) => void
  onToast: (msg: string) => void
}) {
  const [preview, setPreview] = useState<LimitedPreviewData | null>(null)
  const [loading, setLoading] = useState(false)
  const [paying, setPaying] = useState(false)
  const [agreed, setAgreed] = useState(true)
  const [skipAnimation, setSkipAnimation] = useState(false)
  const [isIntegral, setIsIntegral] = useState(1) // 默认平台币，对齐旧 payChannelInitialState
  const [selectedCouponId, setSelectedCouponId] = useState(0)
  const [selectedCouponName, setSelectedCouponName] = useState('')
  const [couponList, setCouponList] = useState<UsableCouponItem[]>([])
  const [couponPickerOpen, setCouponPickerOpen] = useState(false)
  const [rechargeConfirmOpen, setRechargeConfirmOpen] = useState(false)
  const seqRef = useRef(0)
  const couponSeqRef = useRef(0)
  const previewReadyRef = useRef(false)
  // 父组件常传内联箭头，不能进 effect deps，否则轮播重渲染会反复打 preview
  const onCloseRef = useRef(onClose)
  const onNeedLoginRef = useRef(onNeedLogin)
  const onNeedRechargeRef = useRef(onNeedRecharge)
  const onToastRef = useRef(onToast)
  const onSuccessRef = useRef(onSuccess)
  const isStagesOther = mode === 'STAGES' && barrierNum > 1
  const isMonopolyFree = mode === 'BOUNDLESS'
    && !!params
    && 'monopoly_log_id' in params
    && Number((params as BoundlessPreviewParams).monopoly_log_id) > 0
  const apiBase = mode === 'KING'
    ? '/api/client/king'
    : isMonopolyFree
      ? '/api/client/monopoly'
      : mode === 'BOUNDLESS'
        ? '/api/client/boundless'
        : mode === 'CASING'
          ? '/api/client/casing'
          : mode === 'TOUCH'
            ? '/api/client/touch'
            : mode === 'DIY'
              ? '/api/client/diy'
              : mode === 'STAGES'
                ? '/api/client/stages'
                : mode === 'MALL_POINTS'
                  ? '/api/client/mallPoints'
                  : mode === 'FREIGHT'
                    ? '/api/client/prizeBag'
                    : '/api/client/limited'

  useEffect(() => { onCloseRef.current = onClose }, [onClose])
  useEffect(() => { onNeedLoginRef.current = onNeedLogin }, [onNeedLogin])
  useEffect(() => { onNeedRechargeRef.current = onNeedRecharge }, [onNeedRecharge])
  useEffect(() => { onToastRef.current = onToast }, [onToast])
  useEffect(() => { onSuccessRef.current = onSuccess }, [onSuccess])

  useEffect(() => {
    if (!open) {
      setRechargeConfirmOpen(false)
      previewReadyRef.current = false
      return
    }
    setAgreed(readBool(AGREED_KEY, true))
    setSkipAnimation(readBool(SKIP_ANIM_KEY, false))
    // 大富翁免费抽固定走免费通道（isIntegral=3）
    setIsIntegral(isMonopolyFree ? 3 : 1)
    setSelectedCouponId(0)
    setSelectedCouponName('')
    setCouponList([])
    setCouponPickerOpen(false)
  }, [open, isMonopolyFree])

  useEffect(() => {
    if (!open || !params) {
      setPreview(null)
      previewReadyRef.current = false
      return
    }
    const seq = ++seqRef.current
    // 仅首次进弹窗全屏 loading；换券时静默刷新，避免遮罩反复闪
    const silent = previewReadyRef.current
    if (!silent) setLoading(true)

    // STAGES 关卡>1：无 previewFirst，用详情拼简化确认单
    if (isStagesOther && 'stages_barrier_id' in params) {
      void authJson<{
        stages: { name: string, cover_pic: string, price: number }
      }>(`/api/client/stages/barrierDetail?stages_barrier_id=${params.stages_barrier_id}`, {
        method: 'GET',
      }).then((res) => {
        if (seq !== seqRef.current) return
        if (!silent) setLoading(false)
        if (res.unauthorized) {
          onNeedLoginRef.current()
          onCloseRef.current()
          return
        }
        if (!res.ok || !res.data) {
          onToastRef.current(res.msg || '預覽失敗')
          onCloseRef.current()
          return
        }
        previewReadyRef.current = true
        setPreview({
          stages_barrier_id: params.stages_barrier_id,
          name: res.data.stages.name,
          cover_pic: res.data.stages.cover_pic,
          price: Number(res.data.stages.price),
          num: params.num,
          total_price: params.num, // 展示为票数
          discounts_rate: 0,
          free_lottery_num: 0,
          user_integral: 0,
          user_box_coin: 0,
        })
      }).catch(() => {
        if (seq !== seqRef.current) return
        if (!silent) setLoading(false)
        onToastRef.current('系統繁忙,請稍後重試')
        onCloseRef.current()
      })
      return
    }

    // FREIGHT：expressPreview；0 运费静默 submit，有运费拒现金
    if (mode === 'FREIGHT' && 'goods_data' in params) {
      void authJson<{
        freight_price: number
        name?: string
        cover_pic?: string
        total_price?: number
        price?: number
        num?: number
        discounts_rate?: number
        free_lottery_num?: number
        user_integral?: number
        user_box_coin?: number
      }>(`${apiBase}/expressPreview`, {
        method: 'POST',
        body: JSON.stringify({ goods_data: params.goods_data }),
      }).then(async (res) => {
        if (seq !== seqRef.current) return
        if (res.unauthorized) {
          if (!silent) setLoading(false)
          onNeedLoginRef.current()
          onCloseRef.current()
          return
        }
        if (!res.ok || !res.data) {
          if (!silent) setLoading(false)
          onToastRef.current(res.msg || '預覽失敗')
          onCloseRef.current()
          return
        }
        const freight = Number(res.data.freight_price ?? res.data.total_price ?? 0)
        if (freight > 0) {
          if (!silent) setLoading(false)
          onToastRef.current('現金支付尚未接入')
          onCloseRef.current()
          return
        }
        // 0 运费：直接下单，不展示弹层内容
        const submit = await authJson<{ order_id: number, shipping_order_id: number, is_pay: number }>(`${apiBase}/express`, {
          method: 'POST',
          body: JSON.stringify({
            address_id: params.address_id,
            goods_data: params.goods_data,
            is_integral: 1,
          }),
        })
        if (seq !== seqRef.current) return
        if (!silent) setLoading(false)
        if (submit.unauthorized) {
          onNeedLoginRef.current()
          onCloseRef.current()
          return
        }
        if (!submit.ok || !submit.data || submit.data.is_pay !== 1) {
          onToastRef.current(submit.msg || '發貨失敗')
          onCloseRef.current()
          return
        }
        onSuccessRef.current(
          { list: [], first: {}, order_id: submit.data.order_id || submit.data.shipping_order_id },
          { skipAnimation: true },
        )
        onCloseRef.current()
      }).catch(() => {
        if (seq !== seqRef.current) return
        if (!silent) setLoading(false)
        onToastRef.current('系統繁忙,請稍後重試')
        onCloseRef.current()
      })
      return
    }

    const previewPath = mode === 'STAGES' ? `${apiBase}/previewFirst` : `${apiBase}/preview`
    const body = {
      ...params,
      ...(selectedCouponId > 0 ? { user_coupon_id: selectedCouponId } : {}),
    }
    void authJson<LimitedPreviewData>(previewPath, {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((res) => {
      if (seq !== seqRef.current) return
      if (!silent) setLoading(false)
      if (res.unauthorized) {
        onNeedLoginRef.current()
        onCloseRef.current()
        return
      }
      if (!res.ok || !res.data) {
        onToastRef.current(res.msg || '預覽失敗')
        onCloseRef.current()
        return
      }
      previewReadyRef.current = true
      setPreview(res.data)
    }).catch(() => {
      if (seq !== seqRef.current) return
      if (!silent) setLoading(false)
      onToastRef.current('系統繁忙,請稍後重試')
      onCloseRef.current()
    })
  }, [open, params, apiBase, selectedCouponId, isStagesOther, mode])

  // KING / BOUNDLESS / CASING / TOUCH / STAGES第一关：无折扣时拉可用券
  useEffect(() => {
    if (!open || !params) return
    if (mode !== 'KING' && mode !== 'BOUNDLESS' && mode !== 'CASING' && mode !== 'TOUCH' && !(mode === 'STAGES' && !isStagesOther)) return
    if (isIntegral === 3) {
      setCouponList([])
      return
    }
    const playId = mode === 'KING' && 'king_id' in params
      ? params.king_id
      : mode === 'BOUNDLESS' && 'boundless_id' in params
        ? params.boundless_id
        : mode === 'CASING' && 'casing_id' in params
          ? params.casing_id
          : mode === 'TOUCH' && 'touch_id' in params
            ? params.touch_id
            : mode === 'STAGES' && preview?.stages_id
              ? preview.stages_id
              : 0
    if (playId < 1) return
    // FROM_BOUNDLESS=1 / FROM_CASING=6 / FROM_KING=8 / FROM_BARRIER=5 / FROM_TOUCH=9
    const sourceId = mode === 'BOUNDLESS' ? 1 : mode === 'CASING' ? 6 : mode === 'TOUCH' ? 9 : mode === 'STAGES' ? 5 : 8
    const num = 'num' in params ? Number(params.num) : 1
    const seq = ++couponSeqRef.current
    void authJson<{ list: UsableCouponItem[] }>(
      `/api/client/user/usableCoupons?source_id=${sourceId}&id=${playId}&num=${num}&page=1&page_size=50`,
    ).then((res) => {
      if (seq !== couponSeqRef.current) return
      if (!res.ok || !res.data) {
        setCouponList([])
        return
      }
      setCouponList(res.data.list ?? [])
    })
  }, [open, mode, params, isIntegral, isStagesOther, preview?.stages_id])

  function toggleAgreed() {
    setAgreed((v) => {
      const next = !v
      writeBool(AGREED_KEY, next)
      return next
    })
  }

  function toggleSkip() {
    setSkipAnimation((v) => {
      const next = !v
      writeBool(SKIP_ANIM_KEY, next)
      return next
    })
  }

  function selectPayChannel(next: number) {
    setIsIntegral(next)
    if (next === 3) {
      // 免费抽不用券
      setSelectedCouponId(0)
      setSelectedCouponName('')
    }
  }

  function selectCoupon(item: UsableCouponItem | null) {
    if (!item) {
      setSelectedCouponId(0)
      setSelectedCouponName('')
    }
    else {
      setSelectedCouponId(item.user_coupon_id)
      setSelectedCouponName(item.name)
    }
    setCouponPickerOpen(false)
  }

  async function handlePay() {
    if (!params || !preview || paying) return
    if (!agreed) {
      onToast('請先勾選協議')
      return
    }
    if (!isStagesOther && isIntegral === 3 && Number(preview.free_lottery_num) < Number(preview.num)) {
      onToast('免費抽獎次數不足')
      return
    }
    setPaying(true)
    try {
      const submitPath = mode === 'STAGES'
        ? (isStagesOther ? `${apiBase}/submitOther` : `${apiBase}/submitFirst`)
        : `${apiBase}/submit`
      const submitBody = isStagesOther
        ? { ...params }
        : {
            ...params,
            is_integral: isIntegral,
            ...(selectedCouponId > 0 && isIntegral !== 3 ? { user_coupon_id: selectedCouponId } : {}),
          }
      const submit = await authJson<{ order_id: number, is_pay: number }>(submitPath, {
        method: 'POST',
        body: JSON.stringify(submitBody),
      })
      if (submit.unauthorized) {
        onNeedLogin()
        return
      }
      if (!submit.ok || !submit.data) {
        const failMsg = submit.msg || '支付失敗'
        onFail?.(failMsg)
        // 对齐旧 confirmRechargeOnInsufficient：平台币不足时询问是否前往储值
        if (onNeedRechargeRef.current && isInsufficientBalanceMsg(failMsg)) {
          setRechargeConfirmOpen(true)
          return
        }
        onToast(failMsg)
        return
      }
      if (submit.data.is_pay !== 1) {
        onToast('暫僅支援平台幣支付')
        return
      }
      // 积分商城：无开奖动画 / payOrderDetail，旧版 order:undefined
      if (mode === 'MALL_POINTS') {
        onSuccess({ list: [], first: {} }, { skipAnimation: true })
        onClose()
        return
      }
      // 对对碰支付成功后拉许愿列表，不走 payOrderDetail
      if (mode === 'TOUCH') {
        const wish = await authJson<Array<{ wish_digit: number, icon: string }>>(
          `${apiBase}/wishDigit?order_id=${submit.data.order_id}`,
        )
        if (!wish.ok) {
          onFail?.(wish.msg || '取得許願道具失敗')
          onToast(wish.msg || '取得許願道具失敗')
          return
        }
        onSuccess({
          list: [],
          first: {},
          order_id: submit.data.order_id,
          wish_list: wish.data ?? [],
        }, { skipAnimation: true })
        onClose()
        return
      }
      // DIY：payOrderDetail 返回数组；心仪 is_wish_goods→level=1000
      if (mode === 'DIY') {
        const detail = await authJson<Array<{
          cover_pic: string
          name: string
          is_wish_goods: number
          price: number
          cost_price: number
          recovery_price: number
        }>>(`${apiBase}/payOrderDetail?order_id=${submit.data.order_id}`)
        if (!detail.ok || !detail.data) {
          onFail?.(detail.msg || '取得開獎結果失敗')
          onToast(detail.msg || '取得開獎結果失敗')
          return
        }
        onSuccess({
          first: { name: '', level: 0, animation_url: '' },
          list: detail.data.map(item => ({
            cover_pic: item.cover_pic || '',
            name: item.name || '',
            level: item.is_wish_goods ? 1000 : 0,
            level_name: '',
            price: Number(item.price ?? 0),
            cost_price: Number(item.cost_price ?? 0),
            recovery_price: Number(item.recovery_price ?? 0),
            animation_url: '',
          })),
        }, { skipAnimation: false }) // DIY 旧版 openSkipAnimation:false
        onClose()
        return
      }
      // 大富翁免费抽也写 boundless_order，开奖详情仍走无限赏 payOrderDetail
      const detailBase = isMonopolyFree ? '/api/client/boundless' : apiBase
      const detail = await authJson<PayOrderDetail>(
        `${detailBase}/payOrderDetail?order_id=${submit.data.order_id}`,
      )
      if (!detail.ok || !detail.data) {
        onFail?.(detail.msg || '取得開獎結果失敗')
        onToast(detail.msg || '取得開獎結果失敗')
        return
      }
      onSuccess(detail.data, { skipAnimation })
      onClose()
    }
    catch {
      onFail?.('系統繁忙,請稍後重試')
      onToast('系統繁忙,請稍後重試')
    }
    finally {
      setPaying(false)
    }
  }

  if (!open) return null

  const canUseFree = (mode === 'KING' || mode === 'BOUNDLESS' || mode === 'CASING' || mode === 'TOUCH' || (mode === 'STAGES' && !isStagesOther))
    && !!preview
    && Number(preview.free_lottery_num) > 0
  const payWithFree = !isStagesOther && isIntegral === 3
  const displayTotal = payWithFree ? 0 : (preview?.total_price ?? 0)
  const showCouponRow = !!params
    && !!preview
    && !isStagesOther
    && Number(preview.discounts_rate) === 0
    && !payWithFree
    && (!isLimitedParams(params) || params.is_all !== 1)
    && (mode === 'KING' || mode === 'BOUNDLESS' || mode === 'CASING' || mode === 'TOUCH' || mode === 'STAGES')

  const overlay: CSSProperties = {
    position: 'fixed',
    inset: 0,
    zIndex: 950,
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
  }
  const card: CSSProperties = {
    margin: `0 ${r(30)} ${r(24)}`,
    borderRadius: 8,
    background: '#F8F8F8',
    overflow: 'hidden',
  }

  return (
    <div style={overlay}>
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

        <div style={{ position: 'relative', padding: 12, textAlign: 'center' }}>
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
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#333',
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div style={{ position: 'relative', maxHeight: '70vh', overflowY: 'auto' }}>
          {preview && (
            <>
              <div style={{ padding: `0 ${r(10)}` }}>
                <div style={{ display: 'flex', alignItems: 'stretch', gap: 12, padding: 14 }}>
                  <img
                    src={preview.cover_pic}
                    alt=""
                    style={{ width: 64, height: 64, borderRadius: 8, objectFit: 'cover', background: '#f3f3f3', flexShrink: 0 }}
                  />
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '8px 0', minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: r(26),
                        color: '#000',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {preview.name}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', fontSize: r(20) }}>
                      <span>
                        單價
                        {' '}
                        <span style={{ fontWeight: 600 }}>
                          {preview.price}
                          {' '}
                          {unit}
                        </span>
                      </span>
                      <span>
                        ×
                        {preview.num}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {!isStagesOther && (
                <div style={card}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 15px',
                      fontSize: 14,
                      gap: 8,
                    }}
                  >
                    <span style={{ color: '#999', width: r(150), flexShrink: 0 }}>付款方式</span>
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 }}>
                      {canUseFree
                        ? (
                            <>
                              <button
                                type="button"
                                onClick={() => selectPayChannel(1)}
                                style={{
                                  border: isIntegral === 1 ? '1px solid #F8CB10' : '1px solid #ddd',
                                  borderRadius: 999,
                                  background: isIntegral === 1 ? '#FFF8C5' : '#fff',
                                  padding: `${r(6)} ${r(14)}`,
                                  fontSize: r(22),
                                  cursor: 'pointer',
                                }}
                              >
                                {unit}
                              </button>
                              <button
                                type="button"
                                onClick={() => selectPayChannel(3)}
                                style={{
                                  border: isIntegral === 3 ? '1px solid #F8CB10' : '1px solid #ddd',
                                  borderRadius: 999,
                                  background: isIntegral === 3 ? '#FFF8C5' : '#fff',
                                  padding: `${r(6)} ${r(14)}`,
                                  fontSize: r(22),
                                  cursor: 'pointer',
                                }}
                              >
                                免費抽
                              </button>
                            </>
                          )
                        : (
                            <span style={{ color: '#000' }}>{unit}</span>
                          )}
                      {!payWithFree && (
                        <span
                          style={{
                            borderRadius: 999,
                            background: '#E7EBF5',
                            color: '#435990',
                            padding: `${r(6)} ${r(14)}`,
                            fontSize: r(22),
                          }}
                        >
                          餘額：
                          {formatBalance(preview.user_integral)}
                        </span>
                      )}
                      {payWithFree && (
                        <span
                          style={{
                            borderRadius: 999,
                            background: '#E7EBF5',
                            color: '#435990',
                            padding: `${r(6)} ${r(14)}`,
                            fontSize: r(22),
                          }}
                        >
                          剩餘：
                          {preview.free_lottery_num}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {showCouponRow && (
                <div style={card}>
                  <button
                    type="button"
                    onClick={() => {
                      if (mode === 'KING' || mode === 'BOUNDLESS' || mode === 'CASING' || mode === 'TOUCH' || mode === 'STAGES') setCouponPickerOpen(true)
                      else onToast('優惠券即將開放')
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      width: '100%',
                      padding: '10px 15px',
                      fontSize: 14,
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ color: '#999', width: r(150), flexShrink: 0 }}>優惠券</span>
                    <span style={{ color: '#000', display: 'flex', alignItems: 'center', gap: 4 }}>
                      {selectedCouponName
                        || (couponList.length > 0 ? `${couponList.length}張可用` : '暫無可用的優惠券')}
                      <span style={{ color: '#c0c0c0', fontSize: 16, lineHeight: 1 }}>›</span>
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
                    <span
                      style={{
                        fontFamily: 'Outfit, OutfitMedium, Helvetica Neue, Arial, sans-serif',
                        fontSize: r(60),
                        fontWeight: 700,
                        color: '#000',
                        lineHeight: 1,
                      }}
                    >
                      {isStagesOther ? (preview?.num ?? 0) : displayTotal}
                    </span>
                    <span style={{ paddingLeft: r(4), fontSize: r(30), fontWeight: 700, color: '#000' }}>
                      {isStagesOther ? '張票' : payWithFree ? '次' : unit}
                    </span>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        <div style={{ position: 'relative', padding: `16px 16px calc(16px + env(safe-area-inset-bottom))` }}>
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

          {mode !== 'DIY' && mode !== 'MALL_POINTS' && mode !== 'FREIGHT' && (
            <div style={{ paddingBottom: 10 }}>
              <CheckRow checked={skipAnimation} onToggle={toggleSkip}>
                跳過抽賞動畫
              </CheckRow>
            </div>
          )}

          <button
            type="button"
            disabled={paying || loading || !preview}
            onClick={() => void handlePay()}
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
              opacity: paying || loading || !preview ? 0.6 : 1,
              cursor: paying || loading || !preview ? 'not-allowed' : 'pointer',
            }}
          >
            確認支付
          </button>
        </div>

        {(loading || paying) && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'rgba(255,255,255,0.7)',
              zIndex: 2,
            }}
          >
            <PreviewLoadingRing />
            <style>{`@keyframes hx-preview-spin { to { transform: rotate(360deg); } }`}</style>
          </div>
        )}

        {couponPickerOpen && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 3,
              background: 'rgba(0,0,0,0.45)',
              display: 'flex',
              alignItems: 'flex-end',
            }}
            onClick={() => setCouponPickerOpen(false)}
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
                可用優惠券
              </div>
              <div style={{ maxHeight: '50vh', overflowY: 'auto', padding: 16 }}>
                {couponList.length === 0 && (
                  <div style={{ textAlign: 'center', color: '#999', padding: 24 }}>暫無可用的優惠券</div>
                )}
                {couponList.map(item => (
                  <button
                    key={item.user_coupon_id}
                    type="button"
                    onClick={() => selectCoupon(item)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      border: selectedCouponId === item.user_coupon_id ? '1px solid #F8CB10' : '1px solid #eee',
                      borderRadius: 8,
                      background: selectedCouponId === item.user_coupon_id ? '#FFF8C5' : '#fff',
                      padding: 12,
                      marginBottom: 10,
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontWeight: 600 }}>{item.name}</div>
                    <div style={{ fontSize: 12, color: '#999', marginTop: 4 }}>
                      {item.attr_type === 1
                        ? `滿減 ${item.attr_value}`
                        : `${item.attr_value} 折`}
                      {' · '}
                      滿
                      {item.min_price}
                      可用
                    </div>
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 12, padding: 16 }}>
                <button
                  type="button"
                  onClick={() => selectCoupon(null)}
                  style={{
                    flex: 1,
                    height: 40,
                    borderRadius: 999,
                    border: '1px solid #ddd',
                    background: '#fff',
                    cursor: 'pointer',
                  }}
                >
                  不使用優惠券
                </button>
                <button
                  type="button"
                  onClick={() => setCouponPickerOpen(false)}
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
                  確定
                </button>
              </div>
            </div>
          </div>
        )}

        {rechargeConfirmOpen && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 4,
              background: 'rgba(0,0,0,0.45)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: r(40),
            }}
            onClick={() => setRechargeConfirmOpen(false)}
          >
            <div
              style={{
                width: '100%',
                maxWidth: 320,
                borderRadius: 12,
                background: '#fff',
                padding: r(40),
              }}
              onClick={e => e.stopPropagation()}
            >
              <div style={{ textAlign: 'center', fontWeight: 700, fontSize: r(32), color: '#000' }}>
                {`${unit}不足`}
              </div>
              <div style={{ marginTop: r(24), textAlign: 'center', fontSize: r(26), color: '#666', lineHeight: 1.5 }}>
                {`當前${unit}餘額不足，是否立即前往儲值？`}
              </div>
              <div style={{ display: 'flex', gap: r(20), marginTop: r(40) }}>
                <button
                  type="button"
                  onClick={() => setRechargeConfirmOpen(false)}
                  style={{
                    flex: 1,
                    height: 40,
                    borderRadius: 999,
                    border: '1px solid #ddd',
                    background: '#fff',
                    cursor: 'pointer',
                  }}
                >
                  再想想
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRechargeConfirmOpen(false)
                    onCloseRef.current()
                    onNeedRechargeRef.current?.()
                  }}
                  style={{
                    flex: 1,
                    height: 40,
                    borderRadius: 999,
                    border: 'none',
                    background: '#FFEA4B',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  立即儲值
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function PreviewLoadingRing() {
  return (
    <div
      aria-hidden
      style={{ width: 32, height: 32, animation: 'hx-preview-spin 2s linear infinite' }}
    >
      <svg viewBox="0 0 200 200" width="32" height="32">
        <defs>
          <linearGradient id="hxPreviewRingA" gradientUnits="userSpaceOnUse" x1="50" x2="50" y2="180">
            <stop offset="0" stopColor="#4D80F0" />
            <stop offset="1" stopColor="#a6bff7" />
          </linearGradient>
          <linearGradient id="hxPreviewRingB" gradientUnits="userSpaceOnUse" x1="150" y1="20" x2="150" y2="180">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#a6bff7" />
          </linearGradient>
        </defs>
        <path
          fill="url(#hxPreviewRingA)"
          d="M20 100c0-44.1 35.9-80 80-80V0C44.8 0 0 44.8 0 100s44.8 100 100 100v-20c-44.1 0-80-35.9-80-80z"
        />
        <path
          fill="url(#hxPreviewRingB)"
          d="M100 0v20c44.1 0 80 35.9 80 80s-35.9 80-80 80v20c55.2 0 100-44.8 100-100S155.2 0 100 0z"
        />
        <circle cx="100" cy="10" r="10" fill="#4D80F0" />
      </svg>
    </div>
  )
}

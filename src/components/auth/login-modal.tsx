'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { AREA_CODE_LIST, AREA_TAIWAN, isValidAreaCode } from '@/lib/client/area-code'

// token 存放键名：原项目用 userStore 持久化，此处统一用 localStorage
const TOKEN_STORAGE_KEY = 'hx_token'
// 手机号提示语与旧版 com-login.vue 一致；台湾正则校验在旧版中已注释，因此只校验非空
const TAIWAN_PHONE_INVALID_MSG = '請輸入正確的手機號格式，例如 0912345678'
const DEFAULT_PHONE_INVALID_MSG = '請輸入正確的手機號'
// Google 登录仅在配置了 client id 时可用；未接入 OAuth 前只给出提示
const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? ''

// 旧版色值来自 layouts/default.vue 的主题变量（colorTheme #FFE809、buttonPrimaryBgColor #FFCB10）与 wot-design-uni 默认值
const COLOR_PRIMARY_BG = '#FFCB10'
const COLOR_PRIMARY_TEXT = '#000000'
const COLOR_PICKER_FINISH = '#FFE809'
const COLOR_BORDER_INFO_PLAIN = 'rgba(0, 0, 0, 0.45)'
const COLOR_TEXT_INFO_PLAIN = 'rgba(0, 0, 0, 0.85)'
const COLOR_INPUT_TEXT = '#262626'
const COLOR_INPUT_PLACEHOLDER = '#bfbfbf'
const COLOR_GRAY_TEXT = '#9ca3af'
const COLOR_LINK = '#FFB219'
const COLOR_PICKER_CANCEL = '#666666'
const COLOR_PICKER_SELECT_BG = '#f5f5f5'

// 地区选择器：列高 200px，每项 35px，选中项字号 18px、其余 16px（wot-design-uni 默认）
const PICKER_COLUMN_HEIGHT = 200
const PICKER_ITEM_HEIGHT = 35

// 地区持久化键名：与旧版 settingStore.setting.area 持久化一致，刷新后保持上次选择
const AREA_STORAGE_KEY = 'hx_area'

function getStoredArea(): string {
  if (typeof window === 'undefined') return AREA_TAIWAN
  const saved = window.localStorage.getItem(AREA_STORAGE_KEY) ?? ''
  // 历史脏值或已下线的区号回落到台湾，避免按钮显示空白
  return isValidAreaCode(saved) ? saved : AREA_TAIWAN
}

function storeArea(areaCode: string) {
  window.localStorage.setItem(AREA_STORAGE_KEY, areaCode)
}

function getAreaIndex(areaCode: string): number {
  return Math.max(0, AREA_CODE_LIST.findIndex(item => item.area_code === areaCode))
}

// 滚轮位置限制在有效索引范围内，防止拖出列表
function clampAreaIndex(index: number): number {
  return Math.min(Math.max(index, 0), AREA_CODE_LIST.length - 1)
}

// 设计稿 750 基准换算；旧版 px 值直接使用 px，不经过 rpx 换算
const r = (value: number) => `calc(${value} * var(--rpx))`

export interface ClientUserInfo {
  uid: number
  code: string
  phone: string
  email?: string // 绑定邮箱；通用设置「綁定郵箱」预填
  nickname: string
  avatar: string
  area_code: string
  vip_level: number
  user_identity?: number // 0普通 1营销 2主播，赏袋权限判断用
  integral: number
  points?: number // 积分（B点），积分小屋展示
  game_coin: number
  badge_id?: number // 当前佩戴头衔
  badge_pic?: string
}

interface ApiResponse<T> {
  code: number
  msg: string
  data: T | null
}

export function getStoredToken(): string {
  if (typeof window === 'undefined') return ''
  return window.localStorage.getItem(TOKEN_STORAGE_KEY) ?? ''
}

function storeToken(token: string) {
  window.localStorage.setItem(TOKEN_STORAGE_KEY, token)
}

// 仅清本地 token（对齐旧版 clearUserInfo，不调 loginOut）
export function clearStoredToken() {
  window.localStorage.removeItem(TOKEN_STORAGE_KEY)
}

async function postJson<T>(url: string, body: unknown): Promise<ApiResponse<T>> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  })
  return res.json() as Promise<ApiResponse<T>>
}

// 用 token 拉取用户信息；401 说明登录已失效，清除本地 token
export async function fetchUserInfo(token: string): Promise<ClientUserInfo | null> {
  const res = await fetch('/api/client/user/userInfo', {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  })
  if (res.status === 401) {
    clearStoredToken()
    return null
  }
  const json = (await res.json()) as ApiResponse<ClientUserInfo>
  return json.code === 0 && json.data ? json.data : null
}

// 登出：通知服务端删除 token，并清除本地存储
export async function logoutClient(): Promise<void> {
  const token = getStoredToken()
  try {
    await fetch('/api/client/loginOut', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: 'no-store',
    })
  }
  finally {
    clearStoredToken()
  }
}

// 短信登录弹层：对应旧版 com-login.vue 的短信登录部分（微信登录仅小程序端，Web 端不展示）
export function LoginModal({ open, onClose, onLoggedIn }: {
  open: boolean
  onClose: () => void
  onLoggedIn: (user: ClientUserInfo) => void
}) {
  const [area, setArea] = useState<string>(AREA_TAIWAN)
  const [phone, setPhone] = useState('')
  const [smsCode, setSmsCode] = useState('')
  const [sendingSms, setSendingSms] = useState(false)
  const [countdown, setCountdown] = useState(0)
  const [loggingIn, setLoggingIn] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  // 地区选择器：弹层内临时选中项，点「完成」才写回 area（与 wd-picker 的 confirm 行为一致）
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerDraft, setPickerDraft] = useState<string>(AREA_TAIWAN)
  // 滚轮当前位置（小数索引）：拖动时连续变化，松手后吸附到整数项
  const [pickerScroll, setPickerScroll] = useState(0)
  const [pickerDragging, setPickerDragging] = useState(false)
  const pickerDragRef = useRef<{ startY: number, startPos: number, moved: boolean } | null>(null)

  const isTaiwan = area === AREA_TAIWAN
  const isPhoneValid = phone !== ''
  const phoneInvalidMessage = isTaiwan ? TAIWAN_PHONE_INVALID_MSG : DEFAULT_PHONE_INVALID_MSG
  const areaName = AREA_CODE_LIST.find(item => item.area_code === area)?.area_name ?? ''

  // 挂载后恢复上次选择的地区（SSR 首屏先用默认值，避免 hydration 不一致）
  useEffect(() => {
    const saved = getStoredArea()
    setArea(saved)
    setPickerDraft(saved)
  }, [])

  // 倒计时：每秒减 1，归零后自动停止（旧版 setInterval 行为）
  const counting = countdown > 0
  useEffect(() => {
    if (!counting) return
    const timer = setInterval(() => setCountdown(c => Math.max(c - 1, 0)), 1000)
    return () => clearInterval(timer)
  }, [counting])

  function showToast(message: string) {
    setToast(message)
    setTimeout(() => setToast(null), 1500)
  }

  // 对应旧版 resetLoginParams：关闭或登录成功后清空输入与倒计时
  function resetLoginParams() {
    setPhone('')
    setSmsCode('')
    setSendingSms(false)
    setCountdown(0)
    setPickerOpen(false)
  }

  function handleClose() {
    resetLoginParams()
    onClose()
  }

  // 每次打开都以当前已生效的地区为起点，取消时不会残留上次未确认的选择
  function openPicker() {
    setPickerDraft(area)
    setPickerScroll(getAreaIndex(area))
    setPickerOpen(true)
  }

  function confirmPicker() {
    setArea(pickerDraft)
    storeArea(pickerDraft)
    setPickerOpen(false)
  }

  // 按下：记录起点与当前位置，并捕获指针，保证手指滑出列表区域仍能继续拖动
  function handlePickerPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    pickerDragRef.current = { startY: e.clientY, startPos: pickerScroll, moved: false }
    setPickerDragging(true)
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  // 移动：手指上滑内容向上滚，索引增大；超过 5px 才判定为拖动，避免误触
  function handlePickerPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = pickerDragRef.current
    if (!drag) return
    const dy = e.clientY - drag.startY
    if (Math.abs(dy) > 5) drag.moved = true
    setPickerScroll(clampAreaIndex(drag.startPos - dy / PICKER_ITEM_HEIGHT))
  }

  // 抬起：拖动则吸附到最近项；未拖动视为点击，选中被点击的那一行（点击位置相对列表中心换算）
  function handlePickerPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const drag = pickerDragRef.current
    pickerDragRef.current = null
    setPickerDragging(false)
    if (!drag) return
    let target: number
    if (drag.moved) {
      target = Math.round(pickerScroll)
    }
    else {
      const rect = e.currentTarget.getBoundingClientRect()
      const offsetFromCenter = e.clientY - rect.top - PICKER_COLUMN_HEIGHT / 2
      target = Math.round(pickerScroll + offsetFromCenter / PICKER_ITEM_HEIGHT)
    }
    const index = clampAreaIndex(target)
    setPickerScroll(index)
    setPickerDraft(AREA_CODE_LIST[index].area_code)
  }

  async function handleSendSms() {
    if (!isPhoneValid) {
      showToast(phoneInvalidMessage)
      return
    }
    try {
      setSendingSms(true)
      const res = await postJson<unknown>('/api/client/sendSms', { phone, choice: 1, area_code: area })
      if (res.code !== 0) {
        showToast(res.msg)
        return
      }
      showToast('驗證碼已發送')
      setCountdown(60)
    }
    catch {
      showToast('系統繁忙,請稍後重試')
    }
    finally {
      setSendingSms(false)
    }
  }

  async function handleSmsLogin() {
    if (!isPhoneValid) {
      showToast(phoneInvalidMessage)
      return
    }
    if (!smsCode) {
      showToast('請輸入驗證碼')
      return
    }
    try {
      setLoggingIn(true)
      // gclid 由广告落地时写入 localStorage，登录时带上以便注册归因
      const gclid = window.localStorage.getItem('gclid') ?? ''
      const res = await postJson<{ token: string }>('/api/client/smsLogin', {
        phone,
        code: Number(smsCode),
        area_code: area,
        ...(gclid ? { gclid } : {}),
      })
      if (res.code !== 0 || !res.data?.token) {
        showToast(res.msg)
        return
      }
      storeToken(res.data.token)
      const user = await fetchUserInfo(res.data.token)
      if (!user) {
        showToast('獲取用戶信息失敗，請稍後重試')
        return
      }
      showToast('登錄成功')
      // 与旧版一致：提示展示约 800ms 后再关闭弹层
      setTimeout(() => {
        resetLoginParams()
        onLoggedIn(user)
      }, 800)
    }
    catch {
      showToast('系統繁忙,請稍後重試')
    }
    finally {
      setLoggingIn(false)
    }
  }

  function handleGoogleLogin() {
    if (!GOOGLE_CLIENT_ID) {
      showToast('Google 登錄未配置')
      return
    }
    // Google OAuth 与 /api/client/googleLogin 尚未迁移
    showToast('谷歌登錄尚未接入')
  }

  if (!open) return null

  // 旧版 wd-picker 底部弹层中，选中项所在的滚筒位置：选中项居中于 200px 列高
  const selectedTop = (PICKER_COLUMN_HEIGHT - PICKER_ITEM_HEIGHT) / 2

  return (
    // 弹层限定在移动端外壳内（position absolute），与旧版 wd-popup h-full 视觉一致
    <div style={{ position: 'absolute', inset: 0, zIndex: 1000, display: 'flex', flexDirection: 'column', background: '#fff' }}>
      {/* 对应旧版 com-navbar 占位高度 44px（无标题、无左侧按钮） */}
      <div style={{ height: 44, flexShrink: 0 }} />

      {/* 小程序 logo：对应 .header pt-20vh + logo w-200rpx */}
      <div className="flex justify-center" style={{ paddingTop: '20vh' }}>
        <img src="/static/images/logo.png" alt="" style={{ width: r(200), height: 'auto', display: 'block' }} />
      </div>

      {/* 主体：对应 .body flex-1 justify-end px-30rpx pb-20% */}
      <div className="flex flex-1 flex-col justify-end" style={{ padding: `0 ${r(30)} 20%` }}>
        {/* 手机号输入行：对应 .input-item（高 44px、边框 #f0f0f0、圆角 999px，margin-top 20rpx） */}
        <div className="flex items-center" style={{ height: 44, padding: '0 10px', gap: r(20), marginTop: r(20), border: '1px solid #f0f0f0', borderRadius: 999 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {/* 地区按钮：wd-button size=small plain block（primary 幽灵样式） */}
            <button
              type="button"
              onClick={openPicker}
              style={{
                width: '100%',
                height: 28,
                padding: '0 12px',
                fontSize: 12,
                lineHeight: 1,
                color: COLOR_PRIMARY_BG,
                background: '#fff',
                border: `1px solid ${COLOR_PRIMARY_BG}`,
                borderRadius: 999,
              }}
            >
              {areaName}
            </button>
          </div>
          <input
            value={phone}
            onChange={e => setPhone(e.target.value)}
            type="number"
            placeholder={isTaiwan ? '請輸入手機號，格式為 0912345678' : '請輸入手機號'}
            style={{ flex: 3, minWidth: 0, height: 24, padding: 0, border: 'none', outline: 'none', background: 'none', fontSize: 14, color: COLOR_INPUT_TEXT }}
            className="placeholder:text-[#bfbfbf]"
          />
        </div>

        {/* 验证码输入行：对应第二个 .input-item，后缀为获取验证码 small 按钮 */}
        <div className="flex items-center" style={{ height: 44, padding: '0 10px', gap: r(20), marginTop: r(20), border: '1px solid #f0f0f0', borderRadius: 999 }}>
          <input
            value={smsCode}
            onChange={e => setSmsCode(e.target.value)}
            type="number"
            placeholder="請輸入驗證碼"
            style={{ flex: 1, minWidth: 0, height: 24, padding: 0, border: 'none', outline: 'none', background: 'none', fontSize: 14, color: COLOR_INPUT_TEXT }}
            className="placeholder:text-[#bfbfbf]"
          />
          <div className="flex h-full items-center" style={{ flexShrink: 0 }}>
            <button
              type="button"
              onClick={handleSendSms}
              disabled={!isPhoneValid || sendingSms || countdown > 0}
              style={{
                height: 28,
                padding: '0 12px',
                fontSize: 12,
                lineHeight: 1,
                color: COLOR_PRIMARY_TEXT,
                background: COLOR_PRIMARY_BG,
                border: 'none',
                borderRadius: 999,
                opacity: !isPhoneValid || sendingSms || countdown > 0 ? 0.6 : 1,
              }}
            >
              {countdown > 0 ? `${countdown}s` : '獲取驗證碼'}
            </button>
          </div>
        </div>

        {/* 登录按钮：wd-button size=large block（高 44px、字号 16px、主色） */}
        <button
          type="button"
          onClick={handleSmsLogin}
          disabled={loggingIn}
          style={{
            width: '100%',
            height: 44,
            marginTop: r(32),
            padding: '0 36px',
            fontSize: 16,
            lineHeight: 1,
            color: COLOR_PRIMARY_TEXT,
            background: COLOR_PRIMARY_BG,
            border: 'none',
            borderRadius: 999,
            opacity: loggingIn ? 0.6 : 1,
          }}
        >
          登錄
        </button>

        {/* 暂不登录：wd-button size=large plain type=info block */}
        <button
          type="button"
          onClick={handleClose}
          style={{
            width: '100%',
            height: 44,
            marginTop: r(16),
            padding: '0 36px',
            fontSize: 16,
            lineHeight: 1,
            color: COLOR_TEXT_INFO_PLAIN,
            background: '#fff',
            border: `1px solid ${COLOR_BORDER_INFO_PLAIN}`,
            borderRadius: 999,
          }}
        >
          暫不登錄
        </button>

        {/* 分割线：wd-divider（margin 80rpx 0 42rpx，字号 14px，颜色与线条 rgba(0,0,0,0.45)） */}
        <div className="flex items-center" style={{ margin: `${r(80)} 0 ${r(42)}`, padding: '0 15px', fontSize: 14, color: COLOR_BORDER_INFO_PLAIN }}>
          <div style={{ flex: 1, height: 1, background: COLOR_BORDER_INFO_PLAIN, marginRight: 12 }} />
          或使用其他登錄方式
          <div style={{ flex: 1, height: 1, background: COLOR_BORDER_INFO_PLAIN, marginLeft: 12 }} />
        </div>

        {/* Google 登录：wd-button size=large plain type=info block */}
        <button
          type="button"
          onClick={handleGoogleLogin}
          className="flex items-center justify-center"
          style={{
            width: '100%',
            height: 44,
            padding: '0 36px',
            fontSize: 16,
            lineHeight: 1,
            color: COLOR_TEXT_INFO_PLAIN,
            background: '#fff',
            border: `1px solid ${COLOR_BORDER_INFO_PLAIN}`,
            borderRadius: 999,
            gap: r(10),
          }}
        >
          <img src="/static/images/google-l.png" alt="" style={{ width: r(36), height: r(36) }} />
          使用谷歌賬戶登錄
        </button>
      </div>

      {/* 底部协议说明：对应 .footer px-30rpx pb-40rpx pt-20rpx + text-sm（14px / 20px） */}
      <div style={{ padding: `${r(20)} ${r(30)} ${r(40)}`, textAlign: 'center', fontSize: 14, lineHeight: '20px', color: COLOR_GRAY_TEXT }}>
        登錄即表示同意
        {/* 文章 id 与后台 mh_article 约定：1 用户协议、2 隐私政策 */}
        <Link href="/article?id=1" style={{ color: COLOR_LINK }}>《用戶協議》</Link>
        和
        <Link href="/article?id=2" style={{ color: COLOR_LINK }}>《隱私政策》</Link>
      </div>

      {/* 地区选择底部弹层：对应 wd-picker（toolbar 54px、取消 #666、完成 #FFE809、列高 200px、项高 35px） */}
      {pickerOpen && (
        <div
          onClick={() => setPickerOpen(false)}
          style={{ position: 'absolute', inset: 0, zIndex: 1100, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', background: 'rgba(0, 0, 0, 0.6)' }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{ background: '#fff', borderRadius: '16px 16px 0 0', overflow: 'hidden' }}
          >
            {/* 工具栏：取消 / 完成，高 54px */}
            <div className="flex items-center justify-between" style={{ height: 54, fontSize: 16 }}>
              <div onClick={() => setPickerOpen(false)} style={{ padding: '24px 15px 14px', color: COLOR_PICKER_CANCEL, lineHeight: '16px', cursor: 'pointer' }}>取消</div>
              <div onClick={confirmPicker} style={{ padding: '24px 15px 14px', color: COLOR_PICKER_FINISH, lineHeight: '16px', cursor: 'pointer' }}>完成</div>
            </div>
            {/* 选项区：padding 10px 0，列高 200px，选中条背景 #f5f5f5 */}
            <div style={{ padding: '10px 0' }}>
              {/* 滚轮区：支持按住拖动与点击选中；touchAction none 防止手势被页面滚动抢走 */}
              <div
                onPointerDown={handlePickerPointerDown}
                onPointerMove={handlePickerPointerMove}
                onPointerUp={handlePickerPointerUp}
                onPointerCancel={handlePickerPointerUp}
                style={{ position: 'relative', height: PICKER_COLUMN_HEIGHT, overflow: 'hidden', background: '#fff', touchAction: 'none', userSelect: 'none' }}
              >
                <div style={{ position: 'absolute', left: 0, right: 0, top: selectedTop, height: PICKER_ITEM_HEIGHT, background: COLOR_PICKER_SELECT_BG }} />
                {AREA_CODE_LIST.map((item, index) => {
                  // 选中项取四舍五入后的位置，拖动中字号随最近项切换
                  const active = Math.round(pickerScroll) === index
                  return (
                    <div
                      key={item.area_code}
                      style={{
                        position: 'absolute',
                        left: 0,
                        right: 0,
                        top: selectedTop + (index - pickerScroll) * PICKER_ITEM_HEIGHT,
                        height: PICKER_ITEM_HEIGHT,
                        lineHeight: `${PICKER_ITEM_HEIGHT}px`,
                        textAlign: 'center',
                        padding: '0 6px',
                        fontSize: active ? 18 : 16,
                        color: 'rgba(0, 0, 0, 0.85)',
                        pointerEvents: 'none',
                        // 拖动时即时跟手，松手后平滑吸附
                        transition: pickerDragging ? 'none' : 'top 0.2s ease, font-size 0.2s ease',
                      }}
                    >
                      {item.area_name}
                    </div>
                  )
                })}
                {/* 上下渐隐遮罩：对应 wd-picker-view 的 mask（非交互）；中间选中区必须完全透明，否则会把选项文字蒙淡 */}
                <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: 'linear-gradient(180deg, rgba(255,255,255,0.9) 0%, rgba(255,255,255,0) 40%, rgba(255,255,255,0) 60%, rgba(255,255,255,0.9) 100%)' }} />
              </div>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="hx-toast">{toast}</div>}
    </div>
  )
}

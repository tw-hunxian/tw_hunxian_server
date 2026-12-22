'use client'

import type { CSSProperties } from 'react'
import type { ApiResult } from '@/lib/response'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BagCard } from '@/components/bag/bag-card'
import { fetchUserInfo, getStoredToken, LoginModal, type ClientUserInfo } from '@/components/auth/login-modal'
import { RollCreateAdd, type RollPrizePick } from '@/components/roll/create-add'

const r = (value: number) => `calc(${value} * var(--rpx))`

const pageStyle: CSSProperties = { backgroundColor: '#F9F9EF' }
const navbarStyle: CSSProperties = {
  position: 'relative',
  boxSizing: 'content-box',
  display: 'flex',
  alignItems: 'center',
  height: 44,
  flexShrink: 0,
  paddingTop: 'env(safe-area-inset-top)',
}

function validLength(val: string, limit: number | [number, number]): boolean {
  const strLength = String(val).length
  if (Array.isArray(limit)) {
    const [min, max] = limit
    return strLength >= min && strLength <= max
  }
  return strLength <= limit
}

function toDatetimeLocalValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function fromDatetimeLocal(value: string): string {
  if (!value) return ''
  return value.replace('T', ' ') + (value.length === 16 ? ':00' : '')
}

// 創建房間：对应旧版 create.vue
export default function Page() {
  const router = useRouter()
  const [user, setUser] = useState<ClientUserInfo | null>(null)
  const [needLogin, setNeedLogin] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [desc, setDesc] = useState('')
  const [attrType, setAttrType] = useState(1)
  const [attrValue, setAttrValue] = useState('')
  const [startLocal, setStartLocal] = useState('')
  const [endLocal, setEndLocal] = useState('')
  const [selected, setSelected] = useState<RollPrizePick[]>([])
  const [addOpen, setAddOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const now = useMemo(() => new Date(), [])
  const maxDate = useMemo(() => {
    const d = new Date()
    d.setMonth(d.getMonth() + 2)
    return d
  }, [])
  const minLocal = toDatetimeLocalValue(now)
  const maxLocal = toDatetimeLocalValue(maxDate)

  const totalPrice = selected.reduce(
    (acc, item) => acc + Number(item.recovery_price || 0) * Number(item.change_num || 0),
    0,
  )

  function showToast(message: string) {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 1500)
  }

  useEffect(() => {
    const token = getStoredToken()
    if (!token) {
      setNeedLogin(true)
      setLoginOpen(true)
      return
    }
    void fetchUserInfo(token).then((u) => {
      if (!u) {
        setNeedLogin(true)
        setLoginOpen(true)
        return
      }
      setUser(u)
    })
  }, [])

  function validate(): boolean {
    if (!title) {
      setFieldError('請輸入房間名稱')
      return false
    }
    if (!validLength(title, 12)) {
      setFieldError('房間名稱長度不得大於12個字')
      return false
    }
    if (!desc) {
      setFieldError('請輸入活動介紹')
      return false
    }
    if (!validLength(desc, 12)) {
      setFieldError('活動介紹長度不得大於12個字')
      return false
    }
    if (!attrValue && attrType === 1) {
      setFieldError('請輸入密碼')
      return false
    }
    if (!attrValue && attrType === 2) {
      setFieldError('請輸入流水金額')
      return false
    }
    if (attrType === 1 && !validLength(attrValue, [6, 30])) {
      setFieldError('密碼長度需6-30位')
      return false
    }
    if (attrType === 2 && Number(attrValue) < 0) {
      setFieldError('流水金額需大於0')
      return false
    }
    if (!startLocal) {
      setFieldError('請選擇開始時間')
      return false
    }
    if (!endLocal) {
      setFieldError('請選擇結束時間')
      return false
    }
    const startMs = new Date(startLocal).getTime()
    const endMs = new Date(endLocal).getTime()
    if (startMs >= endMs) {
      setFieldError('開始時間不能大於結束時間')
      return false
    }
    if ((endMs - Date.now()) / 60000 < 10) {
      setFieldError('結束時間不能小於當前時間十分鐘')
      return false
    }
    setFieldError(null)
    return true
  }

  async function handleSubmit() {
    if (!validate()) return
    if (selected.length === 0) {
      showToast('請添加賞品')
      return
    }
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    setSubmitting(true)
    try {
      const order_prize = JSON.stringify(
        selected.map(it => ({ goods_id: it.goods_id, num: it.change_num })),
      )
      const res = await fetch('/api/client/roll/create', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title,
          desc,
          attr_type: attrType,
          attr_value: attrValue,
          start_time: fromDatetimeLocal(startLocal),
          end_time: fromDatetimeLocal(endLocal),
          order_prize,
        }),
      })
      const body = (await res.json()) as ApiResult<null>
      if (body.code === 0) {
        showToast('創建成功,等待審核')
        setTimeout(() => router.replace('/roll/record-create'), 800)
        return
      }
      showToast(body.msg || '系統繁忙,請稍後重試')
    }
    catch {
      showToast('系統繁忙,請稍後重試')
    }
    finally {
      setSubmitting(false)
    }
  }

  function handleAdd(item: RollPrizePick) {
    setSelected((prev) => {
      const exists = prev.find(it => it.goods_id === item.goods_id)
      if (exists) {
        return prev.map(it => (it.goods_id === item.goods_id ? { ...item, selected: true } : it))
      }
      return [...prev, { ...item, selected: true }]
    })
  }

  function handleDelete(item: RollPrizePick) {
    setSelected(prev => prev.filter(it => it.goods_id !== item.goods_id))
  }

  if (needLogin && !user) {
    return (
      <div className="hx-shell" style={pageStyle}>
        <LoginModal
          open={loginOpen}
          onClose={() => setLoginOpen(false)}
          onLoggedIn={() => {
            setLoginOpen(false)
            setNeedLogin(false)
            const token = getStoredToken()
            if (token) void fetchUserInfo(token).then((u) => { if (u) setUser(u) })
          }}
        />
      </div>
    )
  }

  return (
    <div className="hx-shell relative flex flex-col" style={pageStyle}>
      <header style={navbarStyle}>
        <button type="button" className="absolute left-[15px]" onClick={() => router.back()}>
          <img src="/static/images/roll-back.png" alt="" style={{ width: 30, height: 30 }} />
        </button>
        <div className="mx-auto" style={{ fontSize: 17, fontWeight: 600 }}>創建房間</div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto" style={{ padding: r(24) }}>
        <div className="overflow-hidden rounded-[10px] bg-white">
          <label className="flex items-center border-b border-black/5 px-4 py-3">
            <span className="w-[70px] shrink-0" style={{ fontSize: r(28) }}>創建人</span>
            <input
              readOnly
              value={user?.nickname ?? ''}
              className="min-w-0 flex-1 bg-transparent outline-none"
              style={{ fontSize: r(28) }}
            />
          </label>
          <label className="flex items-center border-b border-black/5 px-4 py-3">
            <span className="w-[70px] shrink-0" style={{ fontSize: r(28) }}>房間名稱</span>
            <input
              value={title}
              maxLength={12}
              placeholder="請輸入房間名稱，最多12個字"
              className="min-w-0 flex-1 bg-transparent outline-none"
              style={{ fontSize: r(28) }}
              onChange={e => setTitle(e.target.value)}
            />
          </label>
          <label className="flex items-center border-b border-black/5 px-4 py-3">
            <span className="w-[70px] shrink-0" style={{ fontSize: r(28) }}>活動介紹</span>
            <input
              value={desc}
              maxLength={12}
              placeholder="請輸入活動介紹，最多12個字"
              className="min-w-0 flex-1 bg-transparent outline-none"
              style={{ fontSize: r(28) }}
              onChange={e => setDesc(e.target.value)}
            />
          </label>
          <label className="flex items-center border-b border-black/5 px-4 py-3">
            <span className="w-[70px] shrink-0" style={{ fontSize: r(28) }}>房間類型</span>
            <select
              value={attrType}
              className="min-w-0 flex-1 bg-transparent outline-none"
              style={{ fontSize: r(28) }}
              onChange={(e) => {
                setAttrType(Number(e.target.value))
                setAttrValue('')
              }}
            >
              <option value={1}>密碼</option>
              <option value={2}>流水</option>
            </select>
          </label>
          {attrType === 1 && (
            <label className="flex items-center border-b border-black/5 px-4 py-3">
              <span className="w-[70px] shrink-0" style={{ fontSize: r(28) }}>房間密碼</span>
              <input
                type="password"
                value={attrValue}
                placeholder="請輸入密碼"
                className="min-w-0 flex-1 bg-transparent outline-none"
                style={{ fontSize: r(28) }}
                onChange={e => setAttrValue(e.target.value)}
              />
            </label>
          )}
          {attrType === 2 && (
            <label className="flex items-center border-b border-black/5 px-4 py-3">
              <span className="w-[70px] shrink-0" style={{ fontSize: r(28) }}>流水金額</span>
              <input
                type="number"
                value={attrValue}
                placeholder="活動時間内流水達到額度即可進入房間"
                className="min-w-0 flex-1 bg-transparent outline-none"
                style={{ fontSize: r(28) }}
                onChange={e => setAttrValue(e.target.value)}
              />
            </label>
          )}
          <label className="flex items-center border-b border-black/5 px-4 py-3">
            <span className="w-[70px] shrink-0" style={{ fontSize: r(28) }}>開始時間</span>
            <input
              type="datetime-local"
              value={startLocal}
              min={minLocal}
              max={maxLocal}
              className="min-w-0 flex-1 bg-transparent outline-none"
              style={{ fontSize: r(26) }}
              onChange={e => setStartLocal(e.target.value)}
            />
          </label>
          <label className="flex items-center px-4 py-3">
            <span className="w-[70px] shrink-0" style={{ fontSize: r(28) }}>結束時間</span>
            <input
              type="datetime-local"
              value={endLocal}
              min={startLocal || minLocal}
              max={maxLocal}
              className="min-w-0 flex-1 bg-transparent outline-none"
              style={{ fontSize: r(26) }}
              onChange={e => setEndLocal(e.target.value)}
            />
          </label>
        </div>
        {fieldError && (
          <div className="mt-2" style={{ fontSize: r(24), color: '#fa4350' }}>{fieldError}</div>
        )}

        <div className="mt-3 rounded-[10px] bg-white" style={{ marginTop: r(24) }}>
          <div style={{ padding: '10px 15px' }}>
            <span style={{ fontSize: 14, color: '#333' }}>添加賞品</span>
            <span className="ml-3" style={{ fontSize: 12, color: '#333', marginLeft: r(24) }}>
              已選
              {selected.length}
              個 價值
              {totalPrice}
              水晶
            </span>
          </div>
          <div className="flex flex-col" style={{ gap: r(20), padding: '0 15px 15px' }}>
            {selected.map(item => (
              <div key={item.goods_id} className="relative">
                <BagCard
                  data={item}
                  isSelect={false}
                  onToggleSelect={() => {}}
                  onChangeNum={() => {}}
                />
                <button
                  type="button"
                  className="absolute"
                  style={{ top: r(-20), right: r(-10), padding: r(16), color: 'red', fontSize: 20 }}
                  onClick={() => handleDelete(item)}
                >
                  ✕
                </button>
              </div>
            ))}
            <button
              type="button"
              className="flex items-center justify-center rounded-lg border border-dashed border-[#bfbfbf]"
              style={{ height: r(140) }}
              onClick={() => setAddOpen(true)}
            >
              <span style={{ fontSize: 28, color: '#bfbfbf' }}>+</span>
            </button>
          </div>
        </div>
      </div>

      <div style={{ padding: r(24), paddingBottom: r(40) }}>
        <button
          type="button"
          className="w-full rounded-full"
          style={{
            background: '#FFCB10',
            color: '#000',
            fontSize: r(30),
            fontWeight: 600,
            padding: `${r(24)} 0`,
            opacity: submitting ? 0.6 : 1,
          }}
          disabled={submitting}
          onClick={() => void handleSubmit()}
        >
          {submitting ? '創建中...' : '提交'}
        </button>
      </div>

      <RollCreateAdd
        open={addOpen}
        selected={selected}
        onClose={() => setAddOpen(false)}
        onAdd={handleAdd}
        onRemove={handleDelete}
      />

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => {
          setLoginOpen(false)
          setNeedLogin(false)
          const token = getStoredToken()
          if (token) void fetchUserInfo(token).then((u) => { if (u) setUser(u) })
        }}
      />
      {toast && <div className="hx-toast">{toast}</div>}
    </div>
  )
}

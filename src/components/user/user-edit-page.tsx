'use client'

import type { ApiResult } from '@/lib/response'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import type { ClientUserInfo } from '@/components/auth/login-modal'
import { fetchUserInfo, getStoredToken, LoginModal } from '@/components/auth/login-modal'

const r = (n: number) => `calc(${n} * var(--rpx))`
const NAV_HEIGHT = 60
const IMAGE_BASE = (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_IMAGE_BASEURL) || ''

function toFullAvatar(path: string): string {
  if (!path) return '/static/images/user-default-avatar.png'
  if (/^https?:\/\//i.test(path) || path.startsWith('blob:') || path.startsWith('/static/')) return path
  const base = IMAGE_BASE.replace(/\/+$/, '')
  if (!base) return path.startsWith('/') ? path : `/${path}`
  return `${base}/${path.replace(/^\/+/, '')}`
}

export function UserEditPage() {
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  const [loginOpen, setLoginOpen] = useState(false)
  const [user, setUser] = useState<ClientUserInfo | null>(null)
  const [nickname, setNickname] = useState('')
  const [avatar, setAvatar] = useState('') // 展示用（可 blob / 全路径）
  const [avatarPath, setAvatarPath] = useState('') // 入库相对路径
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(null), 1500)
  }

  useEffect(() => {
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    fetchUserInfo(token).then((u) => {
      if (!u) {
        setLoginOpen(true)
        return
      }
      setUser(u)
      setNickname(u.nickname || '')
      setAvatar(u.avatar || '')
      setAvatarPath(u.avatar || '')
    }).catch(() => setLoginOpen(true))
  }, [])

  function handlePickAvatar() {
    fileRef.current?.click()
  }

  function onFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (pendingFile && avatar.startsWith('blob:')) URL.revokeObjectURL(avatar)
    const url = URL.createObjectURL(file)
    setPendingFile(file)
    setAvatar(url)
  }

  async function uploadAvatar(file: File, token: string): Promise<string> {
    const form = new FormData()
    form.append('file', file)
    form.append('type', '2') // IMAGET_TYPE_AVATAR
    const res = await fetch('/api/client/global/imageUpload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    })
    const json = await res.json() as ApiResult<{ url: string }>
    if (json.code !== 0 || !json.data?.url) throw new Error(json.msg || '上傳失敗')
    return json.data.url
  }

  async function handleSave() {
    const token = getStoredToken()
    if (!token) {
      setLoginOpen(true)
      return
    }
    if (!pendingFile && !avatarPath && !avatar) {
      showToast('請選擇圖片')
      return
    }
    setSaving(true)
    try {
      let nextAvatar = avatarPath
      if (pendingFile) {
        showToast('上傳中…')
        nextAvatar = await uploadAvatar(pendingFile, token)
      }
      const res = await fetch('/api/client/user/userEdit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ nickname, avatar: nextAvatar }),
      })
      const json = await res.json() as ApiResult<null>
      if (json.code !== 0) {
        showToast(json.msg || '保存失敗')
        return
      }
      showToast('保存成功')
      const refreshed = await fetchUserInfo(token)
      if (refreshed) setUser(refreshed)
      setTimeout(() => router.back(), 800)
    }
    catch (err) {
      showToast(err instanceof Error ? err.message : '保存失敗')
    }
    finally {
      setSaving(false)
    }
  }

  return (
    <div className="hx-shell" style={{ backgroundColor: '#F8F8F8', backgroundImage: 'none' }}>
      <header
        className="relative shrink-0"
        style={{
          boxSizing: 'content-box',
          height: NAV_HEIGHT,
          paddingTop: 'env(safe-area-inset-top)',
          background: '#fff',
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
          <div style={{ fontSize: r(32), fontWeight: 700 }}>個人資料</div>
        </div>
      </header>

      <div className="hx-scroll">
        <div
          style={{
            margin: `${r(24)} ${r(30)}`,
            overflow: 'hidden',
            borderRadius: 8,
            background: '#fff',
            boxShadow: '0 4px 8px 0 rgba(0,0,0,0.02)',
          }}
        >
          {/* 頭像行：对齐 wd-cell large is-link */}
          <button
            type="button"
            onClick={handlePickAvatar}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: `${r(28)} ${r(30)}`,
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            <span style={{ width: r(150), fontSize: r(28), color: '#000', fontWeight: 500 }}>頭像</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: r(12), marginLeft: 'auto' }}>
              <img
                src={toFullAvatar(avatar)}
                alt=""
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  objectFit: 'cover',
                  transform: 'scale(1.3)',
                  background: '#eee',
                }}
              />
              <span style={{ color: '#c0c4cc', fontSize: 16 }}>›</span>
            </span>
          </button>
          <div style={{ height: 1, background: 'rgba(0,0,0,0.06)', marginLeft: r(30) }} />

          {/* 昵稱行 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: `${r(28)} ${r(30)}`,
            }}
          >
            <span style={{ width: r(150), flexShrink: 0, fontSize: r(28), color: '#000', fontWeight: 500 }}>昵稱</span>
            <input
              value={nickname}
              onChange={e => setNickname(e.target.value)}
              placeholder="請輸入昵稱"
              maxLength={8}
              style={{
                flex: 1,
                border: 'none',
                outline: 'none',
                textAlign: 'right',
                fontSize: r(28),
                background: 'transparent',
                color: '#000',
              }}
            />
            <span style={{ color: '#c0c4cc', fontSize: 16, marginLeft: r(8) }}>›</span>
          </div>
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={onFileChange}
      />

      {/* 对齐 wd-button large fixed bottom */}
      <button
        type="button"
        disabled={saving || !user}
        onClick={() => void handleSave()}
        style={{
          position: 'fixed',
          left: '50%',
          bottom: r(60),
          transform: 'translateX(-50%)',
          width: r(500),
          height: 44,
          border: 'none',
          borderRadius: 999,
          background: '#FFCB10',
          color: '#000',
          fontSize: 16,
          fontWeight: 500,
          cursor: saving ? 'not-allowed' : 'pointer',
          opacity: saving || !user ? 0.6 : 1,
          zIndex: 20,
        }}
      >
        保存
      </button>

      <LoginModal
        open={loginOpen}
        onClose={() => {
          setLoginOpen(false)
          if (!getStoredToken()) router.back()
        }}
        onLoggedIn={(u) => {
          setUser(u)
          setNickname(u.nickname || '')
          setAvatar(u.avatar || '')
          setAvatarPath(u.avatar || '')
          setLoginOpen(false)
        }}
      />

      {toast && <div className="hx-toast">{toast}</div>}
    </div>
  )
}

import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import './globals.css'

export const metadata: Metadata = {
  title: '魂限一番',
  description: '盲盒与手办社群',
  applicationName: '魂限一番',
  // iOS「加入主畫面」所需能力与图标（对齐旧 H5 PWA）
  appleWebApp: {
    capable: true,
    title: '魂限一番',
    statusBarStyle: 'default',
  },
  icons: {
    icon: [{ url: '/static/images/logo-app.png', sizes: '512x512', type: 'image/png' }],
    apple: [{ url: '/static/images/logo-app.png', sizes: '512x512', type: 'image/png' }],
  },
}

// 移动端视口：禁止缩放，并允许内容延伸到刘海屏安全区（与原 H5 的 viewport 设置一致）
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: '#ffdf5e', // 与旧 PWA theme_color 一致
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen bg-white text-slate-900 antialiased">{children}</body>
    </html>
  )
}

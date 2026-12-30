import type { MetadataRoute } from 'next'

// 对齐旧 H5 vite-plugin-pwa manifest（名称 / 主题色 / 图标）
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: '魂限一番',
    short_name: '魂限一番',
    description: '盲盒与手办社群',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffdf5e',
    theme_color: '#ffdf5e',
    icons: [
      {
        src: '/static/images/logo-app.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/static/images/logo-app.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  }
}

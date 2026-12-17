'use client'

import type { CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { use, useEffect, useState } from 'react'

interface ArticleDetail {
  article_id: number
  title: string
  content: string
}

// 与旧版 rpx 换算一致：750rpx 等于屏宽，由 .hx-shell 上的 --rpx 决定
const r = (value: number) => `calc(${value} * var(--rpx))`

// 对应旧版 flex-page + bg-gradient-to-b：顶部 #FFE079 渐变到 50% 处变为白色，之后纯白
// 覆盖 .hx-shell 默认的首页背景图，否则会出现黄色底图
const pageStyle: CSSProperties = {
  backgroundColor: '#fff',
  backgroundImage: 'linear-gradient(180deg, #FFE079 0%, #FFFFFF 50%, #FFFFFF 100%)',
  backgroundSize: '100% 100%',
  backgroundRepeat: 'no-repeat',
}

// 对应旧版 com-navbar：高 60、透明背景、标题居中加粗单行省略
const navbarStyle: CSSProperties = {
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  height: 60,
  flexShrink: 0,
}

// 对应旧版 .com-navbar__left：绝对定位铺满高度，左右 padding 12px，字号 16px
const navLeftStyle: CSSProperties = {
  position: 'absolute',
  top: 0,
  bottom: 0,
  left: 0,
  display: 'flex',
  alignItems: 'center',
  padding: '0 12px',
  fontSize: 16,
  color: 'rgba(0, 0, 0, 0.9)',
  background: 'none',
  border: 'none',
  cursor: 'pointer',
}

// 对应旧版 .com-navbar__title：最大宽 60%，居中，加粗，超出省略
const navTitleStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  maxWidth: '60%',
  height: '100%',
  margin: '0 auto',
  overflow: 'hidden',
  fontWeight: 600,
  color: 'rgba(0, 0, 0, 0.9)',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

// 文章详情页：对应 tw_user_frontend/src/pagesA/pages/article/index.vue
// 访问形式 /article?id=1（用户协议）、/article?id=2（隐私政策）
export default function Page({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const router = useRouter()
  const { id } = use(searchParams)
  const [article, setArticle] = useState<ArticleDetail | null>(null)

  useEffect(() => {
    const articleId = Number(id ?? 0)
    // 无效 id 不发请求，与旧版 getArticleDetail 的早退逻辑一致
    if (!articleId) return
    fetch(`/api/client/global/articleDetail?article_id=${articleId}`, { cache: 'no-store' })
      .then(res => res.json())
      .then((json: { code: number, data: ArticleDetail | null }) => {
        // 接口失败或文章不存在时保持空白，与旧版不做错误提示的行为一致
        if (json.code === 0 && json.data) setArticle(json.data)
      })
      .catch(() => {})
  }, [id])

  return (
    <div className="hx-shell" style={pageStyle}>
      <header style={navbarStyle}>
        <button type="button" onClick={() => router.back()} style={navLeftStyle}>
          {/* 对应旧版左侧插槽：flex-col 居中，图标 30px，下方「返回」12px 加粗，间距 4rpx */}
          <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: r(4) }}>
            <img src="/static/images/roll-back.png" alt="" style={{ width: 30, height: 30 }} />
            <span style={{ fontSize: 12, fontWeight: 600, lineHeight: 1 }}>返回</span>
          </span>
        </button>
        <div style={navTitleStyle}>{article?.title ?? ''}</div>
      </header>

      <div className="hx-scroll" style={{ padding: r(24) }}>
        {/* 正文为后台录入的富文本 HTML，图片撑满宽度，与旧版 .rich img 样式一致 */}
        <style>{'.hx-article-rich img { display: block; width: 100%; height: auto; }'}</style>
        <div className="hx-article-rich" dangerouslySetInnerHTML={{ __html: article?.content ?? '' }} />
      </div>
    </div>
  )
}

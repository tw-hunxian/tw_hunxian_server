import { and, eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhArticle } from '@/db/schema'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/client/global/articleDetail — 1:1 迁移自 GlobalController::articleDetail
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const articleId = Number(params.get('article_id'))

  if (!Number.isInteger(articleId) || articleId < 1) return fail('文章ID格式有誤')

  // 只返回正常状态（status=0）的文章；查不到时 data 为 null，与旧库 success(null) 一致
  const [row] = await db
    .select({
      article_id: mhArticle.articleId,
      title: mhArticle.title,
      content: mhArticle.content,
    })
    .from(mhArticle)
    .where(and(eq(mhArticle.articleId, articleId), eq(mhArticle.status, 0)))
    .limit(1)

  return ok(row ?? null)
}

import { requireAdminAuth } from '@/lib/admin/auth'
import { getDiyList } from '@/lib/admin/diy-mutate'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// GET /api/admin/box/diy/lists — 对齐 DiyController::lists
export async function GET(req: Request) {
  const auth = await requireAdminAuth(req)
  if (!auth.ok) return auth.response

  const { searchParams } = new URL(req.url)
  const pageRaw = searchParams.get('page')
  const limitRaw = searchParams.get('limit')
  const page = pageRaw == null || pageRaw === '' ? 1 : Number(pageRaw)
  const limit = limitRaw == null || limitRaw === '' ? 20 : Number(limitRaw)
  if (!Number.isInteger(page)) return fail('分页格式有误')
  if (!Number.isInteger(limit)) return fail('分页长度格式有误')

  const goodsName = searchParams.get('goods_name') ?? ''

  const isPresaleRaw = searchParams.get('is_presale')
  let isPresale: number | null = null
  if (isPresaleRaw !== null && isPresaleRaw !== '') {
    if (!Number.isInteger(Number(isPresaleRaw)) || ![0, 1].includes(Number(isPresaleRaw))) {
      return fail('参数有误')
    }
    isPresale = Number(isPresaleRaw)
  }

  const isReleaseRaw = searchParams.get('is_release')
  let isRelease = -1
  if (isReleaseRaw !== null && isReleaseRaw !== '') {
    if (!Number.isInteger(Number(isReleaseRaw))) return fail('上架状态格式不正确')
    isRelease = Number(isReleaseRaw)
  }

  const sortField = (searchParams.get('sort_field') || '').trim()
  const sortValue = (searchParams.get('sort_value') || '').trim()
  if (sortField && sortField !== 'price') return fail('排序规则格式有误')
  if (sortValue && !['asc', 'desc'].includes(sortValue)) return fail('排序值格式有误')

  const data = await getDiyList({
    page,
    limit,
    goodsName,
    isPresale,
    isRelease,
    sortField,
    sortValue,
  })
  return ok(data)
}

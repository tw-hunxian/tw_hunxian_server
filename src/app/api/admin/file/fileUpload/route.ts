import { ImageUploadError, uploadVideoFile } from '@/lib/common/image-upload'
import { requireAdminAuth } from '@/lib/admin/auth'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/admin/file/fileUpload — 对齐 FileController::fileUpload（视频 mp4）
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  try {
    const form = await request.formData()
    const file = form.get('file')
    const typeRaw = form.get('type')
    const type = Number(typeRaw)
    if (!(file instanceof File)) return fail('文件格式有误')
    if (!Number.isInteger(type) || (type !== 1 && type !== 2)) return fail('类型格式有误')

    const data = await uploadVideoFile(file, type)
    return ok(data)
  } catch (error) {
    if (error instanceof ImageUploadError) {
      console.error('[admin/file/fileUpload]', error.message)
      return fail(error.message)
    }
    console.error('[admin/file/fileUpload]', error)
    return fail('系统繁忙，请稍后重试')
  }
}

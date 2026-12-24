import { ImageUploadError, uploadImageFile } from '@/lib/common/image-upload'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/global/imageUpload — 对齐 GlobalController::imageUpload（旧版免登录）
export async function POST(request: Request) {
  try {
    const form = await request.formData()
    const file = form.get('file')
    const type = Number(form.get('type') ?? 2) // 默认头像 type=2
    if (!(file instanceof File)) return fail('請選擇圖片')
    const data = await uploadImageFile(file, Number.isFinite(type) ? type : 2)
    return ok(data)
  }
  catch (error) {
    if (error instanceof ImageUploadError) {
      console.error('[global/imageUpload]', error.message)
      return fail(error.message)
    }
    console.error('[global/imageUpload]', error)
    return fail('系統繁忙,請稍後重試')
  }
}

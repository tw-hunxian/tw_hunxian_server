import { ImageUploadError, uploadImageFile } from '@/lib/common/image-upload'
import { requireAdminAuth } from '@/lib/admin/auth'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// 后台上传文案用简体（uploadImageFile 内部为繁体，在此映射）
function toAdminMsg(msg: string): string {
  return msg
    .replace(/請選擇圖片/g, '请选择图片')
    .replace(/文件最大為/g, '文件最大为')
    .replace(/未配置 OSS 上傳環境變量/g, '未配置 OSS 上传环境变量')
    .replace(/文件上傳失敗/g, '文件上传失败')
    .replace(/當前僅支持 OSS 上傳，請設置/g, '当前仅支持 OSS 上传，请设置')
}

// POST /api/admin/file/imageUpload — 对齐 FileController::imageUpload
export async function POST(request: Request) {
  const auth = await requireAdminAuth(request)
  if (!auth.ok) return auth.response

  try {
    const form = await request.formData()
    const file = form.get('file')
    const typeRaw = form.get('type')
    const type = Number(typeRaw)
    if (!(file instanceof File)) return fail('请选择图片')
    if (!Number.isInteger(type) || type < 0 || type > 4) return fail('类型有误')

    const data = await uploadImageFile(file, type)
    return ok(data)
  } catch (error) {
    if (error instanceof ImageUploadError) {
      console.error('[admin/file/imageUpload]', error.message)
      return fail(toAdminMsg(error.message))
    }
    console.error('[admin/file/imageUpload]', error)
    return fail('系统繁忙，请稍后重试')
  }
}

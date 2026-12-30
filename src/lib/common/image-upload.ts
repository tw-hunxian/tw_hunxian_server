import 'server-only'
import { createHmac } from 'crypto'
import { put } from '@vercel/blob'
import { getBlobReadWriteToken, getOssConfig, getStoresDrive } from '@/lib/env'

export class ImageUploadError extends Error {
  constructor(message: string, public code = 1) {
    super(message)
    this.name = 'ImageUploadError'
  }
}

const IMAGE_TYPE_UI = 0
const IMAGE_TYPE_PHOTO = 1
const IMAGE_TYPE_AVATAR = 2
const IMAGE_TYPE_BANNER = 3
const IMAGE_TYPE_AD = 4
const VIDEO_TYPE = 1 // 对齐旧 OssService::VIDEO_TYPE
const SMALL_IMAGE_SIZE_LIMIT_MB = 1
const MAX_IMAGE_SIZE_LIMIT_MB = 3
const AD_IMAGE_SIZE_LIMIT_MB = 5
const VIDEO_SIZE_LIMIT_MB = 5

function prefixForType(directory: string, type: number): string {
  const per = directory.replace(/^\/+|\/+$/g, '')
  const base = per ? `${per}/` : ''
  if (type === IMAGE_TYPE_UI) return `${base}ui`
  if (type === IMAGE_TYPE_PHOTO) return `${base}photo`
  if (type === IMAGE_TYPE_AVATAR) return `${base}avatar`
  if (type === IMAGE_TYPE_BANNER) return `${base}banner`
  if (type === IMAGE_TYPE_AD) return `${base}detail`
  return `${base}photo`
}

function assertImageSize(sizeBytes: number, type: number) {
  const sizeMb = sizeBytes / (1024 * 1024)
  if (type === IMAGE_TYPE_BANNER && sizeMb > MAX_IMAGE_SIZE_LIMIT_MB) {
    throw new ImageUploadError(`文件最大為 ${MAX_IMAGE_SIZE_LIMIT_MB} MB`)
  }
  if (type === IMAGE_TYPE_AD && sizeMb > AD_IMAGE_SIZE_LIMIT_MB) {
    throw new ImageUploadError(`文件最大為 ${AD_IMAGE_SIZE_LIMIT_MB} MB`)
  }
  if (type !== IMAGE_TYPE_BANNER && type !== IMAGE_TYPE_AD && sizeMb > SMALL_IMAGE_SIZE_LIMIT_MB) {
    throw new ImageUploadError(`文件最大為 ${SMALL_IMAGE_SIZE_LIMIT_MB} MB`)
  }
}

function stampName(originalName: string): string {
  const safe = originalName.replace(/[^\w.\-]+/g, '_') || 'image.jpg'
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  return `${stamp}-${safe}`
}

// 对齐旧 OssService::uploadFile：PutObject + Authorization: OSS
async function uploadToOss(objectKey: string, body: Buffer, contentType: string): Promise<string> {
  const cfg = getOssConfig()
  if (!cfg.accessKeyId || !cfg.accessKeySecret || !cfg.bucket || !cfg.endpoint) {
    throw new ImageUploadError('未配置 OSS 上傳環境變量（OSS_ACCESS_KEY_ID 等）')
  }

  const host = `${cfg.bucket}.${cfg.endpoint.replace(/^https?:\/\//, '')}`
  const date = new Date().toUTCString()
  const resource = `/${cfg.bucket}/${objectKey}`
  const stringToSign = `PUT\n\n${contentType}\n${date}\n${resource}`
  const signature = createHmac('sha1', cfg.accessKeySecret).update(stringToSign).digest('base64')

  const res = await fetch(`https://${host}/${objectKey}`, {
    method: 'PUT',
    headers: {
      Host: host,
      Date: date,
      'Content-Type': contentType,
      'Content-Length': String(body.length),
      Authorization: `OSS ${cfg.accessKeyId}:${signature}`,
    },
    body: new Uint8Array(body),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    console.error('[imageUpload/oss]', res.status, text)
    throw new ImageUploadError('文件上傳失敗')
  }
  return objectKey // 对齐旧版：返回相对路径（无域名）
}

async function uploadToBlob(objectKey: string, body: Buffer, contentType: string, token: string): Promise<string> {
  try {
    // 商品图需浏览器直链；Store 须为 Public，与 access: 'public' 一致
    const blob = await put(objectKey, body, {
      access: 'public',
      token,
      contentType,
      addRandomSuffix: false,
    })
    return blob.url // 完整 https URL，getFullPath 会原样透传
  } catch (err) {
    console.error('[imageUpload/blob]', err)
    throw new ImageUploadError('文件上傳失敗')
  }
}

async function putObject(objectKey: string, body: Buffer, contentType: string): Promise<string> {
  const blobToken = getBlobReadWriteToken()
  if (blobToken) {
    return uploadToBlob(objectKey, body, contentType, blobToken)
  }
  const drive = getStoresDrive()
  if (drive !== 'oss') {
    // S3 本批未迁 SDK；与现网 OSS 配置对齐
    throw new ImageUploadError('當前僅支持 OSS 上傳，請設置 STORES_DRIVE=oss')
  }
  return uploadToOss(objectKey, body, contentType)
}

// 对齐 GlobalController::imageUpload；有 BLOB_READ_WRITE_TOKEN 时优先 Vercel Blob
export async function uploadImageFile(file: File, type = IMAGE_TYPE_AVATAR): Promise<{ url: string }> {
  if (!file || !(file instanceof File) || file.size <= 0) {
    throw new ImageUploadError('請選擇圖片')
  }
  assertImageSize(file.size, type)

  const cfg = getOssConfig()
  const prefix = prefixForType(cfg.directory, type)
  const objectKey = `${prefix}/${stampName(file.name || 'image.jpg')}`
  const buf = Buffer.from(await file.arrayBuffer())
  const contentType = file.type || 'application/octet-stream'
  const url = await putObject(objectKey, buf, contentType)
  return { url }
}

// 对齐 OssService::fileUpload（type=1 视频 mp4，≤5MB）
export async function uploadVideoFile(file: File, type = VIDEO_TYPE): Promise<{ url: string }> {
  if (!file || !(file instanceof File) || file.size <= 0) {
    throw new ImageUploadError('文件格式有误')
  }
  if (type !== VIDEO_TYPE) {
    throw new ImageUploadError('类型格式有误')
  }
  const ext = (file.name.split('.').pop() || '').toLowerCase()
  if (ext !== 'mp4' && file.type !== 'video/mp4') {
    throw new ImageUploadError('文件格式不合法')
  }
  const sizeMb = file.size / (1024 * 1024)
  if (sizeMb > VIDEO_SIZE_LIMIT_MB || sizeMb === 0) {
    throw new ImageUploadError(`文件最大为 ${VIDEO_SIZE_LIMIT_MB} M`)
  }

  const cfg = getOssConfig()
  const per = cfg.directory.replace(/^\/+|\/+$/g, '')
  const prefix = per ? `${per}/video` : 'video'
  const objectKey = `${prefix}/${stampName(file.name || 'video.mp4')}`
  const buf = Buffer.from(await file.arrayBuffer())
  const contentType = file.type || 'video/mp4'
  const url = await putObject(objectKey, buf, contentType)
  return { url }
}

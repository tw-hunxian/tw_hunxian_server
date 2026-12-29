import 'server-only'

/**
 * 服务端环境变量统一读取入口。
 * 业务代码不直接散落 process.env，缺失必需配置时在这里集中报错，便于排查。
 * 注意：这里读取的变量只能在服务端使用，不要带到客户端组件里。
 */

function requireEnv(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new Error(`缺少环境变量 ${name}，请在 .env.local 中配置`)
  }
  return value
}

/** Neon Postgres 连接串，仅数据库模块使用 */
export function getDatabaseUrl(): string {
  return requireEnv('DATABASE_URL')
}

/** 登录态 / Token 签名密钥，后续鉴权模块使用 */
export function getAuthSecret(): string {
  return requireEnv('AUTH_SECRET')
}

/** 对外访问地址，未配置时回退到本地默认值 */
export function getAppUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL?.trim() || 'http://localhost:3004'
}

/** 图片上传驱动：oss（默认）/ s3；与旧后端 STORES_DRIVE 对齐 */
export function getStoresDrive(): 'oss' | 's3' {
  const v = (process.env.STORES_DRIVE || 'oss').trim().toLowerCase()
  return v === 's3' ? 's3' : 'oss'
}

/** 阿里云 OSS（图片上传）；变量名与旧 tw_backend 一致 */
export function getOssConfig() {
  return {
    accessKeyId: process.env.OSS_ACCESS_KEY_ID?.trim() || '',
    accessKeySecret: process.env.OSS_ACCESS_KEY_SECRET?.trim() || '',
    bucket: process.env.OSS_BUCKET?.trim() || '',
    endpoint: process.env.OSS_ENDPOINT?.trim() || '',
    directory: process.env.OSS_DIRECTORY?.trim() || '',
  }
}

/** Vercel Blob 读写 token；有值时图片上传优先走 Blob */
export function getBlobReadWriteToken(): string {
  return process.env.BLOB_READ_WRITE_TOKEN?.trim() || ''
}

/** 后台登录口令，对齐旧 PLATFORM_KEY */
export function getPlatformKey(): string {
  return requireEnv('PLATFORM_KEY')
}

/** 白名单豁免手机号（可选） */
export function getWhiteAdminPhone(): string {
  return process.env.WHITE_ADMIN_PHONE?.trim() || ''
}

/** 大富翁格子数（登录回包字段；未配时默认 20，对齐旧 MONOPOLY_GRID_NUM） */
export function getMonopolyGridNum(): number {
  const n = Number(process.env.MONOPOLY_GRID_NUM || 20)
  return Number.isFinite(n) && n > 0 ? n : 20
}

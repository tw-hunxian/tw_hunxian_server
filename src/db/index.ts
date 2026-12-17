import 'server-only'
import { neon } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-http'
import { getDatabaseUrl } from '@/lib/env'
import * as schema from './schema'

// 数据库连接串统一从 lib/env 读取。未配置时仅导入本模块的接口会报错，
// 不导入 db 的接口（如 /api/health）不受影响。
function createDb() {
  return drizzle({ client: neon(getDatabaseUrl()), schema })
}

export const db = createDb()

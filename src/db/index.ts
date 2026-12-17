import 'server-only'
import { Pool, neonConfig } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-serverless'
import ws from 'ws'
import { getDatabaseUrl } from '@/lib/env'
import * as schema from './schema'

// Node 下无全局 WebSocket 时需显式挂 ws；neon-http 不支持 transaction，改用 WebSocket Pool
neonConfig.webSocketConstructor = ws

// 数据库连接串统一从 lib/env 读取。未配置时仅导入本模块的接口会报错，
// 不导入 db 的接口（如 /api/health）不受影响。
function createDb() {
  const pool = new Pool({ connectionString: getDatabaseUrl() })
  return drizzle({ client: pool, schema })
}

export const db = createDb()

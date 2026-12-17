import { ok } from '@/lib/response'

// 通用健康检查，不依赖数据库，用于确认服务是否启动
export async function GET() {
  return ok({ status: 'up', time: new Date().toISOString() })
}

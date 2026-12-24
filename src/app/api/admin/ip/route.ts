import { ok } from '@/lib/response'
import { getClientRealIp } from '@/lib/admin/client-ip'

// 对齐旧 GET /back/v1/ip
export async function GET(req: Request) {
  return ok(getClientRealIp(req))
}

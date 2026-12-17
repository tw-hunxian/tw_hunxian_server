// 解析 JSON 请求体；非 JSON 或空体视为空对象，由各接口自己的参数校验给出提示
export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const parsed = await request.json()
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  }
  catch {
    return {}
  }
}

// 等价于 Laravel 的 required：undefined / null / 空字符串 视为缺失
export function isMissingParam(value: unknown): boolean {
  return value === undefined || value === null || value === ''
}

// 读取客户端 IP：优先 x-real-ip（与旧库 clientRealIP 默认头一致），其次 x-forwarded-for 首段
export function readClientIp(request: Request): string {
  const realIp = request.headers.get('x-real-ip')?.trim()
  if (realIp) return realIp
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return forwarded || ''
}

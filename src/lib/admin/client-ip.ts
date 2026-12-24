// 对齐旧 BackControllers clientRealIP

export function getClientRealIp(req: Request): string {
  const cdn = req.headers.get('cdn-src-ip')?.trim()
  if (cdn) return cdn

  const clientIp = req.headers.get('client-ip')?.trim()
  if (clientIp && /^([0-9]{1,3}\.){3}[0-9]{1,3}$/.test(clientIp)) return clientIp

  const xff = req.headers.get('x-forwarded-for')
  if (xff) {
    const matches = xff.match(/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/g) || []
    for (const xip of matches) {
      if (!/^(10|172\.16|192\.168)\./.test(xip)) return xip
    }
  }

  const realIp = req.headers.get('x-real-ip')?.trim()
  if (realIp) return realIp

  return '127.0.0.1'
}

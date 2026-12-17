import { handlePlayListRequest } from '@/lib/client/play-list-route'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  return handlePlayListRequest('boundless', request)
}

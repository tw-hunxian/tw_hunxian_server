import { ClientAuthError, requireLoginUid } from '@/lib/client/auth'
import { AddressError, editAddress } from '@/lib/client/address'
import { fail, ok } from '@/lib/response'

export const dynamic = 'force-dynamic'

// POST /api/client/address/editAddress
export async function POST(request: Request) {
  let uid: number
  try {
    uid = await requireLoginUid(request)
  }
  catch (error) {
    if (error instanceof ClientAuthError) return fail(error.message, 1, 401)
    return fail('系統繁忙,請稍後重試')
  }

  let body: {
    address_id?: number
    username?: string
    phone?: string
    city_id?: number
    city?: string
    district_id?: number
    district?: string
    detail?: string
    is_default?: number
  }
  try {
    body = await request.json() as typeof body
  }
  catch {
    return fail('參數錯誤')
  }

  const addressId = Number(body.address_id ?? 0)
  const username = String(body.username ?? '').trim()
  const phone = String(body.phone ?? '').trim()
  const city = String(body.city ?? '').trim()
  const district = String(body.district ?? '').trim()
  const detail = String(body.detail ?? '').trim()
  const isDefault = Number(body.is_default ?? 0)
  const cityId = Number(body.city_id ?? 0)
  const districtId = Number(body.district_id ?? 0)

  if (!Number.isInteger(addressId) || addressId < 1) return fail('地址參數錯誤')
  if (!username) return fail('請填寫收件人')
  if (!phone) return fail('請填寫手機號')
  if (!city) return fail('請填寫城市')
  if (!district) return fail('請填寫地區')
  if (!detail) return fail('請填寫詳細地址')
  if (![0, 1].includes(isDefault)) return fail('默認地址參數錯誤')

  try {
    await editAddress(uid, {
      addressId,
      username,
      phone,
      cityId: Number.isInteger(cityId) ? cityId : 0,
      city,
      districtId: Number.isInteger(districtId) ? districtId : 0,
      district,
      detail,
      isDefault,
    })
    return ok(null)
  }
  catch (error) {
    if (error instanceof AddressError) return fail(error.message)
    console.error('[address/editAddress]', error)
    return fail('系統繁忙,請稍後重試')
  }
}

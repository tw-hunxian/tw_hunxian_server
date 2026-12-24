import 'server-only'
import { and, count, desc, eq } from 'drizzle-orm'
import { db } from '@/db'
import { mhAddress } from '@/db/schema'
import { getHongKongNow } from '@/lib/common/hong-kong-time'
import { buildRedisKey, getRedis } from '@/lib/common/redis'

const STATUS_NORMAL = 0
const STATUS_DELETE = 1
const IS_DEFAULT_YES = 1
const IS_DEFAULT_NO = 0

export class AddressError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AddressError'
  }
}

export type AddressItem = {
  address_id: number
  username: string
  phone: string
  city_id: number
  city: string
  district_id: number
  district: string
  detail: string
  is_default: number
  create_time?: string | null
}

function mapAddress(row: typeof mhAddress.$inferSelect): AddressItem {
  return {
    address_id: Number(row.addressId),
    username: row.username || '',
    phone: row.phone || '',
    city_id: Number(row.cityId ?? 0),
    city: row.city || '',
    district_id: Number(row.districtId ?? 0),
    district: row.district || '',
    detail: row.detail || '',
    is_default: Number(row.isDefault ?? 0),
  }
}

async function withUserLock<T>(uid: number, ttlSec: number, fn: () => Promise<T>): Promise<T> {
  const redis = getRedis()
  const lockKey = buildRedisKey(`user_global_lock:${uid}`)
  const locked = await redis.set(lockKey, '1', 'EX', ttlSec, 'NX')
  if (!locked) throw new AddressError('操作過於頻繁,請稍後重試')
  try {
    return await fn()
  }
  finally {
    await redis.del(lockKey)
  }
}

async function clearDefaultAddress(uid: number) {
  await db
    .update(mhAddress)
    .set({ isDefault: IS_DEFAULT_NO, updateTime: getHongKongNow() })
    .where(and(eq(mhAddress.uid, uid), eq(mhAddress.status, STATUS_NORMAL)))
}

// GET /address/addressList
export async function getAddressList(uid: number, page: number, pageSize: number) {
  const where = and(eq(mhAddress.uid, uid), eq(mhAddress.status, STATUS_NORMAL))
  const [totalRow] = await db.select({ c: count() }).from(mhAddress).where(where)
  const rows = await db
    .select()
    .from(mhAddress)
    .where(where)
    .orderBy(desc(mhAddress.isDefault), desc(mhAddress.addressId))
    .limit(pageSize)
    .offset((page - 1) * pageSize)

  return {
    total: Number(totalRow?.c ?? 0),
    list: rows.map(mapAddress),
  }
}

// 默认地址：先找 is_default=1，否则取最近一条
export async function getDefaultAddress(uid: number, preferDefault = false) {
  if (preferDefault) {
    const [row] = await db
      .select()
      .from(mhAddress)
      .where(and(
        eq(mhAddress.uid, uid),
        eq(mhAddress.status, STATUS_NORMAL),
        eq(mhAddress.isDefault, IS_DEFAULT_YES),
      ))
      .orderBy(desc(mhAddress.addressId))
      .limit(1)
    if (row) return mapAddress(row)
  }
  const [row] = await db
    .select()
    .from(mhAddress)
    .where(and(eq(mhAddress.uid, uid), eq(mhAddress.status, STATUS_NORMAL)))
    .orderBy(desc(mhAddress.addressId))
    .limit(1)
  return row ? mapAddress(row) : null
}

export async function getAddressById(uid: number, addressId: number) {
  const [row] = await db
    .select()
    .from(mhAddress)
    .where(and(
      eq(mhAddress.addressId, addressId),
      eq(mhAddress.uid, uid),
      eq(mhAddress.status, STATUS_NORMAL),
    ))
    .limit(1)
  return row ? mapAddress(row) : null
}

// POST /address/createAddress — city_id/district_id 可 0（无行政区级联时手填名称）
export async function createAddress(uid: number, input: {
  username: string
  phone: string
  cityId: number
  city: string
  districtId: number
  district: string
  detail: string
  isDefault: number
}) {
  return withUserLock(uid, 1, async () => {
    if (input.isDefault === IS_DEFAULT_YES) await clearDefaultAddress(uid)
    const now = getHongKongNow()
    const [row] = await db.insert(mhAddress).values({
      uid,
      username: input.username,
      phone: input.phone,
      cityId: input.cityId,
      city: input.city,
      districtId: input.districtId,
      district: input.district,
      detail: input.detail,
      isDefault: input.isDefault,
      status: STATUS_NORMAL,
      createTime: now,
    }).returning({ addressId: mhAddress.addressId })
    if (!row) throw new AddressError('系統繁忙,請稍後重試')
    return { address_id: row.addressId }
  })
}

// POST /address/editAddress — 对齐 AddressController::editAddress
export async function editAddress(uid: number, input: {
  addressId: number
  username: string
  phone: string
  cityId: number
  city: string
  districtId: number
  district: string
  detail: string
  isDefault: number
}) {
  return withUserLock(uid, 1, async () => {
    const [row] = await db
      .select()
      .from(mhAddress)
      .where(and(eq(mhAddress.addressId, input.addressId), eq(mhAddress.status, STATUS_NORMAL)))
      .limit(1)
    if (!row || Number(row.uid) !== uid) throw new AddressError('未找到收貨地址')

    if (input.isDefault === IS_DEFAULT_YES) await clearDefaultAddress(uid)

    await db
      .update(mhAddress)
      .set({
        username: input.username,
        phone: input.phone,
        cityId: input.cityId,
        city: input.city,
        districtId: input.districtId,
        district: input.district,
        detail: input.detail,
        isDefault: input.isDefault,
        updateTime: getHongKongNow(),
      })
      .where(eq(mhAddress.addressId, input.addressId))
    return null
  })
}

// POST /address/defaultAddress — 切换默认
export async function toggleDefaultAddress(uid: number, addressId: number) {
  return withUserLock(uid, 1, async () => {
    const [row] = await db
      .select()
      .from(mhAddress)
      .where(and(eq(mhAddress.addressId, addressId), eq(mhAddress.status, STATUS_NORMAL)))
      .limit(1)
    if (!row || Number(row.uid) !== uid) throw new AddressError('地址不存在')

    const nextDefault = Math.abs(Number(row.isDefault) - 1)
    if (nextDefault === IS_DEFAULT_YES) await clearDefaultAddress(uid)

    await db
      .update(mhAddress)
      .set({ isDefault: nextDefault, updateTime: getHongKongNow() })
      .where(eq(mhAddress.addressId, addressId))
    return null
  })
}

export async function deleteAddress(uid: number, addressId: number) {
  return withUserLock(uid, 1, async () => {
    const [row] = await db
      .select()
      .from(mhAddress)
      .where(and(eq(mhAddress.addressId, addressId), eq(mhAddress.status, STATUS_NORMAL)))
      .limit(1)
    if (!row || Number(row.uid) !== uid) throw new AddressError('未找到收貨地址')

    await db
      .update(mhAddress)
      .set({ status: STATUS_DELETE, updateTime: getHongKongNow() })
      .where(eq(mhAddress.addressId, addressId))
    return null
  })
}

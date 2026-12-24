import { sql } from 'drizzle-orm'
import { bigint, pgTable, smallint, timestamp, varchar, text } from 'drizzle-orm/pg-core'

// 后台登录相关表（库已迁移，仅补 Drizzle）

export const mhAdmin = pgTable('mh_admin', {
  adminId: bigint('admin_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_admin_admin_id_seq'::regclass)`),
  username: varchar('username', { length: 64 }).notNull().default(''),
  password: varchar('password', { length: 255 }).notNull().default(''),
  nickname: varchar('nickname', { length: 64 }).notNull().default(''),
  phone: varchar('phone', { length: 32 }).notNull().default(''),
  groupId: bigint('group_id', { mode: 'number' }).notNull().default(0),
  loginIp: varchar('login_ip', { length: 64 }).notNull().default(''), // 绑定登录 IP；空则走白名单
  token: varchar('token', { length: 64 }).notNull().default(''),
  isLock: smallint('is_lock').notNull().default(0), // 1 冻结
  status: smallint('status').notNull().default(0), // 0 正常 1 删除
  createTime: timestamp('create_time', { withTimezone: true }),
  updateTime: timestamp('update_time', { withTimezone: true }),
})

export const mhAuthGroup = pgTable('mh_auth_group', {
  groupId: bigint('group_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_auth_group_group_id_seq'::regclass)`),
  name: varchar('name', { length: 64 }).notNull().default(''),
  rules: text('rules').notNull().default(''), // * 或逗号分隔菜单 id
  status: smallint('status').notNull().default(0), // 0 正常
  createTime: timestamp('create_time', { withTimezone: true }),
})

export const mhIpWhitelist = pgTable('mh_ip_whitelist', {
  ipWhitelistId: bigint('ip_whitelist_id', { mode: 'number' }).primaryKey().default(sql`nextval('mh_ip_whitelist_ip_whitelist_id_seq'::regclass)`),
  ip: varchar('ip', { length: 64 }).notNull().default(''),
  remarks: varchar('remarks', { length: 255 }).notNull().default(''),
  status: smallint('status').notNull().default(0), // 0 正常
  createTime: timestamp('create_time', { withTimezone: true }),
})

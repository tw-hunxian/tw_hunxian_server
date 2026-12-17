// 区号常量与 tw_backend/app/Library/AreaCode.php 保持一致；客户端与服务端共用，故不引入 server-only
export const AREA_TAIWAN = '886'
export const AREA_HONG_KONG = '852'

export const AREA_CODE_LIST = [
  { area_code: AREA_TAIWAN, area_name: '台灣' },
  { area_code: AREA_HONG_KONG, area_name: '香港' },
] as const

// 旧库 isValidAreaCode：在白名单内才允许发码 / 登录
export function isValidAreaCode(areaCode: string): boolean {
  return AREA_CODE_LIST.some(item => item.area_code === areaCode)
}

/**
 * 统一 API 响应结构。
 * code 为 0 表示成功，非 0 表示业务错误；HTTP 状态码与业务 code 分开使用。
 */
export interface ApiResult<T> {
  code: number
  msg: string
  data: T | null
}

export function ok<T>(data: T, msg = 'success') {
  return Response.json({ code: 0, msg, data } satisfies ApiResult<T>)
}

export function fail(msg: string, code = 1, status = 400) {
  return Response.json({ code, msg, data: null } satisfies ApiResult<null>, { status })
}

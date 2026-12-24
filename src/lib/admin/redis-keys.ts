// 对齐旧 tw_backend Helpers/functions.php 后台 Redis key

export const ADMIN_LOGIN_TOKEN_PREFIX = 'admin:login:'
export const ADMIN_LOGIN_ERROR_COUNT = 'admin:login:error:count:'
export const ADMIN_LOGIN_IP = 'admin:login:ips'
export const ADMIN_CAPTCHA_PREFIX = 'admin:captcha:'

export const ADMIN_TOKEN_TTL = 14400 // 4 小时，对齐 AdminModel::TOKEN_INVALID
export const ADMIN_CAPTCHA_TTL = 60

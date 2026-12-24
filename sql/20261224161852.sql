-- mh_user 补 email / update_time；mh_user_recharge_order 补 trade_no（线上若已有列则 IF NOT EXISTS 跳过）
ALTER TABLE mh_user
  ADD COLUMN IF NOT EXISTS email varchar(128) NOT NULL DEFAULT '';

ALTER TABLE mh_user
  ADD COLUMN IF NOT EXISTS update_time timestamptz;

COMMENT ON COLUMN mh_user.email IS '绑定邮箱';
COMMENT ON COLUMN mh_user.update_time IS '更新时间';

ALTER TABLE mh_user_recharge_order
  ADD COLUMN IF NOT EXISTS trade_no varchar(64) NOT NULL DEFAULT '';

COMMENT ON COLUMN mh_user_recharge_order.trade_no IS '第三方交易号';

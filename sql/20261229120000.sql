-- mh_vip_rule 补 day_limit_money / create_time / update_time（Drizzle 对齐；库已有则跳过）

ALTER TABLE mh_vip_rule
  ADD COLUMN IF NOT EXISTS day_limit_money integer NOT NULL DEFAULT 0;
COMMENT ON COLUMN mh_vip_rule.day_limit_money IS '每日赠送额度（分）';

ALTER TABLE mh_vip_rule
  ADD COLUMN IF NOT EXISTS create_time timestamptz NULL;
COMMENT ON COLUMN mh_vip_rule.create_time IS '创建时间';

ALTER TABLE mh_vip_rule
  ADD COLUMN IF NOT EXISTS update_time timestamptz NULL;
COMMENT ON COLUMN mh_vip_rule.update_time IS '更新时间';

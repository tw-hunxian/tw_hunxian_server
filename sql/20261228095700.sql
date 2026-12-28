-- mh_boundless 补齐后台盈亏与更新时间列（对齐旧 MySQL / BoundlessService）
-- 未在库上执行，请自行在 Neon/业务库跑

ALTER TABLE mh_boundless
  ADD COLUMN IF NOT EXISTS single_cost numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS profit numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS profit_rate numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS update_time timestamptz;

COMMENT ON COLUMN mh_boundless.single_cost IS '单抽期望成本（元）';
COMMENT ON COLUMN mh_boundless.profit IS '单抽利润（元）';
COMMENT ON COLUMN mh_boundless.profit_rate IS '利润率（百分数，保留2位小数）';
COMMENT ON COLUMN mh_boundless.update_time IS '更新时间';

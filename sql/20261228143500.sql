-- mh_casing 补利润/成本/更新时间（对齐旧 CasingService 写字段）
ALTER TABLE mh_casing
  ADD COLUMN IF NOT EXISTS single_cost numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS profit numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS profit_rate numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS update_time timestamptz NULL;

COMMENT ON COLUMN mh_casing.single_cost IS '期望成本（元）';
COMMENT ON COLUMN mh_casing.profit IS '利润（元）';
COMMENT ON COLUMN mh_casing.profit_rate IS '利润率（百分数，保留2位小数）';
COMMENT ON COLUMN mh_casing.update_time IS '更新时间';

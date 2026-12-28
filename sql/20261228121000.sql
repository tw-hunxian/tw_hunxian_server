-- mh_stages 补利润/成本/更新时间（对齐旧 StagesService 写字段；库无默认时插入需显式值）
ALTER TABLE mh_stages
  ADD COLUMN IF NOT EXISTS single_cost numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS profit numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS profit_rate numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS update_time timestamptz NULL;

COMMENT ON COLUMN mh_stages.single_cost IS '期望成本（元）';
COMMENT ON COLUMN mh_stages.profit IS '利润（元）';
COMMENT ON COLUMN mh_stages.profit_rate IS '利润率（百分数，保留2位小数）';
COMMENT ON COLUMN mh_stages.update_time IS '更新时间';

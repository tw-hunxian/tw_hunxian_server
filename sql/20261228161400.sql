-- mh_touch 补利润/成本/推荐/更新时间（对齐旧 TouchService 写字段）
ALTER TABLE mh_touch
  ADD COLUMN IF NOT EXISTS single_cost numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS profit numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS profit_rate numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS recommend smallint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS update_time timestamptz NULL;

COMMENT ON COLUMN mh_touch.single_cost IS '期望成本（元）';
COMMENT ON COLUMN mh_touch.profit IS '利润（元）';
COMMENT ON COLUMN mh_touch.profit_rate IS '利润率（百分数，保留2位小数）';
COMMENT ON COLUMN mh_touch.recommend IS '1推荐到首页热门';
COMMENT ON COLUMN mh_touch.update_time IS '更新时间';

-- mh_king 补利润/成本/推荐（对齐旧 KingService 写字段）
ALTER TABLE mh_king
  ADD COLUMN IF NOT EXISTS single_cost numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS profit numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS profit_rate numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS recommend smallint NOT NULL DEFAULT 0;

COMMENT ON COLUMN mh_king.single_cost IS '期望成本（元）';
COMMENT ON COLUMN mh_king.profit IS '利润（元，已扣佣金）';
COMMENT ON COLUMN mh_king.profit_rate IS '利润率（百分数，保留2位小数）';
COMMENT ON COLUMN mh_king.recommend IS '1推荐到首页热门';

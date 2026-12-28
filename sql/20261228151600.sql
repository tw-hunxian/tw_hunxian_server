-- mh_goldenkey 补利润/成本/更新时间/标签（对齐旧 GoldenkeyService；表本身由历史迁移已有）
ALTER TABLE mh_goldenkey
  ADD COLUMN IF NOT EXISTS single_cost numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS profit numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS profit_rate numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS update_time timestamptz NULL,
  ADD COLUMN IF NOT EXISTS tag_text varchar(32) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS tag_color varchar(16) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS tag_bg_color varchar(16) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS recommend smallint NOT NULL DEFAULT 0;

COMMENT ON COLUMN mh_goldenkey.single_cost IS '期望成本（元）';
COMMENT ON COLUMN mh_goldenkey.profit IS '利润（元）';
COMMENT ON COLUMN mh_goldenkey.profit_rate IS '利润率（百分数，保留2位小数）';
COMMENT ON COLUMN mh_goldenkey.update_time IS '更新时间';
COMMENT ON COLUMN mh_goldenkey.tag_text IS '标签文案';
COMMENT ON COLUMN mh_goldenkey.tag_color IS '标签文字颜色';
COMMENT ON COLUMN mh_goldenkey.tag_bg_color IS '标签背景色';
COMMENT ON COLUMN mh_goldenkey.recommend IS '1推荐到首页热门';

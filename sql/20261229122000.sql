-- mh_monopoly 补 admin_id；格子表补 create_time/update_time（对齐旧 PHP 写入）
ALTER TABLE mh_monopoly
  ADD COLUMN IF NOT EXISTS admin_id bigint;
COMMENT ON COLUMN mh_monopoly.admin_id IS '创建/编辑管理员 id';

ALTER TABLE mh_monopoly_grid
  ADD COLUMN IF NOT EXISTS create_time timestamptz,
  ADD COLUMN IF NOT EXISTS update_time timestamptz;
COMMENT ON COLUMN mh_monopoly_grid.create_time IS '添加时间';
COMMENT ON COLUMN mh_monopoly_grid.update_time IS '修改时间';

ALTER TABLE mh_monopoly_grid_config
  ADD COLUMN IF NOT EXISTS create_time timestamptz,
  ADD COLUMN IF NOT EXISTS update_time timestamptz;
COMMENT ON COLUMN mh_monopoly_grid_config.create_time IS '添加时间';
COMMENT ON COLUMN mh_monopoly_grid_config.update_time IS '修改时间';

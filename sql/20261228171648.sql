-- mh_roll / mh_roll_prize：补齐后台 Roll 房所需列（与旧 MySQL / PHP 对齐；IF NOT EXISTS 幂等）
ALTER TABLE mh_roll
  ADD COLUMN IF NOT EXISTS admin_id bigint NOT NULL DEFAULT 0;
COMMENT ON COLUMN mh_roll.admin_id IS '后台操作人';

ALTER TABLE mh_roll_prize
  ADD COLUMN IF NOT EXISTS prize_level integer NOT NULL DEFAULT 0;
COMMENT ON COLUMN mh_roll_prize.prize_level IS '奖品等级';

ALTER TABLE mh_roll_prize
  ADD COLUMN IF NOT EXISTS create_time timestamptz;
COMMENT ON COLUMN mh_roll_prize.create_time IS '创建时间';

ALTER TABLE mh_roll_prize
  ADD COLUMN IF NOT EXISTS update_time timestamptz;
COMMENT ON COLUMN mh_roll_prize.update_time IS '更新时间';

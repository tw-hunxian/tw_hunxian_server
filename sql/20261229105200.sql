-- mh_user 补 cumulative 充值字段，对齐旧库三方公证 total_recharge
ALTER TABLE mh_user
  ADD COLUMN IF NOT EXISTS total_recharge bigint NOT NULL DEFAULT 0;

COMMENT ON COLUMN mh_user.total_recharge IS '累计充值，单位分；三方公证用户画像';

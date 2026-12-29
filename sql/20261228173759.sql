-- mh_coupon 补 weigh（后台列表 orderByDesc weigh；与旧 CouponModel::getList 对齐）
ALTER TABLE mh_coupon
  ADD COLUMN IF NOT EXISTS weigh integer NOT NULL DEFAULT 0;

COMMENT ON COLUMN mh_coupon.weigh IS '权重';

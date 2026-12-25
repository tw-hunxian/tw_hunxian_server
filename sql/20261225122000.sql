-- mh_goods：cover_pic/big_pic 加长以存 Blob 完整 URL；补 play_type（逗号分隔玩法键）
-- 未在库上执行，请自行跑

ALTER TABLE mh_goods
  ALTER COLUMN cover_pic TYPE varchar(512),
  ALTER COLUMN big_pic TYPE varchar(512);

ALTER TABLE mh_goods ADD COLUMN IF NOT EXISTS play_type varchar(128) NOT NULL DEFAULT '';

COMMENT ON COLUMN mh_goods.cover_pic IS '封面图（相对路径或完整 URL）';
COMMENT ON COLUMN mh_goods.big_pic IS '详情大图（相对路径或完整 URL）';
COMMENT ON COLUMN mh_goods.play_type IS '逗号分隔玩法使用标记，对齐 GoodsModel::PALY_TYPE 值';

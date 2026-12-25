-- mh_goods 补列表所需列；mh_goods_category 建表（线上若已由 pgloader 迁入则 IF NOT EXISTS 跳过）
-- 未在库上执行，请自行跑

CREATE SEQUENCE IF NOT EXISTS mh_goods_category_id_seq;

CREATE TABLE IF NOT EXISTS mh_goods_category (
  goods_category_id bigint PRIMARY KEY DEFAULT nextval('mh_goods_category_id_seq'::regclass),
  name varchar(64) NOT NULL DEFAULT '',
  weigh integer NOT NULL DEFAULT 0,
  status smallint NOT NULL DEFAULT 0,
  create_time timestamptz,
  update_time timestamptz
);

COMMENT ON TABLE mh_goods_category IS '商品分类';
COMMENT ON COLUMN mh_goods_category.goods_category_id IS '主键';
COMMENT ON COLUMN mh_goods_category.name IS '分类名称';
COMMENT ON COLUMN mh_goods_category.weigh IS '权重';
COMMENT ON COLUMN mh_goods_category.status IS '0正常 1删除';
COMMENT ON COLUMN mh_goods_category.create_time IS '创建时间';
COMMENT ON COLUMN mh_goods_category.update_time IS '更新时间';

ALTER TABLE mh_goods ADD COLUMN IF NOT EXISTS goods_category_id bigint NOT NULL DEFAULT 0;
ALTER TABLE mh_goods ADD COLUMN IF NOT EXISTS big_pic varchar(255) NOT NULL DEFAULT '';
ALTER TABLE mh_goods ADD COLUMN IF NOT EXISTS detail text NOT NULL DEFAULT '';
ALTER TABLE mh_goods ADD COLUMN IF NOT EXISTS brand varchar(64) NOT NULL DEFAULT '';
ALTER TABLE mh_goods ADD COLUMN IF NOT EXISTS size varchar(64) NOT NULL DEFAULT '';
ALTER TABLE mh_goods ADD COLUMN IF NOT EXISTS material varchar(64) NOT NULL DEFAULT '';
ALTER TABLE mh_goods ADD COLUMN IF NOT EXISTS is_used smallint NOT NULL DEFAULT 0;
ALTER TABLE mh_goods ADD COLUMN IF NOT EXISTS create_time timestamptz;
ALTER TABLE mh_goods ADD COLUMN IF NOT EXISTS update_time timestamptz;

COMMENT ON COLUMN mh_goods.goods_category_id IS '商品分类';
COMMENT ON COLUMN mh_goods.big_pic IS '详情大图';
COMMENT ON COLUMN mh_goods.detail IS '商品详情';
COMMENT ON COLUMN mh_goods.brand IS '品牌';
COMMENT ON COLUMN mh_goods.size IS '尺寸';
COMMENT ON COLUMN mh_goods.material IS '材质';
COMMENT ON COLUMN mh_goods.is_used IS '0未使用 1已使用';
COMMENT ON COLUMN mh_goods.create_time IS '创建时间';
COMMENT ON COLUMN mh_goods.update_time IS '更新时间';

-- mh_goods_conversion / mh_goods_expose：商品转化率与曝光点击（对齐旧 MySQL 建表；库已有则跳过）
-- 未在库上执行，请自行在 Neon/业务库跑

CREATE SEQUENCE IF NOT EXISTS mh_goods_expose_goods_expose_id_seq;

CREATE TABLE IF NOT EXISTS mh_goods_conversion (
  goods_id bigint NOT NULL,
  recovery_rate numeric(10, 2) DEFAULT 0.00,
  pending_rate numeric(10, 2) DEFAULT 0.00,
  shipping_rate numeric(10, 2) DEFAULT 0.00,
  create_time timestamptz,
  update_time timestamptz,
  PRIMARY KEY (goods_id)
);

COMMENT ON TABLE mh_goods_conversion IS '商品转化表';
COMMENT ON COLUMN mh_goods_conversion.goods_id IS '商品ID';
COMMENT ON COLUMN mh_goods_conversion.recovery_rate IS '回收率';
COMMENT ON COLUMN mh_goods_conversion.pending_rate IS '代售率';
COMMENT ON COLUMN mh_goods_conversion.shipping_rate IS '发货率';
COMMENT ON COLUMN mh_goods_conversion.create_time IS '创建时间';
COMMENT ON COLUMN mh_goods_conversion.update_time IS '更新时间';

CREATE TABLE IF NOT EXISTS mh_goods_expose (
  goods_expose_id bigint NOT NULL DEFAULT nextval('mh_goods_expose_goods_expose_id_seq'::regclass),
  goods_id bigint NOT NULL,
  click_num integer NOT NULL DEFAULT 0,
  uid_list text,
  create_time timestamptz,
  update_time timestamptz,
  PRIMARY KEY (goods_expose_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_mh_goods_expose_goods_id ON mh_goods_expose (goods_id);

COMMENT ON TABLE mh_goods_expose IS '商品曝光信息表';
COMMENT ON COLUMN mh_goods_expose.goods_expose_id IS '主键';
COMMENT ON COLUMN mh_goods_expose.goods_id IS '商品ID';
COMMENT ON COLUMN mh_goods_expose.click_num IS '点击次数';
COMMENT ON COLUMN mh_goods_expose.uid_list IS '点击用户uid列表（JSON数组）';
COMMENT ON COLUMN mh_goods_expose.create_time IS '创建时间';
COMMENT ON COLUMN mh_goods_expose.update_time IS '更新时间';

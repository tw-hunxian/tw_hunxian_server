-- 积分商城：mh_points_mall / mh_points_mall_order；vip_rule 补每日兑换上限（pgloader 已有则跳过）

ALTER TABLE mh_vip_rule
  ADD COLUMN IF NOT EXISTS day_points_exchange_num integer NOT NULL DEFAULT 0;
COMMENT ON COLUMN mh_vip_rule.day_points_exchange_num IS '每日积分商城可兑换次数，0不限';

CREATE SEQUENCE IF NOT EXISTS mh_points_mall_points_mall_id_seq;
CREATE TABLE IF NOT EXISTS mh_points_mall (
  points_mall_id bigint NOT NULL DEFAULT nextval('mh_points_mall_points_mall_id_seq'::regclass),
  goods_id bigint NOT NULL DEFAULT 0,
  stock integer NOT NULL DEFAULT 0,
  vip_level integer NOT NULL DEFAULT 0,
  shelf_status smallint NOT NULL DEFAULT 0,
  status smallint NOT NULL DEFAULT 0,
  weigh integer NOT NULL DEFAULT 0,
  price integer NOT NULL DEFAULT 0,
  cover_pic varchar(255) NOT NULL DEFAULT '',
  big_pic varchar(255) NOT NULL DEFAULT '',
  type smallint NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  update_time timestamptz NULL,
  PRIMARY KEY (points_mall_id)
);
COMMENT ON TABLE mh_points_mall IS 'VIP积分商城';
COMMENT ON COLUMN mh_points_mall.shelf_status IS '0下架 1上架';
COMMENT ON COLUMN mh_points_mall.type IS '0商品 1优惠券';
COMMENT ON COLUMN mh_points_mall.price IS '售价分（优惠券用；商品取 mh_goods.price）';

CREATE SEQUENCE IF NOT EXISTS mh_points_mall_order_points_mall_order_id_seq;
CREATE TABLE IF NOT EXISTS mh_points_mall_order (
  points_mall_order_id bigint NOT NULL DEFAULT nextval('mh_points_mall_order_points_mall_order_id_seq'::regclass),
  uid bigint NOT NULL DEFAULT 0,
  order_no varchar(60) NOT NULL DEFAULT '',
  mall_points_id bigint NOT NULL DEFAULT 0,
  goods_id bigint NOT NULL DEFAULT 0,
  type smallint NOT NULL DEFAULT 0,
  is_pay smallint NOT NULL DEFAULT 0,
  points integer NOT NULL DEFAULT 0,
  num integer NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  PRIMARY KEY (points_mall_order_id)
);
COMMENT ON TABLE mh_points_mall_order IS '积分商城订单';
COMMENT ON COLUMN mh_points_mall_order.type IS '0商品 1优惠券';
COMMENT ON COLUMN mh_points_mall_order.points IS '支付积分，分';

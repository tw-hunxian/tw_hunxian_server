-- DIY 玩法：补 mh_order.custom_data / mh_vip_rule.diy_max_consume；建 mh_diy / mh_diy_order（pgloader 已迁则 IF NOT EXISTS 跳过）

ALTER TABLE mh_order
  ADD COLUMN IF NOT EXISTS custom_data text NULL;

COMMENT ON COLUMN mh_order.custom_data IS '玩法自定义 JSON（DIY 存 wish/floors）';

ALTER TABLE mh_vip_rule
  ADD COLUMN IF NOT EXISTS diy_max_consume bigint NOT NULL DEFAULT 0;

COMMENT ON COLUMN mh_vip_rule.diy_max_consume IS 'DIY 可选心仪成本上限（分）；0=不限';

CREATE SEQUENCE IF NOT EXISTS mh_diy_diy_id_seq;
CREATE TABLE IF NOT EXISTS mh_diy (
  diy_id bigint NOT NULL DEFAULT nextval('mh_diy_diy_id_seq'::regclass),
  goods_id bigint NOT NULL DEFAULT 0,
  is_release smallint NOT NULL DEFAULT 0,
  status smallint NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  update_time timestamptz NULL,
  PRIMARY KEY (diy_id)
);
COMMENT ON TABLE mh_diy IS 'DIY 奖池条目';
COMMENT ON COLUMN mh_diy.is_release IS '0下架 1上架';
COMMENT ON COLUMN mh_diy.status IS '0正常 1删除';

CREATE SEQUENCE IF NOT EXISTS mh_diy_order_diy_order_id_seq;
CREATE TABLE IF NOT EXISTS mh_diy_order (
  diy_order_id bigint NOT NULL DEFAULT nextval('mh_diy_order_diy_order_id_seq'::regclass),
  order_id bigint NOT NULL DEFAULT 0,
  uid bigint NOT NULL DEFAULT 0,
  nickname varchar(64) NULL,
  avatar varchar(255) NULL,
  diy_id bigint NOT NULL DEFAULT 0,
  goods_id bigint NOT NULL DEFAULT 0,
  is_wish_goods smallint NOT NULL DEFAULT 0,
  probability numeric(10, 2) NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  PRIMARY KEY (diy_order_id)
);
CREATE INDEX IF NOT EXISTS mh_diy_order_order_uid_idx ON mh_diy_order (order_id, uid);
CREATE INDEX IF NOT EXISTS mh_diy_order_wish_idx ON mh_diy_order (is_wish_goods, diy_order_id);
COMMENT ON TABLE mh_diy_order IS 'DIY 抽奖子单';
COMMENT ON COLUMN mh_diy_order.is_wish_goods IS '0保底 1心仪';
COMMENT ON COLUMN mh_diy_order.probability IS '展示概率%';

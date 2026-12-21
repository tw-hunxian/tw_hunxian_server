-- mh_king 补佣金字段；魔王赏详情/排行相关表（若 pgloader 已迁则 IF NOT EXISTS 跳过）
ALTER TABLE mh_king
  ADD COLUMN IF NOT EXISTS commission_rate numeric(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS commission_expire integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS update_time timestamptz NULL;

COMMENT ON COLUMN mh_king.commission_rate IS '魔王佣金比例%';
COMMENT ON COLUMN mh_king.commission_expire IS '佣金有效抽数';

CREATE SEQUENCE IF NOT EXISTS mh_king_prize_id_seq;
CREATE TABLE IF NOT EXISTS mh_king_prize (
  king_prize_id bigint NOT NULL DEFAULT nextval('mh_king_prize_id_seq'::regclass),
  king_id bigint NOT NULL DEFAULT 0,
  goods_id bigint NOT NULL DEFAULT 0,
  level integer NOT NULL DEFAULT 0,
  probability integer NOT NULL DEFAULT 0,
  is_king smallint NOT NULL DEFAULT 0,
  status smallint NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  update_time timestamptz NULL,
  PRIMARY KEY (king_prize_id)
);
CREATE INDEX IF NOT EXISTS mh_king_prize_kid_idx ON mh_king_prize (king_id);
COMMENT ON TABLE mh_king_prize IS '魔王赏奖池';
COMMENT ON COLUMN mh_king_prize.is_king IS '1=魔王赏';

CREATE SEQUENCE IF NOT EXISTS mh_king_order_id_seq;
CREATE TABLE IF NOT EXISTS mh_king_order (
  king_order_id bigint NOT NULL DEFAULT nextval('mh_king_order_id_seq'::regclass),
  order_id bigint NOT NULL DEFAULT 0,
  uid bigint NOT NULL DEFAULT 0,
  nickname varchar(64) NOT NULL DEFAULT '',
  avatar varchar(255) NOT NULL DEFAULT '',
  king_id bigint NOT NULL DEFAULT 0,
  king_prize_id bigint NOT NULL DEFAULT 0,
  goods_id bigint NOT NULL DEFAULT 0,
  sort_num bigint NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  update_time timestamptz NULL,
  PRIMARY KEY (king_order_id)
);
CREATE INDEX IF NOT EXISTS mh_king_order_kid_idx ON mh_king_order (king_id, king_order_id);
COMMENT ON TABLE mh_king_order IS '魔王赏抽奖子单';

CREATE SEQUENCE IF NOT EXISTS mh_king_record_id_seq;
CREATE TABLE IF NOT EXISTS mh_king_record (
  king_record_id bigint NOT NULL DEFAULT nextval('mh_king_record_id_seq'::regclass),
  uid bigint NOT NULL DEFAULT 0,
  order_id bigint NOT NULL DEFAULT 0,
  king_id bigint NOT NULL DEFAULT 0,
  king_prize_id bigint NOT NULL DEFAULT 0,
  level integer NOT NULL DEFAULT 0,
  sort_num bigint NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  PRIMARY KEY (king_record_id)
);
CREATE INDEX IF NOT EXISTS mh_king_record_kid_idx ON mh_king_record (king_id, king_record_id);
COMMENT ON TABLE mh_king_record IS '登基魔王记录';

CREATE SEQUENCE IF NOT EXISTS mh_king_commission_id_seq;
CREATE TABLE IF NOT EXISTS mh_king_commission (
  king_commission_id bigint NOT NULL DEFAULT nextval('mh_king_commission_id_seq'::regclass),
  receive_uid bigint NOT NULL DEFAULT 0,
  source_uid bigint NOT NULL DEFAULT 0,
  source_order_id bigint NOT NULL DEFAULT 0,
  king_record_id bigint NOT NULL DEFAULT 0,
  king_id bigint NOT NULL DEFAULT 0,
  integral bigint NOT NULL DEFAULT 0,
  num integer NOT NULL DEFAULT 0,
  is_receive smallint NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  PRIMARY KEY (king_commission_id)
);
CREATE INDEX IF NOT EXISTS mh_king_commission_kid_idx ON mh_king_commission (king_id, receive_uid);
COMMENT ON TABLE mh_king_commission IS '魔王分佣流水';

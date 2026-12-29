-- 心愿展馆 / 展馆时间列 / 排行榜奖励领取记录（对齐旧 MySQL；用户自行执行，未在库上跑）

-- mh_exhibition 补 create_time / update_time；name 长度对齐旧表 60
ALTER TABLE mh_exhibition
  ADD COLUMN IF NOT EXISTS create_time timestamptz,
  ADD COLUMN IF NOT EXISTS update_time timestamptz;
COMMENT ON COLUMN mh_exhibition.create_time IS '创建时间';
COMMENT ON COLUMN mh_exhibition.update_time IS '更新时间';

ALTER TABLE mh_exhibition_goods
  ADD COLUMN IF NOT EXISTS create_time timestamptz,
  ADD COLUMN IF NOT EXISTS update_time timestamptz;
COMMENT ON COLUMN mh_exhibition_goods.create_time IS '创建时间';
COMMENT ON COLUMN mh_exhibition_goods.update_time IS '更新时间';

-- mh_wish_exhibition 主表（pgloader 已迁则 IF NOT EXISTS 跳过；缺列用 ALTER 补）
CREATE SEQUENCE IF NOT EXISTS mh_wish_exhibition_wish_exhibition_id_seq;
CREATE TABLE IF NOT EXISTS mh_wish_exhibition (
  wish_exhibition_id bigint NOT NULL DEFAULT nextval('mh_wish_exhibition_wish_exhibition_id_seq'::regclass),
  name varchar(60) NOT NULL DEFAULT '',
  weigh integer NOT NULL DEFAULT 0,
  start_date timestamptz NULL,
  end_date timestamptz NULL,
  every_day_create_num integer NOT NULL DEFAULT 0,
  goods_num integer NOT NULL DEFAULT 0,
  status smallint NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  update_time timestamptz NULL,
  PRIMARY KEY (wish_exhibition_id)
);
COMMENT ON TABLE mh_wish_exhibition IS '心愿展馆表';
COMMENT ON COLUMN mh_wish_exhibition.every_day_create_num IS '每日创建次数';
COMMENT ON COLUMN mh_wish_exhibition.goods_num IS '选择商品个数';
COMMENT ON COLUMN mh_wish_exhibition.status IS '状态 0正常 1删除';

ALTER TABLE mh_wish_exhibition
  ADD COLUMN IF NOT EXISTS name varchar(60) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS weigh integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS start_date timestamptz,
  ADD COLUMN IF NOT EXISTS end_date timestamptz,
  ADD COLUMN IF NOT EXISTS every_day_create_num integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS goods_num integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS create_time timestamptz,
  ADD COLUMN IF NOT EXISTS update_time timestamptz;

CREATE SEQUENCE IF NOT EXISTS mh_wish_exhibition_bind_wish_exhibition_bind_id_seq;
CREATE TABLE IF NOT EXISTS mh_wish_exhibition_bind (
  wish_exhibition_bind_id bigint NOT NULL DEFAULT nextval('mh_wish_exhibition_bind_wish_exhibition_bind_id_seq'::regclass),
  wish_exhibition_id bigint NOT NULL DEFAULT 0,
  master_id bigint NOT NULL DEFAULT 0,
  play_type smallint NOT NULL DEFAULT 1,
  status smallint NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  update_time timestamptz NULL,
  PRIMARY KEY (wish_exhibition_bind_id)
);
COMMENT ON TABLE mh_wish_exhibition_bind IS '心愿展馆绑定关系表';
COMMENT ON COLUMN mh_wish_exhibition_bind.master_id IS '盒子主键ID';
COMMENT ON COLUMN mh_wish_exhibition_bind.play_type IS '玩法类型 1无限 2一番 5闯关';
COMMENT ON COLUMN mh_wish_exhibition_bind.status IS '状态 0正常 1删除';

CREATE SEQUENCE IF NOT EXISTS mh_wish_exhibition_select_box_level_wish_exhibition_select_box_level_id_seq;
CREATE TABLE IF NOT EXISTS mh_wish_exhibition_select_box_level (
  wish_exhibition_select_box_level_id bigint NOT NULL DEFAULT nextval('mh_wish_exhibition_select_box_level_wish_exhibition_select_box_level_id_seq'::regclass),
  wish_exhibition_id bigint NOT NULL DEFAULT 0,
  wish_exhibition_bind_id bigint NOT NULL DEFAULT 0,
  level smallint NOT NULL DEFAULT 0,
  status smallint NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  update_time timestamptz NULL,
  PRIMARY KEY (wish_exhibition_select_box_level_id)
);
COMMENT ON TABLE mh_wish_exhibition_select_box_level IS '心愿展馆选择盒子等级表';
COMMENT ON COLUMN mh_wish_exhibition_select_box_level.level IS '等级';
COMMENT ON COLUMN mh_wish_exhibition_select_box_level.status IS '状态 0正常 1删除';

CREATE SEQUENCE IF NOT EXISTS mh_wish_exhibition_reward_wish_exhibition_reward_id_seq;
CREATE TABLE IF NOT EXISTS mh_wish_exhibition_reward (
  wish_exhibition_reward_id bigint NOT NULL DEFAULT nextval('mh_wish_exhibition_reward_wish_exhibition_reward_id_seq'::regclass),
  wish_exhibition_id bigint NOT NULL DEFAULT 0,
  reward_type smallint NOT NULL DEFAULT 0,
  reward_coin_type smallint NOT NULL DEFAULT 0,
  reward_value varchar(60) NOT NULL DEFAULT '',
  num integer NOT NULL DEFAULT 0,
  status smallint NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  update_time timestamptz NULL,
  PRIMARY KEY (wish_exhibition_reward_id)
);
COMMENT ON TABLE mh_wish_exhibition_reward IS '心愿展馆奖励表';
COMMENT ON COLUMN mh_wish_exhibition_reward.reward_type IS '奖励类型 1商品 2优惠券 3平台币 4积分 5盲盒币 6百分比';
COMMENT ON COLUMN mh_wish_exhibition_reward.reward_coin_type IS '1平台币 2积分 3盲盒币';
COMMENT ON COLUMN mh_wish_exhibition_reward.reward_value IS '奖励值 根据reward_type决定';
COMMENT ON COLUMN mh_wish_exhibition_reward.status IS '状态 0正常 1删除';

ALTER TABLE mh_wish_exhibition_reward
  ADD COLUMN IF NOT EXISTS reward_coin_type smallint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS create_time timestamptz,
  ADD COLUMN IF NOT EXISTS update_time timestamptz;

CREATE SEQUENCE IF NOT EXISTS mh_user_wish_exhibition_records_user_wish_exhibition_records_id_seq;
CREATE TABLE IF NOT EXISTS mh_user_wish_exhibition_records (
  user_wish_exhibition_records_id bigint NOT NULL DEFAULT nextval('mh_user_wish_exhibition_records_user_wish_exhibition_records_id_seq'::regclass),
  wish_exhibition_id bigint NOT NULL DEFAULT 0,
  wish_exhibition_bind_id bigint NOT NULL DEFAULT 0,
  master_id bigint NOT NULL DEFAULT 0,
  play_type smallint NOT NULL DEFAULT 1,
  uid bigint NOT NULL DEFAULT 0,
  status smallint NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  update_time timestamptz NULL,
  PRIMARY KEY (user_wish_exhibition_records_id)
);
COMMENT ON TABLE mh_user_wish_exhibition_records IS '用户心愿展馆记录表';
COMMENT ON COLUMN mh_user_wish_exhibition_records.play_type IS '玩法类型 1无限 2一番 5闯关';
COMMENT ON COLUMN mh_user_wish_exhibition_records.status IS '状态 0进行中 1已完成';

CREATE SEQUENCE IF NOT EXISTS mh_user_wish_exhibition_select_goods_records_user_select_goods_records_id_seq;
CREATE TABLE IF NOT EXISTS mh_user_wish_exhibition_select_goods_records (
  user_select_goods_records_id bigint NOT NULL DEFAULT nextval('mh_user_wish_exhibition_select_goods_records_user_select_goods_records_id_seq'::regclass),
  user_wish_exhibition_records_id bigint NOT NULL DEFAULT 0,
  goods_id bigint NOT NULL DEFAULT 0,
  level smallint NOT NULL DEFAULT 0,
  status smallint NOT NULL DEFAULT 2,
  create_time timestamptz NULL,
  update_time timestamptz NULL,
  PRIMARY KEY (user_select_goods_records_id)
);
COMMENT ON TABLE mh_user_wish_exhibition_select_goods_records IS '用户心愿展馆选品记录表';
COMMENT ON COLUMN mh_user_wish_exhibition_select_goods_records.status IS '状态 0已点亮 1预点亮 2待点亮';

CREATE SEQUENCE IF NOT EXISTS mh_user_wish_exhibition_reward_receive_records_user_wish_exhibition_reward_id_seq;
CREATE TABLE IF NOT EXISTS mh_user_wish_exhibition_reward_receive_records (
  user_wish_exhibition_reward_id bigint NOT NULL DEFAULT nextval('mh_user_wish_exhibition_reward_receive_records_user_wish_exhibition_reward_id_seq'::regclass),
  wish_exhibition_id bigint NOT NULL DEFAULT 0,
  wish_exhibition_bind_id bigint NOT NULL DEFAULT 0,
  master_id bigint NOT NULL DEFAULT 0,
  uid bigint NOT NULL DEFAULT 0,
  reward_type smallint NOT NULL DEFAULT 0,
  reward_coin_type smallint NOT NULL DEFAULT 0,
  reward_value varchar(60) NOT NULL DEFAULT '',
  num integer NOT NULL DEFAULT 0,
  custom_data text NULL,
  create_time timestamptz NULL,
  PRIMARY KEY (user_wish_exhibition_reward_id)
);
COMMENT ON TABLE mh_user_wish_exhibition_reward_receive_records IS '用户心愿展馆奖励领取记录表';
COMMENT ON COLUMN mh_user_wish_exhibition_reward_receive_records.reward_type IS '奖励类型 1商品 2优惠券 3平台币 4积分 5盲盒币 6百分比';
COMMENT ON COLUMN mh_user_wish_exhibition_reward_receive_records.custom_data IS '自定义数据';

-- 排行榜奖励领取记录
CREATE SEQUENCE IF NOT EXISTS mh_ranking_reward_record_ranking_reward_record_id_seq;
CREATE TABLE IF NOT EXISTS mh_ranking_reward_record (
  ranking_reward_record_id bigint NOT NULL DEFAULT nextval('mh_ranking_reward_record_ranking_reward_record_id_seq'::regclass),
  uid bigint NOT NULL DEFAULT 0,
  ranking_id bigint NOT NULL DEFAULT 0,
  custom_data text NULL,
  create_time timestamptz NULL,
  PRIMARY KEY (ranking_reward_record_id)
);
COMMENT ON TABLE mh_ranking_reward_record IS '排行榜奖励领取记录';
COMMENT ON COLUMN mh_ranking_reward_record.custom_data IS '自定义数据';

-- 流水排行奖励领取记录
CREATE SEQUENCE IF NOT EXISTS mh_flow_ranking_reward_record_flow_ranking_reward_record_id_seq;
CREATE TABLE IF NOT EXISTS mh_flow_ranking_reward_record (
  flow_ranking_reward_record_id bigint NOT NULL DEFAULT nextval('mh_flow_ranking_reward_record_flow_ranking_reward_record_id_seq'::regclass),
  uid bigint NOT NULL DEFAULT 0,
  flow_ranking_id bigint NOT NULL DEFAULT 0,
  flow_ranking_reward_id bigint NOT NULL DEFAULT 0,
  ranking_num smallint NOT NULL DEFAULT 0,
  custom_data text NOT NULL DEFAULT '',
  create_time timestamptz NULL,
  PRIMARY KEY (flow_ranking_reward_record_id)
);
COMMENT ON TABLE mh_flow_ranking_reward_record IS '流水排行奖励领取记录';
COMMENT ON COLUMN mh_flow_ranking_reward_record.ranking_num IS '排名编号';
COMMENT ON COLUMN mh_flow_ranking_reward_record.custom_data IS '自定义数据';

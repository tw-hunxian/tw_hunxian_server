-- 大富翁玩法：user_game / log / lottery；step_log 补 boundless_id、monopoly_id（pgloader 已有则 IF NOT EXISTS / ADD IF NOT EXISTS 跳过）

ALTER TABLE mh_monopoly_step_log
  ADD COLUMN IF NOT EXISTS boundless_id bigint NOT NULL DEFAULT 0;
ALTER TABLE mh_monopoly_step_log
  ADD COLUMN IF NOT EXISTS monopoly_id bigint NOT NULL DEFAULT 0;
COMMENT ON COLUMN mh_monopoly_step_log.boundless_id IS '关联无限赏 id，无则 0';
COMMENT ON COLUMN mh_monopoly_step_log.monopoly_id IS '关联大富翁活动 id';

CREATE SEQUENCE IF NOT EXISTS mh_monopoly_user_game_game_id_seq;
CREATE TABLE IF NOT EXISTS mh_monopoly_user_game (
  game_id bigint NOT NULL DEFAULT nextval('mh_monopoly_user_game_game_id_seq'::regclass),
  uid bigint NOT NULL DEFAULT 0,
  monopoly_id bigint NOT NULL DEFAULT 0,
  dice_num integer NULL,
  total_grid integer NULL,
  this_grid integer NULL,
  points integer NULL,
  game_over smallint NOT NULL DEFAULT 0,
  status smallint NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  update_time timestamptz NULL,
  PRIMARY KEY (game_id)
);
COMMENT ON TABLE mh_monopoly_user_game IS '玩家大富翁单局记录';
CREATE INDEX IF NOT EXISTS mh_monopoly_user_game_uid_monopoly_id_idx ON mh_monopoly_user_game (uid, monopoly_id);

CREATE SEQUENCE IF NOT EXISTS mh_monopoly_log_monopoly_log_id_seq;
CREATE TABLE IF NOT EXISTS mh_monopoly_log (
  monopoly_log_id bigint NOT NULL DEFAULT nextval('mh_monopoly_log_monopoly_log_id_seq'::regclass),
  uid bigint NOT NULL DEFAULT 0,
  monopoly_id bigint NOT NULL DEFAULT 0,
  game_id bigint NULL,
  grid_num integer NULL,
  dice_num integer NULL,
  type smallint NOT NULL DEFAULT 0,
  value integer NOT NULL DEFAULT 0,
  num integer NOT NULL DEFAULT 0,
  points integer NOT NULL DEFAULT 0,
  points_num integer NULL,
  integral_num integer NULL,
  price integer NULL,
  cost_price integer NULL,
  recovery_price integer NULL,
  coupon_id bigint NULL,
  box_coin_num integer NOT NULL DEFAULT 0,
  lottery_num integer NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  update_time timestamptz NULL,
  date date NULL,
  PRIMARY KEY (monopoly_log_id)
);
COMMENT ON TABLE mh_monopoly_log IS '用户大富翁玩法统计表';
CREATE INDEX IF NOT EXISTS mh_monopoly_log_uid_monopoly_id_type_date_idx ON mh_monopoly_log (uid, monopoly_id, game_id, type, date);

CREATE SEQUENCE IF NOT EXISTS mh_monopoly_lottery_lottery_id_seq;
CREATE TABLE IF NOT EXISTS mh_monopoly_lottery (
  lottery_id bigint NOT NULL DEFAULT nextval('mh_monopoly_lottery_lottery_id_seq'::regclass),
  uid bigint NOT NULL DEFAULT 0,
  monopoly_id bigint NULL,
  activity_id bigint NULL,
  lottery_num integer NULL,
  type smallint NULL,
  create_time timestamptz NULL,
  update_time timestamptz NULL,
  PRIMARY KEY (lottery_id)
);
COMMENT ON TABLE mh_monopoly_lottery IS '大富翁游戏-免费抽奖次数';
CREATE INDEX IF NOT EXISTS mh_monopoly_lottery_uid_idx ON mh_monopoly_lottery (uid, monopoly_id, type);

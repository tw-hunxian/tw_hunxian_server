-- 积分小屋：VIP 每日奖励 / 任务 / 领取日志 / 大富翁步数（pgloader 已迁则 IF NOT EXISTS 跳过）

CREATE SEQUENCE IF NOT EXISTS mh_vip_daily_reward_vip_daily_reward_id_seq;
CREATE TABLE IF NOT EXISTS mh_vip_daily_reward (
  vip_daily_reward_id bigint NOT NULL DEFAULT nextval('mh_vip_daily_reward_vip_daily_reward_id_seq'::regclass),
  vip_level integer NOT NULL DEFAULT 0,
  reward_type smallint NOT NULL DEFAULT 0,
  reward_value integer NOT NULL DEFAULT 0,
  num integer NOT NULL DEFAULT 1,
  status smallint NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  update_time timestamptz NULL,
  PRIMARY KEY (vip_daily_reward_id)
);
COMMENT ON TABLE mh_vip_daily_reward IS 'VIP每日奖励';
COMMENT ON COLUMN mh_vip_daily_reward.reward_type IS '0积分 2优惠券';

CREATE SEQUENCE IF NOT EXISTS mh_task_task_id_seq;
CREATE TABLE IF NOT EXISTS mh_task (
  task_id bigint NOT NULL DEFAULT nextval('mh_task_task_id_seq'::regclass),
  name varchar(255) NOT NULL DEFAULT '',
  icon varchar(255) NOT NULL DEFAULT '',
  task_category smallint NOT NULL DEFAULT 1,
  task_type smallint NOT NULL DEFAULT 1,
  condition_type smallint NOT NULL DEFAULT 0,
  condition_value integer NOT NULL DEFAULT 0,
  box_type smallint NOT NULL DEFAULT 0,
  box_level integer NOT NULL DEFAULT 0,
  introduce varchar(255) NULL,
  expand_id bigint NOT NULL DEFAULT 0,
  start_date date NULL,
  end_date date NULL,
  is_release smallint NOT NULL DEFAULT 0,
  status smallint NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  update_time timestamptz NULL,
  PRIMARY KEY (task_id)
);
COMMENT ON TABLE mh_task IS '任务表';
COMMENT ON COLUMN mh_task.task_category IS '1基础 2富游';
COMMENT ON COLUMN mh_task.task_type IS '1每日 2每周';

CREATE SEQUENCE IF NOT EXISTS mh_task_reward_task_reward_id_seq;
CREATE TABLE IF NOT EXISTS mh_task_reward (
  task_reward_id bigint NOT NULL DEFAULT nextval('mh_task_reward_task_reward_id_seq'::regclass),
  task_id bigint NOT NULL DEFAULT 0,
  reward_type smallint NOT NULL DEFAULT 0,
  reward_value integer NOT NULL DEFAULT 0,
  num integer NOT NULL DEFAULT 1,
  status smallint NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  update_time timestamptz NULL,
  PRIMARY KEY (task_reward_id)
);
COMMENT ON TABLE mh_task_reward IS '任务奖励';

CREATE SEQUENCE IF NOT EXISTS mh_task_reward_receive_log_task_receive_log_id_seq;
CREATE TABLE IF NOT EXISTS mh_task_reward_receive_log (
  task_receive_log_id bigint NOT NULL DEFAULT nextval('mh_task_reward_receive_log_task_receive_log_id_seq'::regclass),
  uid bigint NOT NULL DEFAULT 0,
  task_id bigint NOT NULL DEFAULT 0,
  source_id smallint NOT NULL DEFAULT 0,
  value integer NOT NULL DEFAULT 0,
  reward_type smallint NOT NULL DEFAULT 0,
  reward_value integer NOT NULL DEFAULT 0,
  num integer NOT NULL DEFAULT 1,
  create_time timestamptz NULL,
  PRIMARY KEY (task_receive_log_id)
);
COMMENT ON TABLE mh_task_reward_receive_log IS '任务奖励领取日志';

CREATE SEQUENCE IF NOT EXISTS mh_monopoly_user_monopoly_user_id_seq;
CREATE TABLE IF NOT EXISTS mh_monopoly_user (
  monopoly_user_id bigint NOT NULL DEFAULT nextval('mh_monopoly_user_monopoly_user_id_seq'::regclass),
  uid bigint NOT NULL DEFAULT 0,
  monopoly_id bigint NOT NULL DEFAULT 0,
  monopoly_num integer NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  update_time timestamptz NULL,
  PRIMARY KEY (monopoly_user_id)
);
COMMENT ON TABLE mh_monopoly_user IS '用户大富翁行动次数';

CREATE SEQUENCE IF NOT EXISTS mh_monopoly_step_log_monopoly_step_log_id_seq;
CREATE TABLE IF NOT EXISTS mh_monopoly_step_log (
  monopoly_step_log_id bigint NOT NULL DEFAULT nextval('mh_monopoly_step_log_monopoly_step_log_id_seq'::regclass),
  uid bigint NOT NULL DEFAULT 0,
  task_id bigint NOT NULL DEFAULT 0,
  type smallint NOT NULL DEFAULT 1,
  before integer NOT NULL DEFAULT 0,
  after integer NOT NULL DEFAULT 0,
  num integer NOT NULL DEFAULT 0,
  source_id integer NOT NULL DEFAULT 0,
  introduce text NULL,
  create_time timestamptz NULL,
  PRIMARY KEY (monopoly_step_log_id)
);
COMMENT ON TABLE mh_monopoly_step_log IS '大富翁步数流水';

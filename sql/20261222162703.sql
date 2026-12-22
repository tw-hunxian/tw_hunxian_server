-- mh_milk_subsidy_record：奶补发放记录（流水补历史）；pgloader 已迁则 IF NOT EXISTS 跳过

CREATE SEQUENCE IF NOT EXISTS mh_milk_subsidy_record_milk_subsidy_record_id_seq;

CREATE TABLE IF NOT EXISTS mh_milk_subsidy_record (
  milk_subsidy_record_id bigint NOT NULL DEFAULT nextval('mh_milk_subsidy_record_milk_subsidy_record_id_seq'::regclass),
  uid bigint NOT NULL DEFAULT 0,
  admin_id bigint NOT NULL DEFAULT 0,
  type smallint NOT NULL DEFAULT 0,
  coin_type smallint NOT NULL DEFAULT 1,
  reward_type smallint NOT NULL DEFAULT 1,
  rate numeric(10, 2) NOT NULL DEFAULT 0,
  total_profit bigint NOT NULL DEFAULT 0,
  total_price bigint NOT NULL DEFAULT 0,
  milk_subsidy_integral bigint NOT NULL DEFAULT 0,
  start_time date NULL,
  end_time date NULL,
  action_time date NULL,
  custom_data text NULL,
  status smallint NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  PRIMARY KEY (milk_subsidy_record_id)
);

COMMENT ON TABLE mh_milk_subsidy_record IS '奶补发放记录';
COMMENT ON COLUMN mh_milk_subsidy_record.type IS '1日补 2周补 3商城补 4流水补';
COMMENT ON COLUMN mh_milk_subsidy_record.coin_type IS '1平台币 2积分 3盲盒币';
COMMENT ON COLUMN mh_milk_subsidy_record.reward_type IS '1百分比 2商品 3次数';
COMMENT ON COLUMN mh_milk_subsidy_record.milk_subsidy_integral IS '发放金额，分';
COMMENT ON COLUMN mh_milk_subsidy_record.action_time IS '业务日';
COMMENT ON COLUMN mh_milk_subsidy_record.status IS '0正常 1删除';

-- mh_api_error_log：记录迁移接口非业务异常（对照终端 console.error / 400）
CREATE SEQUENCE IF NOT EXISTS mh_api_error_log_error_log_id_seq;

CREATE TABLE IF NOT EXISTS mh_api_error_log (
  error_log_id bigint NOT NULL DEFAULT nextval('mh_api_error_log_error_log_id_seq'::regclass),
  route varchar(191) NOT NULL DEFAULT '',
  message text NOT NULL DEFAULT '',
  stack text NOT NULL DEFAULT '',
  uid bigint NOT NULL DEFAULT 0,
  create_time timestamptz NULL,
  PRIMARY KEY (error_log_id)
);

COMMENT ON TABLE mh_api_error_log IS 'API 非业务异常日志';
COMMENT ON COLUMN mh_api_error_log.error_log_id IS '主键';
COMMENT ON COLUMN mh_api_error_log.route IS '接口路径或标记，如 /api/client/limited/submit';
COMMENT ON COLUMN mh_api_error_log.message IS '错误 message';
COMMENT ON COLUMN mh_api_error_log.stack IS '错误 stack';
COMMENT ON COLUMN mh_api_error_log.uid IS '用户 uid，未登录为 0';
COMMENT ON COLUMN mh_api_error_log.create_time IS '创建时间（东八区）';

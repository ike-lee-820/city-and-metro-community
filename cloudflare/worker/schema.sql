-- 城市与地铁 · 社区改版云存档 D1 表结构（幂等：重复执行不会清空已有存档）
-- 用法：npx wrangler d1 execute city-and-metro-saves --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS saves (
  account_id  TEXT    NOT NULL,          -- SHA-256(同步码)，不保存明文
  slot_id     TEXT    NOT NULL,          -- 与原版本地槽位编号一致
  name        TEXT    NOT NULL DEFAULT '',
  game_id     TEXT    NOT NULL DEFAULT '',
  map_id      TEXT    NOT NULL DEFAULT 'gz',
  mode        TEXT    NOT NULL DEFAULT '',
  size_bytes  INTEGER NOT NULL DEFAULT 0,
  saved_at    INTEGER NOT NULL,          -- 客户端保存时间，用于冲突判断
  version     INTEGER NOT NULL DEFAULT 1,
  updated_at  INTEGER NOT NULL,          -- 云端写入时间
  body        TEXT    NOT NULL,          -- 原版存档信封原文
  PRIMARY KEY (account_id, slot_id)
);

CREATE INDEX IF NOT EXISTS idx_saves_account_saved ON saves(account_id, saved_at DESC);

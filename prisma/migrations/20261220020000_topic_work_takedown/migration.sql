-- M5 T28: TopicWorkVersion 管理员下架时间戳 (taken_down_at)
-- 纯增量: 仅给 topic_work_versions 加一列可空 DATETIME, 不改名/不删列/不动外键与索引,
-- 历史数据全部保持 NULL, 无数据回填。
-- 表名核对: TopicWorkVersion @@map("topic_work_versions"), 与
-- 20261215090000_topic_works/migration.sql 中建表名一致。
--
-- 下架语义 (API 层, 本迁移不含数据变更): 管理员下架指定版本时在同一事务内
--   1) 写现有 AuditLog 审核日志 (actor, workId, version, reason), 复用 audit_logs, 无新权限;
--   2) 若该版本是 topic_works.published_version, 移除当前发布指针 (置 NULL), 不回退旧版;
--   status / reviewer_id / review_note / published_at 保持不变。
--
-- 回退: 优先保留本列与既有审计数据, 直接删列会丢失已记录的下架标记;
-- 回退旧代码时须先撤销代码依赖, 且旧逻辑不可绕开下架限制。
--
-- 验证: 迁移执行后 SHOW COLUMNS FROM `topic_work_versions` LIKE 'taken_down_at';
-- 确认类型 DATETIME(3)、可空、无默认值; 全表行数与迁移前一致且该列全为 NULL。

ALTER TABLE `topic_work_versions`
  ADD COLUMN `taken_down_at` DATETIME(3) NULL;

-- ============================================================================
-- #73 M6 · Studio 两个新迁移的本地验收 (只读 MySQL 8)
--
-- 验收对象 (不改写已有迁移, 本脚本只做只读核对):
--   20261220010000_studio_device_session  → 新表 studio_device_sessions
--   20261220020000_topic_work_takedown    → topic_work_versions 增列 taken_down_at
--
-- 用法 (协调者在隔离库上执行, 仅连接隔离测试库与合成数据):
--   mysql -u <只读账号> -p --default-character-set=utf8mb4 <隔离库名> \
--     < prisma/studio-upgrade-check.sql
--   快速判定: 上一条命令 | grep -c FAIL  (或直接查看末尾"失败项"与总判定行)
--
-- 只读与隐私边界:
--   - 对业务表只发 SELECT (COUNT / 连接计数); 唯一写入对象是会话级 TEMPORARY
--     表 check_results (MEMORY 引擎), 连接关闭即消失, 不产生任何持久变更。
--   - 输出仅含检查项、PASS/FAIL/SKIP、失败计数与 schema 元数据, 不输出任何
--     用户 id、设备名、标题、哈希等行级内容, 避免泄露私人数据。
--
-- 预期结果:
--   - 新库 (两个迁移均已应用): 全部 PASS, 总判定 OVERALL: PASS。
--   - 旧库 (迁移前): M/A/B 段报 FAIL (表示迁移未应用), 依赖新对象的数据检查
--     报 SKIP, 其余 topic 存量一致性检查仍应 PASS; 若旧库连 topic_* 基础表都
--     没有 (早于 20261215090000), 不在本验收范围内, D 段会报错中止。
--
-- 结果解读: 失败项明细见结果末尾"==== 失败项 ===="一段; SKIP 表示前置对象
--   缺失而跳过, 不算失败也不计入通过。
-- ============================================================================

DROP TEMPORARY TABLE IF EXISTS check_results;
CREATE TEMPORARY TABLE check_results (
  seq        INT AUTO_INCREMENT PRIMARY KEY,
  section    VARCHAR(32)  NOT NULL,
  check_item VARCHAR(191) NOT NULL,
  status     VARCHAR(8)   NOT NULL,               -- PASS / FAIL / SKIP
  failures   BIGINT       NOT NULL DEFAULT 0,     -- 违规/缺失数量
  detail     VARCHAR(500) NOT NULL DEFAULT ''     -- 仅计数与元数据, 无私密内容
) ENGINE = MEMORY;

-- 前置探测: 新对象是否存在 (决定数据检查执行还是 SKIP)
SET @have_pm = (SELECT COUNT(*) FROM information_schema.TABLES
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '_prisma_migrations' AND TABLE_TYPE = 'BASE TABLE');
SET @have_sds = (SELECT COUNT(*) FROM information_schema.TABLES
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'studio_device_sessions' AND TABLE_TYPE = 'BASE TABLE');
SET @have_tdn = (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'topic_work_versions' AND COLUMN_NAME = 'taken_down_at');

-- ============================================================================
-- M. 迁移应用记录 (_prisma_migrations)
-- ============================================================================
SET @sql = IF(@have_pm = 1,
  'INSERT INTO check_results (section, check_item, status, failures, detail)
   SELECT ''M.迁移记录'', CONCAT(''迁移已应用且未回滚: '', e.migration_name),
     IF(m.finished_at IS NOT NULL AND m.rolled_back_at IS NULL, ''PASS'', ''FAIL''),
     IF(m.finished_at IS NOT NULL AND m.rolled_back_at IS NULL, 0, 1),
     CASE WHEN m.migration_name IS NULL THEN ''无应用记录''
          ELSE CONCAT(''finished_at='', IFNULL(CAST(m.finished_at AS CHAR), ''NULL''),
                      '', rolled_back_at='', IFNULL(CAST(m.rolled_back_at AS CHAR), ''NULL'')) END
   FROM (SELECT ''20261220010000_studio_device_session'' AS migration_name
         UNION ALL SELECT ''20261220020000_topic_work_takedown'') e
   LEFT JOIN _prisma_migrations m ON m.migration_name = e.migration_name',
  'INSERT INTO check_results (section, check_item, status, failures, detail)
   SELECT ''M.迁移记录'', ''_prisma_migrations 迁移记录表存在'', ''FAIL'', 1,
     ''迁移记录表缺失, 无法核对两个迁移的应用状态''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ============================================================================
-- A. 迁移 20261220010000: studio_device_sessions 表结构
-- ============================================================================

-- A1. 表存在且为 utf8mb4
INSERT INTO check_results (section, check_item, status, failures, detail)
SELECT 'A.会话表', '表 studio_device_sessions 存在 (utf8mb4)',
  IF(COUNT(*) = 1 AND MAX(TABLE_COLLATION) = 'utf8mb4_unicode_ci', 'PASS', 'FAIL'),
  IF(COUNT(*) = 1 AND MAX(TABLE_COLLATION) = 'utf8mb4_unicode_ci', 0, 1),
  CONCAT('实际: ', IFNULL(MAX(CONCAT(TABLE_TYPE, '/', TABLE_COLLATION)), '缺失'))
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'studio_device_sessions' AND TABLE_TYPE = 'BASE TABLE';

-- A2. 列定义 (类型/长度或精度/可空)
INSERT INTO check_results (section, check_item, status, failures, detail)
SELECT 'A.会话表', CONCAT('列 ', e.col_name, ' ', e.dt, IF(e.sz >= 0, CONCAT('(', e.sz, ')'), ''), ' ', IF(e.nullable = 'NO', 'NOT NULL', 'NULL')),
  IF(a.COLUMN_NAME IS NOT NULL
     AND a.DATA_TYPE = e.dt
     AND IFNULL(COALESCE(a.CHARACTER_MAXIMUM_LENGTH, a.DATETIME_PRECISION), -1) = e.sz
     AND a.IS_NULLABLE = e.nullable, 'PASS', 'FAIL'),
  IF(a.COLUMN_NAME IS NOT NULL
     AND a.DATA_TYPE = e.dt
     AND IFNULL(COALESCE(a.CHARACTER_MAXIMUM_LENGTH, a.DATETIME_PRECISION), -1) = e.sz
     AND a.IS_NULLABLE = e.nullable, 0, 1),
  CONCAT('实际: ', IFNULL(CONCAT(a.COLUMN_TYPE, '/', a.IS_NULLABLE), '缺失'))
FROM (
  SELECT 'id'             AS col_name, 'varchar'  AS dt, 191 AS sz, 'NO'  AS nullable
  UNION ALL SELECT 'user_id',        'varchar',  191, 'NO'
  UNION ALL SELECT 'binding_hash',   'char',      64, 'NO'
  UNION ALL SELECT 'device_name',    'varchar',  120, 'NO'
  UNION ALL SELECT 'scopes',         'json',      -1, 'NO'
  UNION ALL SELECT 'created_at',     'datetime',   3, 'NO'
  UNION ALL SELECT 'last_used_at',   'datetime',   3, 'YES'
  UNION ALL SELECT 'expires_at',     'datetime',   3, 'NO'
  UNION ALL SELECT 'revoked_at',     'datetime',   3, 'YES'
  UNION ALL SELECT 'revoked_reason', 'varchar',  191, 'YES'
) e
LEFT JOIN information_schema.COLUMNS a
  ON a.TABLE_SCHEMA = DATABASE() AND a.TABLE_NAME = 'studio_device_sessions' AND a.COLUMN_NAME = e.col_name;

-- A3. created_at 默认值 CURRENT_TIMESTAMP(3)
INSERT INTO check_results (section, check_item, status, failures, detail)
SELECT 'A.会话表', '列 created_at 默认 CURRENT_TIMESTAMP(3)',
  IF(COUNT(*) = 1 AND MAX(COLUMN_DEFAULT) = 'CURRENT_TIMESTAMP(3)', 'PASS', 'FAIL'),
  IF(COUNT(*) = 1 AND MAX(COLUMN_DEFAULT) = 'CURRENT_TIMESTAMP(3)', 0, 1),
  CASE WHEN COUNT(*) = 0 THEN '实际: 列缺失'
       ELSE CONCAT('实际: default=', IFNULL(MAX(COLUMN_DEFAULT), 'NULL')) END
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'studio_device_sessions' AND COLUMN_NAME = 'created_at';

-- A4. 索引 (主键 / 唯一 binding_hash / 用户有效会话 / 到期扫描)
INSERT INTO check_results (section, check_item, status, failures, detail)
SELECT 'A.会话表', CONCAT('索引 ', e.idx_name, '(', e.cols, ')', IF(e.uniq = 0, ' UNIQUE', '')),
  IF(a.cols IS NOT NULL AND a.cols = e.cols AND a.uniq = e.uniq, 'PASS', 'FAIL'),
  IF(a.cols IS NOT NULL AND a.cols = e.cols AND a.uniq = e.uniq, 0, 1),
  CONCAT('实际: ', IFNULL(CONCAT(a.cols, IF(a.uniq = 0, ' UNIQUE', '')), '缺失'))
FROM (
  SELECT 'PRIMARY' AS idx_name, 'id' AS cols, 0 AS uniq
  UNION ALL SELECT 'studio_device_sessions_binding_hash_key', 'binding_hash', 0
  UNION ALL SELECT 'studio_device_sessions_user_valid_idx', 'user_id,revoked_at,expires_at', 1
  UNION ALL SELECT 'studio_device_sessions_expires_at_idx', 'expires_at', 1
) e
LEFT JOIN (
  SELECT INDEX_NAME, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols, MAX(NON_UNIQUE) AS uniq
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'studio_device_sessions'
  GROUP BY INDEX_NAME
) a ON a.INDEX_NAME = e.idx_name;

-- A5. 外键 user_id → users(id) CASCADE/CASCADE
INSERT INTO check_results (section, check_item, status, failures, detail)
SELECT 'A.会话表', CONCAT('外键 ', e.fk_name, ' → ', e.rt, '(', e.rcols, ') ', e.dr, '/', e.ur),
  IF(a.fk_name IS NOT NULL AND a.rt = e.rt AND a.cols = e.cols AND a.rcols = e.rcols
     AND a.dr = e.dr AND a.ur = e.ur, 'PASS', 'FAIL'),
  IF(a.fk_name IS NOT NULL AND a.rt = e.rt AND a.cols = e.cols AND a.rcols = e.rcols
     AND a.dr = e.dr AND a.ur = e.ur, 0, 1),
  CONCAT('实际: ', IFNULL(CONCAT(a.rt, '(', a.rcols, ') ', a.dr, '/', a.ur), '缺失'))
FROM (
  SELECT 'studio_device_sessions_user_id_fkey' AS fk_name, 'users' AS rt,
         'user_id' AS cols, 'id' AS rcols, 'CASCADE' AS dr, 'CASCADE' AS ur
) e
LEFT JOIN (
  SELECT rc.CONSTRAINT_NAME AS fk_name, kcu.REFERENCED_TABLE_NAME AS rt,
         GROUP_CONCAT(kcu.COLUMN_NAME ORDER BY kcu.POSITION_IN_UNIQUE_CONSTRAINT) AS cols,
         GROUP_CONCAT(kcu.REFERENCED_COLUMN_NAME ORDER BY kcu.POSITION_IN_UNIQUE_CONSTRAINT) AS rcols,
         rc.DELETE_RULE AS dr, rc.UPDATE_RULE AS ur
  FROM information_schema.REFERENTIAL_CONSTRAINTS rc
  JOIN information_schema.KEY_COLUMN_USAGE kcu
    ON kcu.CONSTRAINT_SCHEMA = rc.CONSTRAINT_SCHEMA
   AND kcu.TABLE_NAME = rc.TABLE_NAME
   AND kcu.CONSTRAINT_NAME = rc.CONSTRAINT_NAME
   AND kcu.REFERENCED_TABLE_NAME IS NOT NULL
  WHERE rc.CONSTRAINT_SCHEMA = DATABASE() AND rc.TABLE_NAME = 'studio_device_sessions'
  GROUP BY rc.CONSTRAINT_NAME, kcu.REFERENCED_TABLE_NAME, rc.DELETE_RULE, rc.UPDATE_RULE
) a ON a.fk_name = e.fk_name;

-- ============================================================================
-- B. 迁移 20261220020000: topic_work_versions.taken_down_at
-- ============================================================================
INSERT INTO check_results (section, check_item, status, failures, detail)
SELECT 'B.下架列', '列 topic_work_versions.taken_down_at datetime(3) NULL 无默认值',
  IF(COUNT(*) = 1 AND MAX(DATA_TYPE) = 'datetime' AND MAX(DATETIME_PRECISION) = 3
     AND MAX(IS_NULLABLE) = 'YES' AND MAX(COLUMN_DEFAULT) IS NULL, 'PASS', 'FAIL'),
  IF(COUNT(*) = 1 AND MAX(DATA_TYPE) = 'datetime' AND MAX(DATETIME_PRECISION) = 3
     AND MAX(IS_NULLABLE) = 'YES' AND MAX(COLUMN_DEFAULT) IS NULL, 0, 1),
  CONCAT('实际: ', IFNULL(MAX(CONCAT(COLUMN_TYPE, '/', IS_NULLABLE, '/default=', IFNULL(COLUMN_DEFAULT, 'NULL'))), '缺失'))
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'topic_work_versions' AND COLUMN_NAME = 'taken_down_at';

-- ============================================================================
-- C. 相关 schema 约束与索引 (topic_spaces / topic_works /
--    topic_work_versions / topic_helps, 来自 20261215090000_topic_works)
-- ============================================================================

-- C1. 索引核对 (四张表合并)
INSERT INTO check_results (section, check_item, status, failures, detail)
SELECT 'C.话题约束', CONCAT(e.tbl, ' 索引 ', e.idx_name, '(', e.cols, ')', IF(e.uniq = 0, ' UNIQUE', '')),
  IF(a.cols IS NOT NULL AND a.cols = e.cols AND a.uniq = e.uniq, 'PASS', 'FAIL'),
  IF(a.cols IS NOT NULL AND a.cols = e.cols AND a.uniq = e.uniq, 0, 1),
  CONCAT('实际: ', IFNULL(CONCAT(a.cols, IF(a.uniq = 0, ' UNIQUE', '')), '缺失'))
FROM (
  SELECT 'topic_spaces' AS tbl, 'PRIMARY' AS idx_name, 'key' AS cols, 0 AS uniq
  UNION ALL SELECT 'topic_spaces', 'topic_spaces_repository_key', 'repository', 0
  UNION ALL SELECT 'topic_works', 'PRIMARY', 'id', 0
  UNION ALL SELECT 'topic_works', 'topic_works_topic_key_idx', 'topic_key', 1
  UNION ALL SELECT 'topic_works', 'topic_works_author_id_idx', 'author_id', 1
  UNION ALL SELECT 'topic_work_versions', 'PRIMARY', 'work_id,version', 0
  UNION ALL SELECT 'topic_work_versions', 'topic_work_versions_author_id_request_id_key', 'author_id,request_id', 0
  UNION ALL SELECT 'topic_work_versions', 'topic_work_versions_work_id_status_published_at_idx', 'work_id,status,published_at', 1
  UNION ALL SELECT 'topic_work_versions', 'topic_work_versions_status_created_at_idx', 'status,created_at', 1
  UNION ALL SELECT 'topic_helps', 'PRIMARY', 'work_id,version,user_id', 0
  UNION ALL SELECT 'topic_helps', 'topic_helps_user_id_created_at_idx', 'user_id,created_at', 1
) e
LEFT JOIN (
  SELECT TABLE_NAME, INDEX_NAME,
         GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols, MAX(NON_UNIQUE) AS uniq
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME IN ('topic_spaces', 'topic_works', 'topic_work_versions', 'topic_helps')
  GROUP BY TABLE_NAME, INDEX_NAME
) a ON a.TABLE_NAME = e.tbl AND a.INDEX_NAME = e.idx_name;

-- C2. 外键核对 (四张表合并)
INSERT INTO check_results (section, check_item, status, failures, detail)
SELECT 'C.话题约束', CONCAT(e.tbl, ' 外键 ', e.fk_name, ' → ', e.rt, '(', e.rcols, ') ', e.dr, '/', e.ur),
  IF(a.fk_name IS NOT NULL AND a.rt = e.rt AND a.cols = e.cols AND a.rcols = e.rcols
     AND a.dr = e.dr AND a.ur = e.ur, 'PASS', 'FAIL'),
  IF(a.fk_name IS NOT NULL AND a.rt = e.rt AND a.cols = e.cols AND a.rcols = e.rcols
     AND a.dr = e.dr AND a.ur = e.ur, 0, 1),
  CONCAT('实际: ', IFNULL(CONCAT(a.rt, '(', a.rcols, ') ', a.dr, '/', a.ur), '缺失'))
FROM (
  SELECT 'topic_works' AS tbl, 'topic_works_topic_key_fkey' AS fk_name, 'topic_spaces' AS rt,
         'topic_key' AS cols, 'key' AS rcols, 'RESTRICT' AS dr, 'CASCADE' AS ur
  UNION ALL SELECT 'topic_works', 'topic_works_author_id_fkey', 'users',
         'author_id', 'id', 'RESTRICT', 'CASCADE'
  UNION ALL SELECT 'topic_work_versions', 'topic_work_versions_work_id_fkey', 'topic_works',
         'work_id', 'id', 'CASCADE', 'CASCADE'
  UNION ALL SELECT 'topic_work_versions', 'topic_work_versions_author_id_fkey', 'users',
         'author_id', 'id', 'RESTRICT', 'CASCADE'
  UNION ALL SELECT 'topic_work_versions', 'topic_work_versions_reviewer_id_fkey', 'users',
         'reviewer_id', 'id', 'SET NULL', 'CASCADE'
  UNION ALL SELECT 'topic_work_versions', 'topic_work_versions_source_fkey', 'topic_work_versions',
         'source_work_id,source_version', 'work_id,version', 'SET NULL', 'CASCADE'
  UNION ALL SELECT 'topic_helps', 'topic_helps_work_id_version_fkey', 'topic_work_versions',
         'work_id,version', 'work_id,version', 'CASCADE', 'CASCADE'
  UNION ALL SELECT 'topic_helps', 'topic_helps_user_id_fkey', 'users',
         'user_id', 'id', 'CASCADE', 'CASCADE'
) e
LEFT JOIN (
  SELECT rc.TABLE_NAME AS tbl, rc.CONSTRAINT_NAME AS fk_name, kcu.REFERENCED_TABLE_NAME AS rt,
         GROUP_CONCAT(kcu.COLUMN_NAME ORDER BY kcu.POSITION_IN_UNIQUE_CONSTRAINT) AS cols,
         GROUP_CONCAT(kcu.REFERENCED_COLUMN_NAME ORDER BY kcu.POSITION_IN_UNIQUE_CONSTRAINT) AS rcols,
         rc.DELETE_RULE AS dr, rc.UPDATE_RULE AS ur
  FROM information_schema.REFERENTIAL_CONSTRAINTS rc
  JOIN information_schema.KEY_COLUMN_USAGE kcu
    ON kcu.CONSTRAINT_SCHEMA = rc.CONSTRAINT_SCHEMA
   AND kcu.TABLE_NAME = rc.TABLE_NAME
   AND kcu.CONSTRAINT_NAME = rc.CONSTRAINT_NAME
   AND kcu.REFERENCED_TABLE_NAME IS NOT NULL
  WHERE rc.CONSTRAINT_SCHEMA = DATABASE()
    AND rc.TABLE_NAME IN ('topic_works', 'topic_work_versions', 'topic_helps')
  GROUP BY rc.TABLE_NAME, rc.CONSTRAINT_NAME, kcu.REFERENCED_TABLE_NAME, rc.DELETE_RULE, rc.UPDATE_RULE
) a ON a.tbl = e.tbl AND a.fk_name = e.fk_name;

-- ============================================================================
-- D. 作品历史发布指针一致性与孤儿引用 (仅输出计数, 不输出任何行级内容)
--    口径与 apps/api/src/modules/site/topic-works.service.ts 一致:
--    公开视图要求指针目标 status='published' AND published_at 非空 AND
--    taken_down_at 为空; 下架时指针置 NULL; latest_version = 最大版本号。
-- ============================================================================

-- D1. 发布指针指向的版本行必须存在
INSERT INTO check_results (section, check_item, status, failures, detail)
SELECT 'D.指针与孤儿', 'published_version 指向存在的版本行',
  IF(n = 0, 'PASS', 'FAIL'), n, CONCAT('孤儿指针作品数=', n)
FROM (
  SELECT COUNT(*) AS n
  FROM topic_works w
  LEFT JOIN topic_work_versions v ON v.work_id = w.id AND v.version = w.published_version
  WHERE w.published_version IS NOT NULL AND v.work_id IS NULL
) t;

-- D2. 发布指针不得超出 [1, latest_version]
INSERT INTO check_results (section, check_item, status, failures, detail)
SELECT 'D.指针与孤儿', 'published_version 在 [1, latest_version] 范围内',
  IF(n = 0, 'PASS', 'FAIL'), n, CONCAT('越界作品数=', n)
FROM (
  SELECT COUNT(*) AS n FROM topic_works
  WHERE published_version IS NOT NULL AND (published_version < 1 OR published_version > latest_version)
) t;

-- D3. 指针目标必须是已发布版本 (status='published' 且 published_at 非空)
INSERT INTO check_results (section, check_item, status, failures, detail)
SELECT 'D.指针与孤儿', '指针目标 status=published 且 published_at 非空',
  IF(n = 0, 'PASS', 'FAIL'), n, CONCAT('违规作品数=', n)
FROM (
  SELECT COUNT(*) AS n
  FROM topic_works w
  JOIN topic_work_versions v ON v.work_id = w.id AND v.version = w.published_version
  WHERE v.status <> 'published' OR v.published_at IS NULL
) t;

-- D4. 指针不得指向已下架版本 (依赖 taken_down_at, 旧库 SKIP)
SET @sql = IF(@have_tdn = 1,
  'INSERT INTO check_results (section, check_item, status, failures, detail)
   SELECT ''D.指针与孤儿'', ''发布指针不得指向已下架版本 (taken_down_at 为空)'',
     IF(n = 0, ''PASS'', ''FAIL''), n, CONCAT(''违规作品数='', n)
   FROM (SELECT COUNT(*) AS n
         FROM topic_works w
         JOIN topic_work_versions v ON v.work_id = w.id AND v.version = w.published_version
         WHERE v.taken_down_at IS NOT NULL) t',
  'INSERT INTO check_results (section, check_item, status, failures, detail)
   SELECT ''D.指针与孤儿'', ''发布指针不得指向已下架版本 (taken_down_at 为空)'',
     ''SKIP'', 0, ''taken_down_at 不存在 (迁移未应用), 跳过''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- D5. latest_version 必须等于该作品的最大版本号
INSERT INTO check_results (section, check_item, status, failures, detail)
SELECT 'D.指针与孤儿', 'latest_version 等于最大版本号',
  IF(n = 0, 'PASS', 'FAIL'), n, CONCAT('不一致作品数=', n)
FROM (
  SELECT COUNT(*) AS n
  FROM topic_works w
  WHERE w.latest_version <> COALESCE(
    (SELECT MAX(v.version) FROM topic_work_versions v WHERE v.work_id = w.id), 0)
) t;

-- D6. 版本行不得丢失所属作品 (孤儿版本)
INSERT INTO check_results (section, check_item, status, failures, detail)
SELECT 'D.指针与孤儿', 'topic_work_versions.work_id 均有对应作品',
  IF(n = 0, 'PASS', 'FAIL'), n, CONCAT('孤儿版本行数=', n)
FROM (
  SELECT COUNT(*) AS n
  FROM topic_work_versions v
  LEFT JOIN topic_works w ON w.id = v.work_id
  WHERE w.id IS NULL
) t;

-- D7. 改编来源两列必须成对出现
INSERT INTO check_results (section, check_item, status, failures, detail)
SELECT 'D.指针与孤儿', 'source_work_id 与 source_version 成对非空',
  IF(n = 0, 'PASS', 'FAIL'), n, CONCAT('半空来源行数=', n)
FROM (
  SELECT COUNT(*) AS n FROM topic_work_versions
  WHERE (source_work_id IS NULL) <> (source_version IS NULL)
) t;

-- D8. 改编来源引用必须指向存在的版本行
INSERT INTO check_results (section, check_item, status, failures, detail)
SELECT 'D.指针与孤儿', 'source 引用指向存在的版本行',
  IF(n = 0, 'PASS', 'FAIL'), n, CONCAT('断链来源行数=', n)
FROM (
  SELECT COUNT(*) AS n
  FROM topic_work_versions v
  LEFT JOIN topic_work_versions s
    ON s.work_id = v.source_work_id AND s.version = v.source_version
  WHERE v.source_work_id IS NOT NULL AND v.source_version IS NOT NULL AND s.work_id IS NULL
) t;

-- D9. 点赞记录不得指向缺失的版本行
INSERT INTO check_results (section, check_item, status, failures, detail)
SELECT 'D.指针与孤儿', 'topic_helps 均指向存在的版本行',
  IF(n = 0, 'PASS', 'FAIL'), n, CONCAT('孤儿点赞行数=', n)
FROM (
  SELECT COUNT(*) AS n
  FROM topic_helps h
  LEFT JOIN topic_work_versions v ON v.work_id = h.work_id AND v.version = h.version
  WHERE v.work_id IS NULL
) t;

-- ============================================================================
-- E. studio_device_sessions 数据健全性 (依赖新表, 旧库 SKIP)
-- ============================================================================

-- E1. binding_hash 为 64 位小写十六进制
SET @sql = IF(@have_sds = 1,
  'INSERT INTO check_results (section, check_item, status, failures, detail)
   SELECT ''E.会话数据'', ''binding_hash 为 64 位十六进制'',
     IF(n = 0, ''PASS'', ''FAIL''), n, CONCAT(''违规行数='', n)
   FROM (SELECT COUNT(*) AS n FROM studio_device_sessions
         WHERE binding_hash NOT REGEXP ''^[0-9a-f]{64}$'') t',
  'INSERT INTO check_results (section, check_item, status, failures, detail)
   SELECT ''E.会话数据'', ''binding_hash 为 64 位十六进制'',
     ''SKIP'', 0, ''studio_device_sessions 不存在 (迁移未应用), 跳过''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- E2. revoked_reason 与 revoked_at 成对出现
SET @sql = IF(@have_sds = 1,
  'INSERT INTO check_results (section, check_item, status, failures, detail)
   SELECT ''E.会话数据'', ''revoked_reason 仅在 revoked_at 非空时出现'',
     IF(n = 0, ''PASS'', ''FAIL''), n, CONCAT(''违规行数='', n)
   FROM (SELECT COUNT(*) AS n FROM studio_device_sessions
         WHERE revoked_at IS NULL AND revoked_reason IS NOT NULL) t',
  'INSERT INTO check_results (section, check_item, status, failures, detail)
   SELECT ''E.会话数据'', ''revoked_reason 仅在 revoked_at 非空时出现'',
     ''SKIP'', 0, ''studio_device_sessions 不存在 (迁移未应用), 跳过''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- E3. 会话有效期必须晚于创建时间
SET @sql = IF(@have_sds = 1,
  'INSERT INTO check_results (section, check_item, status, failures, detail)
   SELECT ''E.会话数据'', ''expires_at 晚于 created_at'',
     IF(n = 0, ''PASS'', ''FAIL''), n, CONCAT(''违规行数='', n)
   FROM (SELECT COUNT(*) AS n FROM studio_device_sessions
         WHERE expires_at <= created_at) t',
  'INSERT INTO check_results (section, check_item, status, failures, detail)
   SELECT ''E.会话数据'', ''expires_at 晚于 created_at'',
     ''SKIP'', 0, ''studio_device_sessions 不存在 (迁移未应用), 跳过''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- E4. 会话所属用户必须存在
SET @sql = IF(@have_sds = 1,
  'INSERT INTO check_results (section, check_item, status, failures, detail)
   SELECT ''E.会话数据'', ''会话 user_id 均有对应用户'',
     IF(n = 0, ''PASS'', ''FAIL''), n, CONCAT(''孤儿会话行数='', n)
   FROM (SELECT COUNT(*) AS n FROM studio_device_sessions s
         LEFT JOIN users u ON u.id = s.user_id WHERE u.id IS NULL) t',
  'INSERT INTO check_results (section, check_item, status, failures, detail)
   SELECT ''E.会话数据'', ''会话 user_id 均有对应用户'',
     ''SKIP'', 0, ''studio_device_sessions 不存在 (迁移未应用), 跳过''');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ============================================================================
-- 结果输出
-- ============================================================================

-- 全部检查项
SELECT seq AS '#', section, check_item, status, failures, detail
FROM check_results ORDER BY seq;

-- 失败项 (明确列出; 为空即无失败)
SELECT '==== 失败项 ====' AS marker;
SELECT seq AS '#', section, check_item, failures, detail
FROM check_results WHERE status = 'FAIL' ORDER BY seq;

-- 跳过项与总判定
SELECT '==== 汇总 ====' AS marker;
SELECT
  SUM(status = 'PASS') AS pass_count,
  SUM(status = 'FAIL') AS fail_count,
  SUM(status = 'SKIP') AS skip_count,
  IF(SUM(status = 'FAIL') = 0, 'OVERALL: PASS', 'OVERALL: FAIL') AS verdict
FROM check_results;

DROP TEMPORARY TABLE check_results;

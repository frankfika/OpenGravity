-- Studio 设备会话本地绑定表 (M3 · T14, docs/STUDIO_DEVICE_AUTH.md)
-- 纯加表, 默认空, 不动已有表与旧数据; 未接入外部受维护 AS 前不启用会话。
-- 授权码/令牌签发、刷新轮换与重放检测、PKCE 均归外部 AS; 本表不存任何真实 token 或密钥。
-- issuer / subject / sessionId 不存外部明文:
--   binding_hash = SHA256( 长度前缀编码(issuer) + 长度前缀编码(subject) + 长度前缀编码(sessionId) )
--   每段按 "<字节长度>:<原始字节>" UTF-8 拼接后整体哈希, 避免分段歧义, 全表唯一。
--
-- 回退: DROP TABLE `studio_device_sessions`; 无回填、无存量表锁 (仅新建空表)。

CREATE TABLE `studio_device_sessions` (
  `id` VARCHAR(191) NOT NULL,
  `user_id` VARCHAR(191) NOT NULL,
  `binding_hash` CHAR(64) NOT NULL,
  `device_name` VARCHAR(120) NOT NULL,
  `scopes` JSON NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `last_used_at` DATETIME(3) NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `revoked_at` DATETIME(3) NULL,
  `revoked_reason` VARCHAR(191) NULL,

  PRIMARY KEY (`id`),
  UNIQUE INDEX `studio_device_sessions_binding_hash_key` (`binding_hash`),
  INDEX `studio_device_sessions_user_valid_idx` (`user_id`, `revoked_at`, `expires_at`),
  INDEX `studio_device_sessions_expires_at_idx` (`expires_at`),
  CONSTRAINT `studio_device_sessions_user_id_fkey`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

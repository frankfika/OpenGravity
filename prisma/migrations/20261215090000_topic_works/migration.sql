-- Topics: 话题作品 (TopicSpace / TopicWork / TopicWorkVersion / TopicHelp)
-- 纯加表, 不动已有表; 作品不做级联删除 (topic / author 外键 RESTRICT),
-- 版本与点赞记录随作品级联清理 (CASCADE)。

CREATE TABLE `topic_spaces` (
  `key` VARCHAR(191) NOT NULL,
  `repository` VARCHAR(191) NOT NULL,
  `created_at_ms` BIGINT NOT NULL,

  PRIMARY KEY (`key`),
  UNIQUE INDEX `topic_spaces_repository_key` (`repository`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `topic_works` (
  `id` VARCHAR(191) NOT NULL,
  `topic_key` VARCHAR(191) NOT NULL,
  `author_id` VARCHAR(191) NOT NULL,
  `latest_version` INTEGER NOT NULL DEFAULT 1,
  `published_version` INTEGER NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,

  PRIMARY KEY (`id`),
  INDEX `topic_works_topic_key_idx` (`topic_key`),
  INDEX `topic_works_author_id_idx` (`author_id`),
  CONSTRAINT `topic_works_topic_key_fkey`
    FOREIGN KEY (`topic_key`) REFERENCES `topic_spaces` (`key`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `topic_works_author_id_fkey`
    FOREIGN KEY (`author_id`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `topic_work_versions` (
  `work_id` VARCHAR(191) NOT NULL,
  `version` INTEGER NOT NULL,
  `author_id` VARCHAR(191) NOT NULL,
  `request_id` VARCHAR(191) NOT NULL,
  `fingerprint` CHAR(64) NOT NULL,
  `title` VARCHAR(191) NOT NULL,
  `byline` VARCHAR(191) NOT NULL,
  `scenes` JSON NOT NULL,
  `question_numbers` JSON NOT NULL,
  `allow_remix` BOOLEAN NOT NULL DEFAULT false,
  `source_work_id` VARCHAR(191) NULL,
  `source_version` INTEGER NULL,
  `status` VARCHAR(191) NOT NULL DEFAULT 'pending',
  `reviewer_id` VARCHAR(191) NULL,
  `review_note` VARCHAR(500) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `published_at` DATETIME(3) NULL,

  PRIMARY KEY (`work_id`, `version`),
  UNIQUE INDEX `topic_work_versions_author_id_request_id_key` (`author_id`, `request_id`),
  INDEX `topic_work_versions_work_id_status_published_at_idx` (`work_id`, `status`, `published_at`),
  INDEX `topic_work_versions_status_created_at_idx` (`status`, `created_at`),
  CONSTRAINT `topic_work_versions_work_id_fkey`
    FOREIGN KEY (`work_id`) REFERENCES `topic_works` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `topic_work_versions_author_id_fkey`
    FOREIGN KEY (`author_id`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `topic_work_versions_reviewer_id_fkey`
    FOREIGN KEY (`reviewer_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `topic_work_versions_source_fkey`
    FOREIGN KEY (`source_work_id`, `source_version`)
    REFERENCES `topic_work_versions` (`work_id`, `version`)
    ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `topic_helps` (
  `work_id` VARCHAR(191) NOT NULL,
  `version` INTEGER NOT NULL,
  `user_id` VARCHAR(191) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  PRIMARY KEY (`work_id`, `version`, `user_id`),
  INDEX `topic_helps_user_id_created_at_idx` (`user_id`, `created_at`),
  CONSTRAINT `topic_helps_work_id_version_fkey`
    FOREIGN KEY (`work_id`, `version`)
    REFERENCES `topic_work_versions` (`work_id`, `version`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `topic_helps_user_id_fkey`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

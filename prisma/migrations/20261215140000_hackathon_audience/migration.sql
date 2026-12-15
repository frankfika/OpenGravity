-- 黑客松报名库与跨届运营:
-- 1) hackathon_registrations 追加 last_rejoined_at (可空, 旧数据保留 NULL, 不回填)
-- 2) 新建 hackathon_follow_ups (复合主键 hackathon_id + user_id)
--    - 场次 / 用户删除: CASCADE
--    - 操作管理员删除: SET NULL

-- AlterTable
ALTER TABLE `hackathon_registrations` ADD COLUMN `last_rejoined_at` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `hackathon_follow_ups` (
    `hackathon_id` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `status` VARCHAR(24) NOT NULL,
    `updated_by_id` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `hackathon_follow_ups_hackathon_id_status_idx`(`hackathon_id`, `status`),
    PRIMARY KEY (`hackathon_id`, `user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `hackathon_follow_ups` ADD CONSTRAINT `hackathon_follow_ups_hackathon_id_fkey` FOREIGN KEY (`hackathon_id`) REFERENCES `hackathons`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `hackathon_follow_ups` ADD CONSTRAINT `hackathon_follow_ups_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `hackathon_follow_ups` ADD CONSTRAINT `hackathon_follow_ups_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

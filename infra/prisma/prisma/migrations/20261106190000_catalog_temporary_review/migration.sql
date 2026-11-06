-- CreateTable
CREATE TABLE `CatalogTemporaryElement` (
    `elementId` VARCHAR(191) NOT NULL,
    `requesterEmployeeId` VARCHAR(191) NOT NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'DRAFT',
    `revision` INTEGER NOT NULL DEFAULT 1,
    `creationReason` VARCHAR(500) NOT NULL,
    `provenance` JSON NOT NULL,
    `submittedVersion` INTEGER NULL,
    `submittedHash` CHAR(64) NULL,
    `submittedAt` DATETIME(3) NULL,
    `approvedVersion` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CatalogTemporaryElement_requesterEmployeeId_status_idx`(`requesterEmployeeId`, `status`),
    INDEX `CatalogTemporaryElement_status_updatedAt_idx`(`status`, `updatedAt`),
    PRIMARY KEY (`elementId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogTemporaryElementEvent` (
    `id` VARCHAR(191) NOT NULL,
    `elementId` VARCHAR(191) NOT NULL,
    `revision` INTEGER NOT NULL,
    `action` VARCHAR(30) NOT NULL,
    `status` VARCHAR(30) NOT NULL,
    `versionNumber` INTEGER NOT NULL,
    `contentHash` CHAR(64) NOT NULL,
    `snapshot` JSON NOT NULL,
    `note` VARCHAR(1000) NOT NULL,
    `actorEmployeeId` VARCHAR(191) NOT NULL,
    `recordedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CatalogTemporaryElementEvent_elementId_revision_key`(`elementId`, `revision`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CatalogTemporaryElement` ADD CONSTRAINT `CatalogTemporaryElement_elementId_fkey` FOREIGN KEY (`elementId`) REFERENCES `CatalogElement`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogTemporaryElement` ADD CONSTRAINT `CatalogTemporaryElement_requesterEmployeeId_fkey` FOREIGN KEY (`requesterEmployeeId`) REFERENCES `Employee`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogTemporaryElementEvent` ADD CONSTRAINT `CatalogTemporaryElementEvent_elementId_fkey` FOREIGN KEY (`elementId`) REFERENCES `CatalogTemporaryElement`(`elementId`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogTemporaryElementEvent` ADD CONSTRAINT `CatalogTemporaryElementEvent_actorEmployeeId_fkey` FOREIGN KEY (`actorEmployeeId`) REFERENCES `Employee`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Submitted/reviewed event snapshots are append-only.
CREATE TRIGGER `CatalogTemporaryElementEvent_no_update` BEFORE UPDATE ON `CatalogTemporaryElementEvent` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Temporary review events are immutable';
CREATE TRIGGER `CatalogTemporaryElementEvent_no_delete` BEFORE DELETE ON `CatalogTemporaryElementEvent` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Temporary review events are immutable';

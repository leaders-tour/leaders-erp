-- CreateTable
CREATE TABLE `CatalogPolicy` (
    `key` VARCHAR(40) NOT NULL,
    `revision` INTEGER NOT NULL DEFAULT 1,
    `value` JSON NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogCommandPreview` (
    `id` VARCHAR(191) NOT NULL,
    `actorKey` VARCHAR(191) NOT NULL,
    `operation` VARCHAR(40) NOT NULL,
    `payloadHash` CHAR(64) NOT NULL,
    `payload` JSON NOT NULL,
    `basis` JSON NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogCommandRequest` (
    `id` VARCHAR(191) NOT NULL,
    `actorKey` VARCHAR(191) NOT NULL,
    `employeeId` VARCHAR(191) NULL,
    `systemActor` VARCHAR(80) NULL,
    `requestId` VARCHAR(191) NOT NULL,
    `operation` VARCHAR(40) NOT NULL,
    `payloadHash` CHAR(64) NOT NULL,
    `payload` JSON NOT NULL,
    `status` ENUM('SUCCEEDED', 'UNCHANGED', 'FAILED', 'CONDITION_SKIPPED', 'DEPENDENCY_BLOCKED', 'RESULT_UNKNOWN') NOT NULL,
    `result` JSON NULL,
    `errorCode` VARCHAR(60) NULL,
    `errorMessage` VARCHAR(500) NULL,
    `retryOfId` VARCHAR(191) NULL,
    `previewId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CatalogCommandRequest_actorKey_requestId_key`(`actorKey`, `requestId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogCommandAudit` (
    `id` VARCHAR(191) NOT NULL,
    `commandId` VARCHAR(191) NOT NULL,
    `employeeId` VARCHAR(191) NULL,
    `systemActor` VARCHAR(80) NULL,
    `targetKind` VARCHAR(40) NOT NULL,
    `targetId` VARCHAR(191) NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `beforeState` JSON NOT NULL,
    `afterState` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CatalogCommandAudit_commandId_key`(`commandId`),
    INDEX `CatalogCommandAudit_targetKind_targetId_createdAt_idx`(`targetKind`, `targetId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogJob` (
    `id` VARCHAR(191) NOT NULL,
    `actorKey` VARCHAR(191) NOT NULL,
    `status` VARCHAR(30) NOT NULL,
    `retryOfId` VARCHAR(191) NULL,
    `leaseToken` VARCHAR(40) NULL,
    `leaseExpiresAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogJobRow` (
    `id` VARCHAR(191) NOT NULL,
    `jobId` VARCHAR(191) NOT NULL,
    `rowKey` VARCHAR(80) NOT NULL,
    `requestId` VARCHAR(191) NOT NULL,
    `operation` VARCHAR(40) NOT NULL,
    `payload` JSON NOT NULL,
    `dependsOn` JSON NOT NULL,
    `condition` JSON NULL,
    `status` VARCHAR(30) NOT NULL,
    `commandId` VARCHAR(191) NULL,
    `errorCode` VARCHAR(60) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CatalogJobRow_jobId_rowKey_key`(`jobId`, `rowKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogFollowup` (
    `id` VARCHAR(191) NOT NULL,
    `commandId` VARCHAR(191) NOT NULL,
    `kind` VARCHAR(40) NOT NULL,
    `payload` JSON NOT NULL,
    `status` VARCHAR(30) NOT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `errorCode` VARCHAR(60) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogMigrationRecord` (
    `sourceKind` ENUM('REGION', 'PLACE', 'ROUTE', 'ELEMENT', 'BLOCK', 'JOURNEY') NOT NULL,
    `sourceEntityId` VARCHAR(191) NOT NULL,
    `nativeHash` CHAR(64) NOT NULL,
    `versionNumber` INTEGER NOT NULL,
    `status` VARCHAR(30) NOT NULL,
    `reviewReasons` JSON NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`sourceKind`, `sourceEntityId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogLegacySnapshot` (
    `id` VARCHAR(191) NOT NULL,
    `sourceKind` ENUM('REGION', 'PLACE', 'ROUTE', 'ELEMENT', 'BLOCK', 'JOURNEY') NOT NULL,
    `sourceEntityId` VARCHAR(191) NOT NULL,
    `nativeHash` CHAR(64) NOT NULL,
    `content` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CatalogLegacySnapshot_sourceKind_sourceEntityId_nativeHash_key`(`sourceKind`, `sourceEntityId`, `nativeHash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogRootUse` (
    `id` VARCHAR(191) NOT NULL,
    `ownerEmployeeId` VARCHAR(191) NOT NULL,
    `sourceKind` ENUM('REGION', 'PLACE', 'ROUTE', 'ELEMENT', 'BLOCK', 'JOURNEY') NOT NULL DEFAULT 'JOURNEY',
    `sourceEntityId` VARCHAR(191) NOT NULL,
    `currentRevisionNumber` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CatalogRootUse_id_sourceKind_sourceEntityId_key`(`id`, `sourceKind`, `sourceEntityId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogUseRevision` (
    `useId` VARCHAR(191) NOT NULL,
    `number` INTEGER NOT NULL,
    `sourceKind` ENUM('REGION', 'PLACE', 'ROUTE', 'ELEMENT', 'BLOCK', 'JOURNEY') NOT NULL,
    `sourceEntityId` VARCHAR(191) NOT NULL,
    `baseVersionNumber` INTEGER NOT NULL,
    `contentHash` CHAR(64) NOT NULL,
    `snapshot` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`useId`, `number`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogUseExecution` (
    `useId` VARCHAR(191) NOT NULL,
    `revisionNumber` INTEGER NOT NULL,
    `pathHash` CHAR(64) NOT NULL,
    `placementPath` JSON NOT NULL,
    `executionId` CHAR(64) NOT NULL,

    UNIQUE INDEX `CatalogUseExecution_useId_revisionNumber_executionId_key`(`useId`, `revisionNumber`, `executionId`),
    PRIMARY KEY (`useId`, `revisionNumber`, `pathHash`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CatalogCommandRequest` ADD CONSTRAINT `CatalogCommandRequest_employeeId_fkey` FOREIGN KEY (`employeeId`) REFERENCES `Employee`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogCommandRequest` ADD CONSTRAINT `CatalogCommandRequest_previewId_fkey` FOREIGN KEY (`previewId`) REFERENCES `CatalogCommandPreview`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogCommandRequest` ADD CONSTRAINT `CatalogCommandRequest_retryOfId_fkey` FOREIGN KEY (`retryOfId`) REFERENCES `CatalogCommandRequest`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogCommandAudit` ADD CONSTRAINT `CatalogCommandAudit_commandId_fkey` FOREIGN KEY (`commandId`) REFERENCES `CatalogCommandRequest`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogCommandAudit` ADD CONSTRAINT `CatalogCommandAudit_employeeId_fkey` FOREIGN KEY (`employeeId`) REFERENCES `Employee`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogJob` ADD CONSTRAINT `CatalogJob_retryOfId_fkey` FOREIGN KEY (`retryOfId`) REFERENCES `CatalogJob`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogJobRow` ADD CONSTRAINT `CatalogJobRow_jobId_fkey` FOREIGN KEY (`jobId`) REFERENCES `CatalogJob`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogJobRow` ADD CONSTRAINT `CatalogJobRow_commandId_fkey` FOREIGN KEY (`commandId`) REFERENCES `CatalogCommandRequest`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogFollowup` ADD CONSTRAINT `CatalogFollowup_commandId_fkey` FOREIGN KEY (`commandId`) REFERENCES `CatalogCommandRequest`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogMigrationRecord` ADD CONSTRAINT `CatalogMigrationRecord_sourceKind_sourceEntityId_fkey` FOREIGN KEY (`sourceKind`, `sourceEntityId`) REFERENCES `CatalogContentSource`(`kind`, `entityId`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogLegacySnapshot` ADD CONSTRAINT `CatalogLegacySnapshot_sourceKind_sourceEntityId_fkey` FOREIGN KEY (`sourceKind`, `sourceEntityId`) REFERENCES `CatalogContentSource`(`kind`, `entityId`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogRootUse` ADD CONSTRAINT `CatalogRootUse_ownerEmployeeId_fkey` FOREIGN KEY (`ownerEmployeeId`) REFERENCES `Employee`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogRootUse` ADD CONSTRAINT `CatalogRootUse_sourceKind_sourceEntityId_fkey` FOREIGN KEY (`sourceKind`, `sourceEntityId`) REFERENCES `CatalogContentSource`(`kind`, `entityId`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogRootUse` ADD CONSTRAINT `CatalogRootUse_id_currentRevisionNumber_fkey` FOREIGN KEY (`id`, `currentRevisionNumber`) REFERENCES `CatalogUseRevision`(`useId`, `number`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogUseRevision` ADD CONSTRAINT `CatalogUseRevision_useId_sourceKind_sourceEntityId_fkey` FOREIGN KEY (`useId`, `sourceKind`, `sourceEntityId`) REFERENCES `CatalogRootUse`(`id`, `sourceKind`, `sourceEntityId`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogUseRevision` ADD CONSTRAINT `CatalogUseRevision_sourceKind_sourceEntityId_baseVersionNum_fkey` FOREIGN KEY (`sourceKind`, `sourceEntityId`, `baseVersionNumber`) REFERENCES `CatalogContentVersion`(`sourceKind`, `sourceEntityId`, `number`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogUseExecution` ADD CONSTRAINT `CatalogUseExecution_useId_revisionNumber_fkey` FOREIGN KEY (`useId`, `revisionNumber`) REFERENCES `CatalogUseRevision`(`useId`, `number`) ON DELETE RESTRICT ON UPDATE RESTRICT;
INSERT INTO `CatalogPolicy` (`key`,`revision`,`value`,`updatedAt`) VALUES ('runtime',1,
 '{"maxPlacements":200,"maxBatchRows":100,"maxReadNodes":1000,"maxDepth":32,"previewTtlSeconds":900,"leaseSeconds":60}',CURRENT_TIMESTAMP(3));
ALTER TABLE `CatalogCommandRequest` ADD CONSTRAINT `CatalogCommand_actor_check` CHECK ((`employeeId` IS NOT NULL AND `systemActor` IS NULL) OR (`employeeId` IS NULL AND `systemActor` IS NOT NULL));
ALTER TABLE `CatalogCommandAudit` ADD CONSTRAINT `CatalogAudit_actor_check` CHECK ((`employeeId` IS NOT NULL AND `systemActor` IS NULL) OR (`employeeId` IS NULL AND `systemActor` IS NOT NULL));
ALTER TABLE `CatalogRootUse` ADD CONSTRAINT `CatalogRootUse_kind_check` CHECK (`sourceKind`='JOURNEY' AND (`currentRevisionNumber` IS NULL OR `currentRevisionNumber`>0));
ALTER TABLE `CatalogUseRevision` ADD CONSTRAINT `CatalogUseRevision_number_check` CHECK (`number`>0 AND `baseVersionNumber`>0 AND `sourceKind`='JOURNEY');

CREATE TRIGGER `CatalogCommandPreview_no_update` BEFORE UPDATE ON `CatalogCommandPreview` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog execution history is immutable';

CREATE TRIGGER `CatalogCommandPreview_no_delete` BEFORE DELETE ON `CatalogCommandPreview` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog execution history is immutable';

CREATE TRIGGER `CatalogCommandRequest_no_update` BEFORE UPDATE ON `CatalogCommandRequest` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog execution history is immutable';

CREATE TRIGGER `CatalogCommandRequest_no_delete` BEFORE DELETE ON `CatalogCommandRequest` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog execution history is immutable';

CREATE TRIGGER `CatalogCommandAudit_no_update` BEFORE UPDATE ON `CatalogCommandAudit` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog execution history is immutable';

CREATE TRIGGER `CatalogCommandAudit_no_delete` BEFORE DELETE ON `CatalogCommandAudit` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog execution history is immutable';

CREATE TRIGGER `CatalogLegacySnapshot_no_update` BEFORE UPDATE ON `CatalogLegacySnapshot` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog execution history is immutable';

CREATE TRIGGER `CatalogLegacySnapshot_no_delete` BEFORE DELETE ON `CatalogLegacySnapshot` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog execution history is immutable';

CREATE TRIGGER `CatalogUseRevision_no_update` BEFORE UPDATE ON `CatalogUseRevision` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog execution history is immutable';

CREATE TRIGGER `CatalogUseRevision_no_delete` BEFORE DELETE ON `CatalogUseRevision` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog execution history is immutable';

CREATE TRIGGER `CatalogUseExecution_no_update` BEFORE UPDATE ON `CatalogUseExecution` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog execution history is immutable';

CREATE TRIGGER `CatalogUseExecution_no_delete` BEFORE DELETE ON `CatalogUseExecution` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog execution history is immutable';

CREATE TRIGGER `CatalogRootUse_identity_update` BEFORE UPDATE ON `CatalogRootUse` FOR EACH ROW
BEGIN
 IF NOT (OLD.`ownerEmployeeId` <=> NEW.`ownerEmployeeId`) OR NOT (OLD.`sourceKind` <=> NEW.`sourceKind`) OR NOT (OLD.`sourceEntityId` <=> NEW.`sourceEntityId`)
 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog root use identity is immutable'; END IF;
END;
CREATE TRIGGER `CatalogUseExecution_unpublished_insert` BEFORE INSERT ON `CatalogUseExecution` FOR EACH ROW
BEGIN
 IF EXISTS (SELECT 1 FROM `CatalogRootUse` u WHERE u.`id`=NEW.`useId` AND COALESCE(u.`currentRevisionNumber`,0)>=NEW.`revisionNumber`)
 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Cannot append executions to a published use revision'; END IF;
END;

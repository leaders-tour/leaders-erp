-- CreateTable
CREATE TABLE `CatalogContentSource` (
    `kind` ENUM('REGION', 'PLACE', 'ROUTE', 'ELEMENT', 'BLOCK', 'JOURNEY') NOT NULL,
    `entityId` VARCHAR(191) NOT NULL,
    `currentVersionNumber` INTEGER NULL,
    `usageStatus` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `draftCompleteness` ENUM('INCOMPLETE', 'READY') NOT NULL DEFAULT 'INCOMPLETE',
    `temporaryApproval` ENUM('UNREVIEWED', 'TEMPORARILY_APPROVED') NOT NULL DEFAULT 'UNREVIEWED',
    `revision` INTEGER NOT NULL DEFAULT 1,
    `regionId` VARCHAR(191) NULL,
    `placeId` VARCHAR(191) NULL,
    `routeId` VARCHAR(191) NULL,
    `elementId` VARCHAR(191) NULL,
    `blockId` VARCHAR(191) NULL,
    `journeyId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CatalogContentSource_regionId_key`(`regionId`),
    UNIQUE INDEX `CatalogContentSource_placeId_key`(`placeId`),
    UNIQUE INDEX `CatalogContentSource_routeId_key`(`routeId`),
    UNIQUE INDEX `CatalogContentSource_elementId_key`(`elementId`),
    UNIQUE INDEX `CatalogContentSource_blockId_key`(`blockId`),
    UNIQUE INDEX `CatalogContentSource_journeyId_key`(`journeyId`),
    INDEX `CatalogContentSource_kind_entityId_currentVersionNumber_idx`(`kind`, `entityId`, `currentVersionNumber`),
    PRIMARY KEY (`kind`, `entityId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogContentVersion` (
    `id` VARCHAR(191) NOT NULL,
    `sourceKind` ENUM('REGION', 'PLACE', 'ROUTE', 'ELEMENT', 'BLOCK', 'JOURNEY') NOT NULL,
    `sourceEntityId` VARCHAR(191) NOT NULL,
    `number` INTEGER NOT NULL,
    `schemaVersion` INTEGER NOT NULL DEFAULT 1,
    `content` JSON NOT NULL,
    `contentHash` CHAR(64) NOT NULL,
    `origin` ENUM('CURRENT_STATE_BASELINE', 'EXPLICIT_CHECKPOINT') NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `sourceUpdatedAt` DATETIME(3) NOT NULL,
    `recordedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CatalogContentVersion_sourceKind_sourceEntityId_number_key`(`sourceKind`, `sourceEntityId`, `number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogSourceLifecycleEvent` (
    `id` VARCHAR(191) NOT NULL,
    `sourceKind` ENUM('REGION', 'PLACE', 'ROUTE', 'ELEMENT', 'BLOCK', 'JOURNEY') NOT NULL,
    `sourceEntityId` VARCHAR(191) NOT NULL,
    `versionNumber` INTEGER NOT NULL,
    `revision` INTEGER NOT NULL,
    `action` VARCHAR(40) NOT NULL,
    `beforeState` JSON NOT NULL,
    `afterState` JSON NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `recordedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `CatalogSourceLifecycleEvent_sourceKind_sourceEntityId_versio_idx`(`sourceKind`, `sourceEntityId`, `versionNumber`),
    UNIQUE INDEX `CatalogSourceLifecycleEvent_sourceKind_sourceEntityId_revisi_key`(`sourceKind`, `sourceEntityId`, `revision`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CatalogContentSource` ADD CONSTRAINT `CatalogContentSource_regionId_fkey` FOREIGN KEY (`regionId`) REFERENCES `CatalogRegion`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogContentSource` ADD CONSTRAINT `CatalogContentSource_placeId_fkey` FOREIGN KEY (`placeId`) REFERENCES `CatalogPlace`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogContentSource` ADD CONSTRAINT `CatalogContentSource_routeId_fkey` FOREIGN KEY (`routeId`) REFERENCES `CatalogRoute`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogContentSource` ADD CONSTRAINT `CatalogContentSource_elementId_fkey` FOREIGN KEY (`elementId`) REFERENCES `CatalogElement`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogContentSource` ADD CONSTRAINT `CatalogContentSource_blockId_fkey` FOREIGN KEY (`blockId`) REFERENCES `CatalogBlock`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogContentSource` ADD CONSTRAINT `CatalogContentSource_journeyId_fkey` FOREIGN KEY (`journeyId`) REFERENCES `CatalogJourney`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogContentSource` ADD CONSTRAINT `CatalogContentSource_kind_entityId_currentVersionNumber_fkey` FOREIGN KEY (`kind`, `entityId`, `currentVersionNumber`) REFERENCES `CatalogContentVersion`(`sourceKind`, `sourceEntityId`, `number`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogContentVersion` ADD CONSTRAINT `CatalogContentVersion_sourceKind_sourceEntityId_fkey` FOREIGN KEY (`sourceKind`, `sourceEntityId`) REFERENCES `CatalogContentSource`(`kind`, `entityId`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogSourceLifecycleEvent` ADD CONSTRAINT `CatalogSourceLifecycleEvent_sourceKind_sourceEntityId_fkey` FOREIGN KEY (`sourceKind`, `sourceEntityId`) REFERENCES `CatalogContentSource`(`kind`, `entityId`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogSourceLifecycleEvent` ADD CONSTRAINT `CatalogSourceLifecycleEvent_sourceKind_sourceEntityId_versi_fkey` FOREIGN KEY (`sourceKind`, `sourceEntityId`, `versionNumber`) REFERENCES `CatalogContentVersion`(`sourceKind`, `sourceEntityId`, `number`) ON DELETE RESTRICT ON UPDATE RESTRICT;
-- Source kind, stable identity and native FK must identify the same row.
ALTER TABLE `CatalogContentSource` ADD CONSTRAINT `CatalogSource_native_identity_check` CHECK ((`kind` = 'REGION' AND `regionId` IS NOT NULL AND BINARY `regionId` = BINARY `entityId` AND `placeId` IS NULL AND `routeId` IS NULL AND `elementId` IS NULL AND `blockId` IS NULL AND `journeyId` IS NULL) OR (`kind` = 'PLACE' AND `placeId` IS NOT NULL AND BINARY `placeId` = BINARY `entityId` AND `regionId` IS NULL AND `routeId` IS NULL AND `elementId` IS NULL AND `blockId` IS NULL AND `journeyId` IS NULL) OR (`kind` = 'ROUTE' AND `routeId` IS NOT NULL AND BINARY `routeId` = BINARY `entityId` AND `regionId` IS NULL AND `placeId` IS NULL AND `elementId` IS NULL AND `blockId` IS NULL AND `journeyId` IS NULL) OR (`kind` = 'ELEMENT' AND `elementId` IS NOT NULL AND BINARY `elementId` = BINARY `entityId` AND `regionId` IS NULL AND `placeId` IS NULL AND `routeId` IS NULL AND `blockId` IS NULL AND `journeyId` IS NULL) OR (`kind` = 'BLOCK' AND `blockId` IS NOT NULL AND BINARY `blockId` = BINARY `entityId` AND `regionId` IS NULL AND `placeId` IS NULL AND `routeId` IS NULL AND `elementId` IS NULL AND `journeyId` IS NULL) OR (`kind` = 'JOURNEY' AND `journeyId` IS NOT NULL AND BINARY `journeyId` = BINARY `entityId` AND `regionId` IS NULL AND `placeId` IS NULL AND `routeId` IS NULL AND `elementId` IS NULL AND `blockId` IS NULL));

ALTER TABLE `CatalogContentSource` ADD CONSTRAINT `CatalogSource_state_check`
CHECK (`revision` > 0 AND (`currentVersionNumber` IS NULL OR `currentVersionNumber` > 0)
 AND (`temporaryApproval` <> 'TEMPORARILY_APPROVED' OR (`draftCompleteness` = 'READY' AND `currentVersionNumber` IS NOT NULL)));
ALTER TABLE `CatalogContentVersion` ADD CONSTRAINT `CatalogVersion_number_check` CHECK (`number` > 0 AND `schemaVersion` > 0);
ALTER TABLE `CatalogSourceLifecycleEvent` ADD CONSTRAINT `CatalogLifecycle_revision_check` CHECK (`revision` > 0);

-- Content and lifecycle history are append-only, including raw SQL clients.
CREATE TRIGGER `CatalogContentVersion_no_update` BEFORE UPDATE ON `CatalogContentVersion`
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog content versions are immutable';
CREATE TRIGGER `CatalogContentVersion_no_delete` BEFORE DELETE ON `CatalogContentVersion`
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog content versions cannot be deleted';
CREATE TRIGGER `CatalogSourceLifecycleEvent_no_update` BEFORE UPDATE ON `CatalogSourceLifecycleEvent`
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog lifecycle history is immutable';
CREATE TRIGGER `CatalogSourceLifecycleEvent_no_delete` BEFORE DELETE ON `CatalogSourceLifecycleEvent`
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog lifecycle history cannot be deleted';

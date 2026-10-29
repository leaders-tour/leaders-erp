-- AlterTable
ALTER TABLE `CatalogContentVersion` ADD COLUMN `nativeContentHash` CHAR(64) NULL;

-- CreateTable
CREATE TABLE `CatalogPlacementIdentity` (
    `id` VARCHAR(191) NOT NULL,
    `ownerKind` ENUM('REGION', 'PLACE', 'ROUTE', 'ELEMENT', 'BLOCK', 'JOURNEY') NOT NULL,
    `ownerEntityId` VARCHAR(191) NOT NULL,
    `role` ENUM('SET_MEMBER', 'BLOCK_ELEMENT', 'JOURNEY_BLOCK', 'CONNECTION_ROUTE') NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CatalogPlacementIdentity_id_ownerKind_ownerEntityId_role_key`(`id`, `ownerKind`, `ownerEntityId`, `role`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogVersionPlacement` (
    `ownerKind` ENUM('REGION', 'PLACE', 'ROUTE', 'ELEMENT', 'BLOCK', 'JOURNEY') NOT NULL,
    `ownerEntityId` VARCHAR(191) NOT NULL,
    `parentVersionNumber` INTEGER NOT NULL,
    `placementId` VARCHAR(191) NOT NULL,
    `role` ENUM('SET_MEMBER', 'BLOCK_ELEMENT', 'JOURNEY_BLOCK', 'CONNECTION_ROUTE') NOT NULL,
    `childKind` ENUM('REGION', 'PLACE', 'ROUTE', 'ELEMENT', 'BLOCK', 'JOURNEY') NOT NULL,
    `childEntityId` VARCHAR(191) NOT NULL,
    `childVersionNumber` INTEGER NOT NULL,
    `orderIndex` INTEGER NOT NULL,
    `dayOffset` INTEGER NOT NULL DEFAULT 0,
    `fromPlacementId` VARCHAR(191) NULL,
    `toPlacementId` VARCHAR(191) NULL,

    INDEX `CatalogVersionPlacement_placementId_ownerKind_ownerEntityId__idx`(`placementId`, `ownerKind`, `ownerEntityId`, `role`),
    INDEX `CatalogVersionPlacement_childKind_childEntityId_childVersion_idx`(`childKind`, `childEntityId`, `childVersionNumber`),
    UNIQUE INDEX `CatalogPlacement_parent_order_key`(`ownerKind`, `ownerEntityId`, `parentVersionNumber`, `orderIndex`),
    UNIQUE INDEX `CatalogPlacement_child_scope_key`(`ownerKind`, `ownerEntityId`, `parentVersionNumber`, `placementId`, `childKind`, `childEntityId`),
    PRIMARY KEY (`ownerKind`, `ownerEntityId`, `parentVersionNumber`, `placementId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogPlacementField` (
    `ownerKind` ENUM('REGION', 'PLACE', 'ROUTE', 'ELEMENT', 'BLOCK', 'JOURNEY') NOT NULL,
    `ownerEntityId` VARCHAR(191) NOT NULL,
    `parentVersionNumber` INTEGER NOT NULL,
    `placementId` VARCHAR(191) NOT NULL,
    `fieldKey` VARCHAR(40) NOT NULL,
    `childKind` ENUM('REGION', 'PLACE', 'ROUTE', 'ELEMENT', 'BLOCK', 'JOURNEY') NOT NULL,
    `childEntityId` VARCHAR(191) NOT NULL,
    `adoptionState` ENUM('UNRESOLVED', 'ADOPTED') NOT NULL,
    `adoptedVersionNumber` INTEGER NULL,
    `sourceFieldPath` VARCHAR(100) NULL,
    `adoptedValue` JSON NULL,
    `hasOverride` BOOLEAN NOT NULL DEFAULT false,
    `overrideValue` JSON NULL,

    INDEX `CatalogPlacementField_childKind_childEntityId_adoptedVersion_idx`(`childKind`, `childEntityId`, `adoptedVersionNumber`),
    PRIMARY KEY (`ownerKind`, `ownerEntityId`, `parentVersionNumber`, `placementId`, `fieldKey`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CatalogPlacementIdentity` ADD CONSTRAINT `CatalogPlacementIdentity_ownerKind_ownerEntityId_fkey` FOREIGN KEY (`ownerKind`, `ownerEntityId`) REFERENCES `CatalogContentSource`(`kind`, `entityId`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogVersionPlacement` ADD CONSTRAINT `CatalogVersionPlacement_placementId_ownerKind_ownerEntityId_fkey` FOREIGN KEY (`placementId`, `ownerKind`, `ownerEntityId`, `role`) REFERENCES `CatalogPlacementIdentity`(`id`, `ownerKind`, `ownerEntityId`, `role`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogVersionPlacement` ADD CONSTRAINT `CatalogPlacement_parent_version_fkey` FOREIGN KEY (`ownerKind`, `ownerEntityId`, `parentVersionNumber`) REFERENCES `CatalogContentVersion`(`sourceKind`, `sourceEntityId`, `number`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogVersionPlacement` ADD CONSTRAINT `CatalogVersionPlacement_childKind_childEntityId_childVersio_fkey` FOREIGN KEY (`childKind`, `childEntityId`, `childVersionNumber`) REFERENCES `CatalogContentVersion`(`sourceKind`, `sourceEntityId`, `number`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogVersionPlacement` ADD CONSTRAINT `CatalogPlacement_connection_from_fkey` FOREIGN KEY (`ownerKind`, `ownerEntityId`, `parentVersionNumber`, `fromPlacementId`) REFERENCES `CatalogVersionPlacement`(`ownerKind`, `ownerEntityId`, `parentVersionNumber`, `placementId`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogVersionPlacement` ADD CONSTRAINT `CatalogPlacement_connection_to_fkey` FOREIGN KEY (`ownerKind`, `ownerEntityId`, `parentVersionNumber`, `toPlacementId`) REFERENCES `CatalogVersionPlacement`(`ownerKind`, `ownerEntityId`, `parentVersionNumber`, `placementId`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogPlacementField` ADD CONSTRAINT `CatalogPlacementField_ownerKind_ownerEntityId_parentVersion_fkey` FOREIGN KEY (`ownerKind`, `ownerEntityId`, `parentVersionNumber`, `placementId`, `childKind`, `childEntityId`) REFERENCES `CatalogVersionPlacement`(`ownerKind`, `ownerEntityId`, `parentVersionNumber`, `placementId`, `childKind`, `childEntityId`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogPlacementField` ADD CONSTRAINT `CatalogPlacementField_childKind_childEntityId_adoptedVersio_fkey` FOREIGN KEY (`childKind`, `childEntityId`, `adoptedVersionNumber`) REFERENCES `CatalogContentVersion`(`sourceKind`, `sourceEntityId`, `number`) ON DELETE RESTRICT ON UPDATE RESTRICT;
-- Roles and ownership cannot be forged by crossing parent/child source types.
ALTER TABLE `CatalogPlacementIdentity` ADD CONSTRAINT `CatalogPlacementIdentity_role_check` CHECK (
 (`ownerKind`='ELEMENT' AND `role`='SET_MEMBER') OR
 (`ownerKind`='BLOCK' AND `role` IN ('SET_MEMBER','BLOCK_ELEMENT','CONNECTION_ROUTE')) OR
 (`ownerKind`='JOURNEY' AND `role` IN ('JOURNEY_BLOCK','CONNECTION_ROUTE')));
ALTER TABLE `CatalogVersionPlacement` ADD CONSTRAINT `CatalogPlacement_role_check` CHECK (
 (`role`='SET_MEMBER' AND ((`ownerKind`='ELEMENT' AND `childKind`='ELEMENT') OR (`ownerKind`='BLOCK' AND `childKind`='BLOCK'))) OR
 (`role`='BLOCK_ELEMENT' AND `ownerKind`='BLOCK' AND `childKind`='ELEMENT') OR
 (`role`='JOURNEY_BLOCK' AND `ownerKind`='JOURNEY' AND `childKind`='BLOCK') OR
 (`role`='CONNECTION_ROUTE' AND `ownerKind` IN ('BLOCK','JOURNEY') AND `childKind`='ROUTE'));
ALTER TABLE `CatalogVersionPlacement` ADD CONSTRAINT `CatalogPlacement_bounds_check` CHECK (
 `parentVersionNumber`>0 AND `childVersionNumber`>0 AND `orderIndex`>=0 AND `dayOffset`>=0);
ALTER TABLE `CatalogVersionPlacement` ADD CONSTRAINT `CatalogPlacement_connection_check` CHECK (
 (`role`='CONNECTION_ROUTE' AND `fromPlacementId` IS NOT NULL AND `toPlacementId` IS NOT NULL
 AND `fromPlacementId`<>`toPlacementId` AND `placementId`<>`fromPlacementId` AND `placementId`<>`toPlacementId`)
 OR (`role`<>'CONNECTION_ROUTE' AND `fromPlacementId` IS NULL AND `toPlacementId` IS NULL));
ALTER TABLE `CatalogPlacementField` ADD CONSTRAINT `CatalogPlacementField_value_check` CHECK (
 (`adoptionState`='UNRESOLVED' AND `adoptedVersionNumber` IS NULL AND `sourceFieldPath` IS NULL AND `adoptedValue` IS NULL)
 OR (`adoptionState`='ADOPTED' AND `adoptedVersionNumber`>0 AND `sourceFieldPath` IS NOT NULL AND `adoptedValue` IS NOT NULL));
ALTER TABLE `CatalogPlacementField` ADD CONSTRAINT `CatalogPlacementField_override_check` CHECK (
 (`hasOverride`=0 AND `overrideValue` IS NULL) OR (`hasOverride`=1 AND `overrideValue` IS NOT NULL));
ALTER TABLE `CatalogPlacementField` ADD CONSTRAINT `CatalogPlacementField_key_check`
 CHECK (`fieldKey` IN ('NAME','CUSTOMER_TEXT','DURATION','COST','START_TIME','PARTICIPANTS','RESOURCES'));

CREATE TRIGGER `CatalogPlacementIdentity_no_update` BEFORE UPDATE ON `CatalogPlacementIdentity` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog placement history is immutable';

CREATE TRIGGER `CatalogPlacementIdentity_no_delete` BEFORE DELETE ON `CatalogPlacementIdentity` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog placement history is immutable';

CREATE TRIGGER `CatalogVersionPlacement_no_update` BEFORE UPDATE ON `CatalogVersionPlacement` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog placement history is immutable';

CREATE TRIGGER `CatalogVersionPlacement_no_delete` BEFORE DELETE ON `CatalogVersionPlacement` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog placement history is immutable';

CREATE TRIGGER `CatalogPlacementField_no_update` BEFORE UPDATE ON `CatalogPlacementField` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog placement history is immutable';

CREATE TRIGGER `CatalogPlacementField_no_delete` BEFORE DELETE ON `CatalogPlacementField` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog placement history is immutable';

-- Rows can only be assembled before the new parent version is published.
CREATE TRIGGER `CatalogVersionPlacement_unpublished_insert` BEFORE INSERT ON `CatalogVersionPlacement` FOR EACH ROW
BEGIN
 IF EXISTS (SELECT 1 FROM `CatalogContentSource` s WHERE s.`kind`=NEW.`ownerKind` AND s.`entityId`=NEW.`ownerEntityId`
   AND COALESCE(s.`currentVersionNumber`,0)>=NEW.`parentVersionNumber`)
 OR NOT EXISTS (SELECT 1 FROM `CatalogContentVersion` v WHERE v.`sourceKind`=NEW.`ownerKind` AND v.`sourceEntityId`=NEW.`ownerEntityId`
   AND v.`number`=NEW.`parentVersionNumber` AND v.`schemaVersion`=2)
 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Cannot append placements to a published version';
 END IF;
END;

-- Rows can only be assembled before the new parent version is published.
CREATE TRIGGER `CatalogPlacementField_unpublished_insert` BEFORE INSERT ON `CatalogPlacementField` FOR EACH ROW
BEGIN
 IF EXISTS (SELECT 1 FROM `CatalogContentSource` s WHERE s.`kind`=NEW.`ownerKind` AND s.`entityId`=NEW.`ownerEntityId`
   AND COALESCE(s.`currentVersionNumber`,0)>=NEW.`parentVersionNumber`)
 OR NOT EXISTS (SELECT 1 FROM `CatalogContentVersion` v WHERE v.`sourceKind`=NEW.`ownerKind` AND v.`sourceEntityId`=NEW.`ownerEntityId`
   AND v.`number`=NEW.`parentVersionNumber` AND v.`schemaVersion`=2)
 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Cannot append placements to a published version';
 END IF;
END;

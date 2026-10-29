-- CreateTable
CREATE TABLE `CatalogVersionReference` (
    `ownerKind` ENUM('REGION', 'PLACE', 'ROUTE', 'ELEMENT', 'BLOCK', 'JOURNEY') NOT NULL,
    `ownerEntityId` VARCHAR(191) NOT NULL,
    `ownerVersionNumber` INTEGER NOT NULL,
    `fieldPath` VARCHAR(100) NOT NULL,
    `referenceKind` ENUM('REGION', 'PLACE', 'ROUTE', 'ELEMENT', 'BLOCK', 'JOURNEY') NOT NULL,
    `referenceEntityId` VARCHAR(191) NOT NULL,
    `referenceVersionNumber` INTEGER NOT NULL,

    INDEX `CatalogVersionReference_referenceKind_referenceEntityId_refe_idx`(`referenceKind`, `referenceEntityId`, `referenceVersionNumber`),
    PRIMARY KEY (`ownerKind`, `ownerEntityId`, `ownerVersionNumber`, `fieldPath`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CatalogVersionReference` ADD CONSTRAINT `CatalogVersionReference_ownerKind_ownerEntityId_ownerVersio_fkey` FOREIGN KEY (`ownerKind`, `ownerEntityId`, `ownerVersionNumber`) REFERENCES `CatalogContentVersion`(`sourceKind`, `sourceEntityId`, `number`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogVersionReference` ADD CONSTRAINT `CatalogVersionReference_referenceKind_referenceEntityId_ref_fkey` FOREIGN KEY (`referenceKind`, `referenceEntityId`, `referenceVersionNumber`) REFERENCES `CatalogContentVersion`(`sourceKind`, `sourceEntityId`, `number`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `CatalogVersionReference` ADD CONSTRAINT `CatalogVersionReference_positive_check` CHECK (`ownerVersionNumber`>0 AND `referenceVersionNumber`>0);
CREATE TRIGGER `CatalogVersionReference_no_update` BEFORE UPDATE ON `CatalogVersionReference` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog references are immutable';
CREATE TRIGGER `CatalogVersionReference_no_delete` BEFORE DELETE ON `CatalogVersionReference` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Catalog references are immutable';
CREATE TRIGGER `CatalogVersionReference_unpublished_insert` BEFORE INSERT ON `CatalogVersionReference` FOR EACH ROW
BEGIN
 IF EXISTS (SELECT 1 FROM `CatalogContentSource` s WHERE s.`kind`=NEW.`ownerKind` AND s.`entityId`=NEW.`ownerEntityId` AND COALESCE(s.`currentVersionNumber`,0)>=NEW.`ownerVersionNumber`)
 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Cannot append references to a published version'; END IF;
END;

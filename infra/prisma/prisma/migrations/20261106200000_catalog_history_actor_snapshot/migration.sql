-- AlterTable
ALTER TABLE `CatalogCommandRequest` ADD COLUMN `actorLabel` VARCHAR(120) NULL,
    ADD COLUMN `attemptBasis` JSON NULL;


CREATE TABLE `CatalogWriteState` (
  `key` VARCHAR(32) NOT NULL,
  `value` INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Serialize graph validation, membership ordering, versions and success logs.
INSERT INTO `CatalogWriteState` (`key`, `value`) VALUES ('catalog', 0);

-- Continue after the greatest existing numeric suffix, including gaps.
INSERT INTO `CatalogWriteState` (`key`, `value`) SELECT 'RG', COALESCE(MAX(CAST(SUBSTRING(`code`, 4) AS UNSIGNED)), 0) FROM `CatalogRegion` WHERE `code` REGEXP '^RG-[0-9]+$';
INSERT INTO `CatalogWriteState` (`key`, `value`) SELECT 'PL', COALESCE(MAX(CAST(SUBSTRING(`code`, 4) AS UNSIGNED)), 0) FROM `CatalogPlace` WHERE `code` REGEXP '^PL-[0-9]+$';
INSERT INTO `CatalogWriteState` (`key`, `value`) SELECT 'RT', COALESCE(MAX(CAST(SUBSTRING(`code`, 4) AS UNSIGNED)), 0) FROM `CatalogRoute` WHERE `code` REGEXP '^RT-[0-9]+$';
INSERT INTO `CatalogWriteState` (`key`, `value`) SELECT 'EL', COALESCE(MAX(CAST(SUBSTRING(`code`, 4) AS UNSIGNED)), 0) FROM `CatalogElement` WHERE `code` REGEXP '^EL-[0-9]+$';
INSERT INTO `CatalogWriteState` (`key`, `value`) SELECT 'ES', COALESCE(MAX(CAST(SUBSTRING(`code`, 4) AS UNSIGNED)), 0) FROM `CatalogElement` WHERE `code` REGEXP '^ES-[0-9]+$';
INSERT INTO `CatalogWriteState` (`key`, `value`) SELECT 'BL', COALESCE(MAX(CAST(SUBSTRING(`code`, 4) AS UNSIGNED)), 0) FROM `CatalogBlock` WHERE `code` REGEXP '^BL-[0-9]+$';
INSERT INTO `CatalogWriteState` (`key`, `value`) SELECT 'JT', COALESCE(MAX(CAST(SUBSTRING(`code`, 4) AS UNSIGNED)), 0) FROM `CatalogJourney` WHERE `code` REGEXP '^JT-[0-9]+$';

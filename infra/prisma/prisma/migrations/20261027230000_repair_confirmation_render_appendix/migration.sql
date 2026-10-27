-- A historical partial deployment already added this column on some databases.
-- Preserve a compatible existing column and its data; add it on clean replays.
-- An existing incompatible column deliberately causes duplicate-column failure
-- rather than silently accepting or destructively converting its definition.
SET @appendix_compatible = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'ConfirmationDocument'
    AND COLUMN_NAME = 'renderAppendixData'
    AND DATA_TYPE = 'json' AND IS_NULLABLE = 'YES'
    AND COLUMN_DEFAULT IS NULL AND EXTRA = ''
);
SET @appendix_sql = IF(
  @appendix_compatible = 1,
  'SELECT 1',
  'ALTER TABLE `ConfirmationDocument` ADD COLUMN `renderAppendixData` JSON NULL'
);
PREPARE appendix_repair FROM @appendix_sql;
EXECUTE appendix_repair;
DEALLOCATE PREPARE appendix_repair;

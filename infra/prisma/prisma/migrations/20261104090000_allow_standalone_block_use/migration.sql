-- P07.3: a block use may bind actual members without a journey/template wrapper.
-- Keep immutable revision identity and all existing foreign keys/triggers intact.
ALTER TABLE `CatalogRootUse` DROP CHECK `CatalogRootUse_kind_check`;
ALTER TABLE `CatalogRootUse` ADD CONSTRAINT `CatalogRootUse_kind_check`
  CHECK (`sourceKind` IN ('JOURNEY','BLOCK') AND (`currentRevisionNumber` IS NULL OR `currentRevisionNumber`>0));
ALTER TABLE `CatalogUseRevision` DROP CHECK `CatalogUseRevision_number_check`;
ALTER TABLE `CatalogUseRevision` ADD CONSTRAINT `CatalogUseRevision_number_check`
  CHECK (`number`>0 AND `baseVersionNumber`>0 AND `sourceKind` IN ('JOURNEY','BLOCK'));

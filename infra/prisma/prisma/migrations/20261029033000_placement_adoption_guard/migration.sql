-- MySQL CHECK accepts UNKNOWN, so nullable reference numbers need an explicit null guard.
-- Keep the earlier applied migration immutable and strengthen the constraint separately.
ALTER TABLE `CatalogPlacementField` DROP CHECK `CatalogPlacementField_value_check`;
ALTER TABLE `CatalogPlacementField` ADD CONSTRAINT `CatalogPlacementField_value_check` CHECK (
 (`adoptionState`='UNRESOLVED' AND `adoptedVersionNumber` IS NULL AND `sourceFieldPath` IS NULL AND `adoptedValue` IS NULL)
 OR (`adoptionState`='ADOPTED' AND `adoptedVersionNumber` IS NOT NULL AND `adoptedVersionNumber`>0
 AND `sourceFieldPath` IS NOT NULL AND `adoptedValue` IS NOT NULL));

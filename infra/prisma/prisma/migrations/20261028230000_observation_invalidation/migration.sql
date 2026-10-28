ALTER TABLE `CatalogRouteObservation`
  ADD COLUMN `invalidatedAt` DATETIME(3) NULL,
  ADD COLUMN `invalidationReason` VARCHAR(100) NULL;

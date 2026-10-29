-- CreateTable
CREATE TABLE `CatalogTelemetryPolicy` (
    `version` INTEGER NOT NULL,
    `status` VARCHAR(24) NOT NULL,
    `content` JSON NOT NULL,
    `contentHash` CHAR(64) NOT NULL,
    `employeeId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`version`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogTelemetryOccurrence` (
    `id` VARCHAR(191) NOT NULL,
    `physicalKey` CHAR(64) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `context` JSON NOT NULL,
    `latestEvidence` INTEGER NOT NULL DEFAULT 0,
    `latestDecision` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CatalogTelemetryOccurrence_physicalKey_key`(`physicalKey`),
    INDEX `CatalogTelemetryOccurrence_projectId_idx`(`projectId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogTelemetryIdentity` (
    `source` VARCHAR(80) NOT NULL,
    `eventId` VARCHAR(191) NOT NULL,
    `occurrenceId` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`source`, `eventId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogTelemetryEvidence` (
    `occurrenceId` VARCHAR(191) NOT NULL,
    `generation` INTEGER NOT NULL,
    `content` JSON NOT NULL,
    `contentHash` CHAR(64) NOT NULL,
    `collectedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`occurrenceId`, `generation`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogTelemetryDecision` (
    `occurrenceId` VARCHAR(191) NOT NULL,
    `number` INTEGER NOT NULL,
    `evidenceGeneration` INTEGER NOT NULL,
    `policyVersion` INTEGER NOT NULL,
    `content` JSON NOT NULL,
    `contentHash` CHAR(64) NOT NULL,
    `employeeId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`occurrenceId`, `number`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogTelemetrySegment` (
    `id` VARCHAR(191) NOT NULL,
    `pairKey` CHAR(64) NOT NULL,
    `fromOccurrenceId` VARCHAR(191) NOT NULL,
    `toOccurrenceId` VARCHAR(191) NOT NULL,
    `latestRevision` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `CatalogTelemetrySegment_pairKey_key`(`pairKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogTelemetrySegmentVersion` (
    `segmentId` VARCHAR(191) NOT NULL,
    `number` INTEGER NOT NULL,
    `content` JSON NOT NULL,
    `contentHash` CHAR(64) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`segmentId`, `number`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CatalogTelemetryPolicy` ADD CONSTRAINT `CatalogTelemetryPolicy_employeeId_fkey` FOREIGN KEY (`employeeId`) REFERENCES `Employee`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogTelemetryIdentity` ADD CONSTRAINT `CatalogTelemetryIdentity_occurrenceId_fkey` FOREIGN KEY (`occurrenceId`) REFERENCES `CatalogTelemetryOccurrence`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogTelemetryEvidence` ADD CONSTRAINT `CatalogTelemetryEvidence_occurrenceId_fkey` FOREIGN KEY (`occurrenceId`) REFERENCES `CatalogTelemetryOccurrence`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogTelemetryDecision` ADD CONSTRAINT `CatalogTelemetryDecision_occurrenceId_fkey` FOREIGN KEY (`occurrenceId`) REFERENCES `CatalogTelemetryOccurrence`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogTelemetryDecision` ADD CONSTRAINT `CatalogTelemetryDecision_occurrenceId_evidenceGeneration_fkey` FOREIGN KEY (`occurrenceId`, `evidenceGeneration`) REFERENCES `CatalogTelemetryEvidence`(`occurrenceId`, `generation`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogTelemetryDecision` ADD CONSTRAINT `CatalogTelemetryDecision_policyVersion_fkey` FOREIGN KEY (`policyVersion`) REFERENCES `CatalogTelemetryPolicy`(`version`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogTelemetryDecision` ADD CONSTRAINT `CatalogTelemetryDecision_employeeId_fkey` FOREIGN KEY (`employeeId`) REFERENCES `Employee`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogTelemetrySegment` ADD CONSTRAINT `CatalogTelemetrySegment_fromOccurrenceId_fkey` FOREIGN KEY (`fromOccurrenceId`) REFERENCES `CatalogTelemetryOccurrence`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogTelemetrySegment` ADD CONSTRAINT `CatalogTelemetrySegment_toOccurrenceId_fkey` FOREIGN KEY (`toOccurrenceId`) REFERENCES `CatalogTelemetryOccurrence`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CatalogTelemetrySegmentVersion` ADD CONSTRAINT `CatalogTelemetrySegmentVersion_segmentId_fkey` FOREIGN KEY (`segmentId`) REFERENCES `CatalogTelemetrySegment`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;


CREATE TRIGGER `CatalogTelemetryPolicy_no_update` BEFORE UPDATE ON `CatalogTelemetryPolicy` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Telemetry history is immutable';

CREATE TRIGGER `CatalogTelemetryPolicy_no_delete` BEFORE DELETE ON `CatalogTelemetryPolicy` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Telemetry history is immutable';

CREATE TRIGGER `CatalogTelemetryIdentity_no_update` BEFORE UPDATE ON `CatalogTelemetryIdentity` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Telemetry history is immutable';

CREATE TRIGGER `CatalogTelemetryIdentity_no_delete` BEFORE DELETE ON `CatalogTelemetryIdentity` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Telemetry history is immutable';

CREATE TRIGGER `CatalogTelemetryEvidence_no_update` BEFORE UPDATE ON `CatalogTelemetryEvidence` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Telemetry history is immutable';

CREATE TRIGGER `CatalogTelemetryEvidence_no_delete` BEFORE DELETE ON `CatalogTelemetryEvidence` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Telemetry history is immutable';

CREATE TRIGGER `CatalogTelemetryDecision_no_update` BEFORE UPDATE ON `CatalogTelemetryDecision` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Telemetry history is immutable';

CREATE TRIGGER `CatalogTelemetryDecision_no_delete` BEFORE DELETE ON `CatalogTelemetryDecision` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Telemetry history is immutable';

CREATE TRIGGER `CatalogTelemetrySegmentVersion_no_update` BEFORE UPDATE ON `CatalogTelemetrySegmentVersion` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Telemetry history is immutable';

CREATE TRIGGER `CatalogTelemetrySegmentVersion_no_delete` BEFORE DELETE ON `CatalogTelemetrySegmentVersion` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Telemetry history is immutable';

ALTER TABLE CatalogTelemetryPolicy ADD CONSTRAINT TelemetryPolicy_valid CHECK (version>0 AND status IN ('DRAFT','APPROVED'));
ALTER TABLE CatalogTelemetryOccurrence ADD CONSTRAINT TelemetryOccurrence_heads CHECK (latestEvidence>=0 AND latestDecision>=0);
ALTER TABLE CatalogTelemetryEvidence ADD CONSTRAINT TelemetryEvidence_positive CHECK (generation>0);
ALTER TABLE CatalogTelemetryDecision ADD CONSTRAINT TelemetryDecision_positive CHECK (number>0 AND evidenceGeneration>0 AND policyVersion>0);
ALTER TABLE CatalogTelemetrySegmentVersion ADD CONSTRAINT TelemetrySegment_positive CHECK (number>0);
CREATE TRIGGER TelemetryEvidence_sealed BEFORE INSERT ON CatalogTelemetryEvidence FOR EACH ROW
BEGIN IF EXISTS(SELECT 1 FROM CatalogTelemetryOccurrence o WHERE o.id=NEW.occurrenceId AND o.latestEvidence>=NEW.generation) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Cannot append published telemetry evidence'; END IF; END;
CREATE TRIGGER TelemetryDecision_sealed BEFORE INSERT ON CatalogTelemetryDecision FOR EACH ROW
BEGIN IF EXISTS(SELECT 1 FROM CatalogTelemetryOccurrence o WHERE o.id=NEW.occurrenceId AND o.latestDecision>=NEW.number) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Cannot append published telemetry decision'; END IF; END;
CREATE TRIGGER TelemetrySegment_sealed BEFORE INSERT ON CatalogTelemetrySegmentVersion FOR EACH ROW
BEGIN IF EXISTS(SELECT 1 FROM CatalogTelemetrySegment o WHERE o.id=NEW.segmentId AND o.latestRevision>=NEW.number) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Cannot append published telemetry segment'; END IF; END;

-- Materialize the composite lookup index already declared by the Prisma model.
-- Keep compatible existing indexes; fail on a same-name incompatible definition.
SET @pricing_index_compatible = (
  SELECT COUNT(*) = 4
    AND MIN(NON_UNIQUE) = 1
    AND MIN(INDEX_TYPE = 'BTREE' AND IS_VISIBLE = 'YES' AND SUB_PART IS NULL AND COLLATION = 'A') = 1
    AND GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX SEPARATOR ',') = 'policyId,ruleType,isEnabled,sortOrder'
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'PricingRule'
    AND INDEX_NAME = 'PricingRule_policyId_ruleType_isEnabled_sortOrder_idx'
);
SET @pricing_index_sql = IF(
  COALESCE(@pricing_index_compatible, 0) = 1,
  'SELECT 1',
  'CREATE INDEX `PricingRule_policyId_ruleType_isEnabled_sortOrder_idx` ON `PricingRule` (`policyId`, `ruleType`, `isEnabled`, `sortOrder`)'
);
PREPARE pricing_index_repair FROM @pricing_index_sql;
EXECUTE pricing_index_repair;
DEALLOCATE PREPARE pricing_index_repair;

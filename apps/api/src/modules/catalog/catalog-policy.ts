import type { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { DomainError } from '../../lib/errors';
export const catalogPolicySchema = z.object({
  maxPlacements: z.number().int().min(1).max(200), maxBatchRows: z.number().int().min(1).max(100),
  maxReadNodes: z.number().int().min(1).max(1000), maxDepth: z.number().int().min(1).max(32),
  previewTtlSeconds: z.number().int().min(30).max(3600), leaseSeconds: z.number().int().min(10).max(300),
}).strict();
export async function catalogPolicy(db: PrismaClient | Prisma.TransactionClient) {
  const row = await db.catalogPolicy.findUnique({ where: { key: 'runtime' } });
  if (!row) throw new DomainError('CONFIGURATION_ERROR', '카탈로그 실행 정책이 없습니다.');
  const parsed = catalogPolicySchema.safeParse(row.value);
  if (!parsed.success) throw new DomainError('CONFIGURATION_ERROR', '카탈로그 실행 정책이 올바르지 않습니다.');
  return { revision: row.revision, ...parsed.data };
}

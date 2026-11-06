import type { EmployeeRole } from '@prisma/client';
export type CatalogActor = { employeeId: string } | { system: 'catalog-migration' | 'catalog-followup' };
export interface CatalogResolvedActor { label?: string; key: string; employeeId: string | null; systemActor: string | null; role: EmployeeRole | 'SYSTEM'; }
export interface CatalogExecuteInput { requestId: string; operation: string; payload: Record<string, unknown>; previewId?: string | null; retryOfId?: string | null; condition?: { usageStatus: 'ACTIVE' | 'INACTIVE' } | null; }

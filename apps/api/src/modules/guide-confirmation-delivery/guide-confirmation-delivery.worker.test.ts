import { afterEach, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
const calls = vi.hoisted(() => ({ confirmation: vi.fn().mockResolvedValue(undefined), note: vi.fn().mockResolvedValue(undefined) }));
vi.mock('./guide-confirmation-delivery.service', () => ({ GuideConfirmationDeliveryService: class { processPendingBatch = calls.confirmation; } }));
vi.mock('../guide-trip-note-delivery/guide-trip-note-delivery.service', () => ({ GuideTripNoteDeliveryService: class { processPendingBatch = calls.note; } }));
import { startGuideConfirmationDeliveryWorker, stopGuideConfirmationDeliveryWorker } from './guide-confirmation-delivery.worker';
afterEach(() => { stopGuideConfirmationDeliveryWorker(); vi.useRealTimers(); vi.unstubAllEnvs(); vi.clearAllMocks(); });
it('does not process either outbox in validation mode, including scheduled ticks', async () => {
  vi.useFakeTimers(); vi.stubEnv('API_VALIDATION_MODE', '1');
  startGuideConfirmationDeliveryWorker({} as PrismaClient);
  await vi.advanceTimersByTimeAsync(61000);
  expect(calls.confirmation).not.toHaveBeenCalled(); expect(calls.note).not.toHaveBeenCalled();
});
it('preserves normal immediate and periodic processing outside validation mode', async () => {
  vi.useFakeTimers(); vi.stubEnv('API_VALIDATION_MODE', undefined);
  startGuideConfirmationDeliveryWorker({} as PrismaClient);
  await vi.advanceTimersByTimeAsync(31000);
  expect(calls.confirmation).toHaveBeenCalledTimes(2); expect(calls.note).toHaveBeenCalledTimes(2);
});

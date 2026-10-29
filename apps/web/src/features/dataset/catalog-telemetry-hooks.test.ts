import { describe, it, expect } from 'vitest';
import { telemetryInstant, telemetryOptionalNumber } from './catalog-telemetry-hooks';
describe('GPS input clocks and unknown numeric values', () => {
    it('requires an explicit clock offset and preserves epoch zero', () => { expect(telemetryInstant('1970-01-01T00:00:00Z')).toBe(0); expect(telemetryInstant('1970-01-01T09:00:00+09:00')).toBe(0); expect(telemetryInstant('')).toBeNull(); expect(() => telemetryInstant('2026-10-29T10:00')).toThrow(); });
    it('keeps missing values distinct from actual zero', () => { expect(telemetryOptionalNumber('')).toBeNull(); expect(telemetryOptionalNumber('0')).toBe(0); expect(() => telemetryOptionalNumber('-1')).toThrow(); expect(() => telemetryOptionalNumber('abc')).toThrow(); });
});

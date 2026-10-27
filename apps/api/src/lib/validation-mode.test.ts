import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { assertValidationEnvironment } from './validation-mode';

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); vi.resetModules(); });
function valid() {
  vi.stubEnv('API_VALIDATION_MODE', '1'); vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('DATABASE_URL', 'mysql://validation:synthetic@restore-mysql:3306/leaders_validation');
}
describe('validation isolation', () => {
  it('rejects production targets and external credentials', () => {
    valid(); expect(() => assertValidationEnvironment()).not.toThrow();
    vi.stubEnv('DATABASE_URL', 'mysql://validation:synthetic@production.invalid:3306/leaders_validation');
    expect(() => assertValidationEnvironment()).toThrow('isolated restore');
    valid(); vi.stubEnv('AWS_ACCESS_KEY_ID', 'synthetic');
    expect(() => assertValidationEnvironment()).toThrow('External service');
  });
  it('rejects production mode and misspelled validation flags', () => {
    valid(); vi.stubEnv('NODE_ENV', 'production');
    expect(() => assertValidationEnvironment()).toThrow('NODE_ENV=test');
    vi.stubEnv('API_VALIDATION_MODE', 'true');
    expect(() => assertValidationEnvironment()).toThrow('must be 1');
  });
  it('skips root env files only in validation mode', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'p00-env-'));
    try {
      writeFileSync(path.join(dir, 'pnpm-workspace.yaml'), 'packages: []');
      writeFileSync(path.join(dir, '.env'), 'DATABASE_URL=must-not-load\nSUPABASE_SECRET_KEY=must-not-load');
      vi.spyOn(process, 'cwd').mockReturnValue(dir);
      valid(); const { loadWorkspaceEnv } = await import('./load-workspace-env');
      loadWorkspaceEnv(); expect(process.env.DATABASE_URL).toContain('restore-mysql');
      expect(process.env.SUPABASE_SECRET_KEY).not.toBe('must-not-load');
    } finally { rmSync(dir, { recursive: true }); }
  });
});

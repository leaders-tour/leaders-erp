/** Opt-in mode for the isolated local restore harness, never a production setting. */
export function isValidationMode(): boolean {
  const value = process.env.API_VALIDATION_MODE;
  if (value === undefined) return false;
  if (value !== '1') throw new Error('API_VALIDATION_MODE must be 1 or unset');
  return true;
}

export function assertValidationEnvironment(): void {
  if (!isValidationMode()) return;
  if (process.env.NODE_ENV !== 'test') throw new Error('Validation API requires NODE_ENV=test');
  const url = new URL(process.env.DATABASE_URL ?? '');
  if (url.protocol !== 'mysql:' || url.hostname !== 'restore-mysql' || url.port !== '3306' ||
      url.pathname !== '/leaders_validation' || url.username !== 'validation' || !url.password || url.search) {
    throw new Error('Validation API requires the isolated restore database');
  }
  if (Object.keys(process.env).some(key => /^(AWS_|S3_|SUPABASE_|GOOGLE_|OPENAI_)/.test(key) && process.env[key])) {
    throw new Error('External service configuration is forbidden in validation mode');
  }
}

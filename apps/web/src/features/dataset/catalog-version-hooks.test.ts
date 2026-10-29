import {TELEMETRY_WORKSPACE,TELEMETRY_PREVIEW,TELEMETRY_IMPORT_PREVIEW,TELEMETRY_HISTORY,TELEMETRY_ESTIMATE} from './catalog-telemetry-hooks';
import {PLACE_WORKSPACE,PARENT_PLACE_PREVIEW,ACCOMMODATION_EVIDENCE} from './place-workspace-hooks';
import {SOURCE_INDEX,PREPARE_COMMAND,EXECUTE_COMMAND,RUN_JOB,GET_ROOT_USE,GET_JOB,MIGRATION_REVIEW} from './catalog-workspace-hooks';
import { CATALOG_PINNED_VERSION, SAVE_SOURCE_CONTENT, ADOPT_PLACEMENT_LATEST } from './catalog-pinned-hooks';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSchema, validate } from 'graphql';
import { describe, expect, it } from 'vitest';
import { CATALOG_VERSION_PLACEMENTS, SAVE_VERSION_PLACEMENTS } from './catalog-placement-hooks';
import { CATALOG_CONTENT_SOURCE, CATALOG_CONTENT_VERSION, CAPTURE_VERSION, UPDATE_LIFECYCLE } from './catalog-version-hooks';

const schemaDir = fileURLToPath(new URL('../../../../api/src/schema/', import.meta.url));
const schema = buildSchema(fs.readdirSync(schemaDir).filter(name => name.endsWith('.graphql'))
  .map(name => fs.readFileSync(path.join(schemaDir, name), 'utf8')).join('\n'));

describe('immutable source client/API contract', () => {
  for (const [name, document] of Object.entries({ TELEMETRY_WORKSPACE,TELEMETRY_PREVIEW,TELEMETRY_IMPORT_PREVIEW,TELEMETRY_HISTORY,TELEMETRY_ESTIMATE,PLACE_WORKSPACE,PARENT_PLACE_PREVIEW,ACCOMMODATION_EVIDENCE,SOURCE_INDEX,PREPARE_COMMAND,EXECUTE_COMMAND,RUN_JOB,GET_ROOT_USE,GET_JOB,MIGRATION_REVIEW, CATALOG_CONTENT_SOURCE, CATALOG_CONTENT_VERSION, CAPTURE_VERSION, UPDATE_LIFECYCLE, CATALOG_VERSION_PLACEMENTS, SAVE_VERSION_PLACEMENTS, CATALOG_PINNED_VERSION, SAVE_SOURCE_CONTENT, ADOPT_PLACEMENT_LATEST })) {
    it(`${name} matches the complete local API schema`, () => {
      expect(validate(schema, document).map(error => error.message)).toEqual([]);
    });
  }
});

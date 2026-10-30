import fs from 'node:fs';
import path from 'node:path';
// Reopen the existing isolated preview without rerunning fixtures or discarding user edits.
import { db } from './p02-test-client.mjs';
import { verifyP04Browser } from './verify-p04-browser.mjs';
if (process.env.P04_SCREEN_PREVIEW !== 'enabled' || process.env.P02_TEST_DATABASE !== 'leaders_validation_p04_preview') throw Error('Dedicated preview database required');
try {
    const employee = await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN'}});
    const file=path.resolve(import.meta.dirname,'../../tmp/artifacts/validation-db/p04-preview-source-selection.json');
    const selected=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null;
    const visit = await db.catalogTelemetryOccurrence.findFirstOrThrow({where:selected?{id:selected.visitId,projectId:selected.projectId}:{projectId:'ui-project'}});
    await verifyP04Browser(db,employee,visit.id,{a:visit.id,...(selected?{projectId:selected.projectId}:{})},{preview:true});
} finally { await db.$disconnect(); }

// Reopen the existing isolated preview without rerunning fixtures or discarding user edits.
import { db } from './p02-test-client.mjs';
import { verifyP04Browser } from './verify-p04-browser.mjs';
if (process.env.P04_SCREEN_PREVIEW !== 'enabled' || process.env.P02_TEST_DATABASE !== 'leaders_validation_p04_preview') throw Error('Dedicated preview database required');
try {
    const employee = await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN'}});
    const visit = await db.catalogTelemetryOccurrence.findFirstOrThrow({where:{projectId:'ui-project'}});
    await verifyP04Browser(db,employee,visit.id,{a:visit.id},{preview:true});
} finally { await db.$disconnect(); }

// Import the already read private snapshot into the fixed local preview only. No upstream client.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { db } from './p02-test-client.mjs';
import { CatalogCommandService } from '../../apps/api/src/modules/catalog/catalog-command.service';
import { CatalogTelemetryService } from '../../apps/api/src/modules/catalog/catalog-telemetry.service';
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Dedicated preview DB only');
const dir=path.resolve(import.meta.dirname,'../../tmp/artifacts/validation-db');
try {
    const input=JSON.parse(fs.readFileSync(path.join(dir,'p04-recent-source.json'),'utf8'));
    if(!Array.isArray(input.snapshots)||!input.snapshots.length||input.snapshots.length>20)throw Error('Bounded snapshot required');
    const employee=await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN'}}),bus=new CatalogCommandService(db,{employeeId:employee.id}),service=new CatalogTelemetryService(db),actor=await bus.resolvedActor();
    const context={rootUseId:null,rootRevision:null,memberScope:null,resourceScope:null,vehicle:null,variant:null,grouping:'SOURCE_EVENT',primary:null};
    let changed=0;
    for(const source of input.snapshots){const preview=await service.importPreview({source,context},actor);const payload={...preview.request,reason:'Supabase 실제 원천의 로컬 화면 검수용 가져오기'};const prepared=await bus.preview('GPS_IMPORT',payload);const receipt=await bus.execute({requestId:randomUUID(),operation:'GPS_IMPORT',payload,previewId:prepared.id});if(receipt.status==='FAILED')throw Error('Local source import failed');changed+=Number(receipt.status==='SUCCEEDED');}
    const rows=await db.catalogTelemetryOccurrence.findMany({where:{projectId:input.scope.projectId},orderBy:{id:'asc'}});
    const file=path.join(dir,'p04-preview-source-selection.json');fs.writeFileSync(file,JSON.stringify({projectId:input.scope.projectId,visitId:rows[0]?.id,scope:input.scope}),{mode:0o600});fs.chmodSync(file,0o600);
    console.log(JSON.stringify({localOnly:true,sourceVisits:input.snapshots.length,storedVisits:rows.length,changedImports:changed,decisionsUnchanged:rows.every((r:any)=>r.latestDecision===0)}));
}finally{await db.$disconnect();}

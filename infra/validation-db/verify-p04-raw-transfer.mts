import assert from 'node:assert/strict';
import {previewRawTransfer}from'../../apps/api/src/modules/catalog/catalog-raw-transfer';
export async function verifyP04RawTransfer(db:any,run:any,service:any,actor:any,event:any,context:any,minute:any){
 const imported=await run('GPS_IMPORT',{rows:[['raw-a',0,3],['raw-b',10,13],['raw-c',20,23]].map(([id,start,end])=>({projectId:'raw-transfer-test',context,groupKey:null,expectedGeneration:0,event:{...event(id,start,end,0),source:'leadersteps.place_visits'}}))});
 const ids=imported.result.rows.map((r:any)=>r.id);const before=[await db.catalogTelemetryDecision.count(),await db.catalogTelemetrySegment.count(),await db.catalogCommandRequest.count()];
 let calls=0;const read=async(scope:any)=>{calls++;assert.equal(scope.from,minute(3));assert.equal(scope.to,minute(10));return [4,8].map(t=>({client_id:'raw-source-'+t,project_id:'raw-transfer-test',user_id:'synthetic-guide',timestamp:minute(t),lat:0,lng:.001,accuracy:5}));};
 const preview=await previewRawTransfer(db,actor,{fromOccurrenceId:ids[0],toOccurrenceId:ids[1]},read);assert.equal(preview.elapsedMinutes,7);assert.equal(preview.adopted,false);assert.equal(preview.points.length,2);assert.equal(preview.points[0].deviceId,null);
 await assert.rejects(previewRawTransfer(db,actor,{fromOccurrenceId:ids[0],toOccurrenceId:ids[2]},read),(e:any)=>e.code==='VALIDATION_FAILED');assert.equal(calls,1,'skip rejection happens before a source read');
 await assert.rejects(previewRawTransfer(db,actor,{fromOccurrenceId:ids[1],toOccurrenceId:ids[0]},read),(e:any)=>e.code==='VALIDATION_FAILED');
 assert.deepEqual([await db.catalogTelemetryDecision.count(),await db.catalogTelemetrySegment.count(),await db.catalogCommandRequest.count()],before,'raw preview never creates decisions, observations or commands');
 console.log('PASS raw transfer: actual adjacent source context only; bounded timestamps; no device fabrication; read-only; skipped/reversed visits rejected before upstream read');
}

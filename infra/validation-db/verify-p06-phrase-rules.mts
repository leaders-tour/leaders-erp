import assert from 'node:assert/strict';import fs from 'node:fs';import {randomUUID} from 'node:crypto';
import {examplePhraseRules,testPhraseRules,emptyPhraseRules} from '../../packages/validation/src/catalog-phrase-rules';
import {db} from './p02-test-client.mjs';
import {CatalogCommandService} from '../../apps/api/src/modules/catalog/catalog-command.service';
import {CatalogPinnedService,pinnedPlacementInput} from '../../apps/api/src/modules/catalog/catalog-pinned.service';
import {calculateSet,effectiveSetApplications} from '../../packages/validation/src/catalog-set-values';
import {newCatalogSetDefinition} from '../../packages/validation/src/catalog-set';
import {catalogDisplaySchema,displayLeaves,initialDisplay,regroupDisplay,setDisplayVisibility,displayPreview,displayIssues,displayContentBasis,separateMissingDisplay} from '../../packages/validation/src/catalog-display';
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Fixed local preview required');
try{
 const baseline={sources:await db.catalogContentSource.findMany({orderBy:[{kind:'asc'},{entityId:'asc'}]}),versions:await db.catalogContentVersion.findMany({orderBy:{id:'asc'}}),uses:await db.catalogRootUse.findMany({include:{revisions:{include:{executions:true},orderBy:{number:'asc'}}},orderBy:{id:'asc'}}),gps:await db.catalogTelemetryOccurrence.findMany({orderBy:{id:'asc'}}),hotels:await db.accommodation.findMany({include:{options:true},orderBy:{id:'asc'}}),trips:await db.confirmedTrip.count(),docs:await db.confirmationDocument.count()};
 const actor=await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN'}}),commands=new CatalogCommandService(db,{employeeId:actor.id});
 const run=(operation:string,payload:any,requestId=randomUUID())=>commands.execute({operation,payload:{reason:'P06.4 로컬 고객 표시 검증',...payload},requestId});
 const head=(id:string)=>db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'ELEMENT',entityId:id}},include:{currentVersion:true}});
 async function active(id:string,approved=false){for(const patch of [{draftCompleteness:'READY'},{usageStatus:'ACTIVE'},...(approved?[{temporaryApproval:'TEMPORARILY_APPROVED'}]:[])]){const r=await run('LIFECYCLE',{kind:'ELEMENT',entityId:id,expectedRevision:(await head(id)).revision,...patch});assert.ok(['SUCCEEDED','UNCHANGED'].includes(r.status),r.errorMessage??r.status);}}
 async function leaf(name:string,phrase:string,type:string,action:string,minutes:number){const fields={startLocation:{mode:'DEFERRED'},endLocation:{mode:'SAME_START'},duration:{mode:'FIXED',unit:'MIN',amount:minutes},countryRule:'DEFERRED',timezoneRule:'DEFERRED',provision:'PROVIDED',customerCharge:'INCLUDED',costMode:'DEFERRED',...(type==='MEAL'?{mealStyle:'LOCAL',mealExecution:'INDEPENDENT'}:{locationShape:'FIXED',sessionMode:'SINGLE'})};const r=await run('ELEMENT_SAVE',{kind:'ELEMENT',entityId:null,expectedVersionNumber:null,values:{name,customerText:phrase,defaultPlaceId:null,definition:{schemaVersion:1,type,action,participation:'INHERIT',note:'합성 표시 검증',fields}}});assert.equal(r.status,'SUCCEEDED',r.errorMessage??'');const id=(r.result as any).entityId;await active(id);return head(id);}
 const camel=await leaf('[로컬 P06.4] 미니사막 낙타 체험','낙타 체험','EXPERIENCE','CAMEL',60),atv=await leaf('[로컬 P06.4] 미니사막 ATV 체험','ATV 체험','EXPERIENCE','ATV',60),sand=await leaf('[로컬 P06.4] 미니사막 모래썰매','모래썰매','EXPERIENCE','SAND_SLIDE',30),lunch=await leaf('[로컬 P06.4] 점심식사','점심식사','MEAL','LUNCH',60);
 const item=(key:string,h:any)=>({clientKey:key,placementId:null,role:'SET_MEMBER',childKind:'ELEMENT',childEntityId:h.entityId,childVersionNumber:h.currentVersionNumber,dayOffset:0,fromKey:null,toKey:null,fields:[]});
 async function set(name:string,customerText:string,placements:any[],definition:any=newCatalogSetDefinition()){const r=await run('ELEMENT_SET_APPLY',{kind:'ELEMENT',entityId:null,expectedVersionNumber:null,name,customerText,definition,placements});assert.equal(r.status,'SUCCEEDED',r.errorMessage??'');return head((r.result as any).entityId);}
 const inner=await set('[로컬 P06.4] 미니사막 투어','미니사막 투어',[item('camel',camel),item('atv',atv),item('sand',sand)]);await active(inner.entityId);const readyInner=await head(inner.entityId);
 const parent=await set('[로컬 P06.4] 미니사막 투어 + 점심','미니사막 투어 및 점심식사',[item('tour',readyInner),item('lunch',lunch)],{...newCatalogSetDefinition(),applications:{'["lunch"]':{duration:45,cost:{amount:30000,currency:'MNT'}}}});const id=parent.entityId;await active(id,true);
 const oldParent=await head(id),oldContent=oldParent.currentVersion!.content as any;
 const tree=await new CatalogPinnedService(db).resolve('ELEMENT',id,oldParent.currentVersionNumber!);
 const leaves=displayLeaves(tree.nodes.map(n=>({path:n.placementPath,content:n.content,fields:n.fields,entityId:n.entityId,version:n.versionNumber})));
 let display=initialDisplay(leaves,oldParent.currentVersionNumber!);display=regroupDisplay(display,leaves,leaves.slice(0,3).map(l=>l.path),'experience').display;
 display.groups[0]!.title='미니사막 체험';
 let r=await run('CUSTOMER_DISPLAY_SAVE',{kind:'ELEMENT',entityId:id,expectedVersionNumber:(await head(id)).currentVersionNumber,display});assert.equal(r.status,'SUCCEEDED',r.errorMessage??'');
 const before=await head(id),rules=examplePhraseRules(),context={relation:'AFTER',participants:'SAME',destination:'테를지',meal:'점심',arrival:720,start:750,end:810};
 const versionCount=await db.catalogContentVersion.count();assert.equal(testPhraseRules(rules,context,'점심식사').candidate,'테를지 도착 후 점심식사');assert.equal(await db.catalogContentVersion.count(),versionCount);
 const payload={kind:'ELEMENT',entityId:id,expectedVersionNumber:before.currentVersionNumber,rules,defaultText:oldContent.customerText};
 const plan=await commands.preview('PHRASE_RULES_SAVE',{reason:'P06.4 조건 저장 미리보기',...payload});assert.ok(plan.id);assert.equal(await db.catalogContentVersion.count(),versionCount);
 const request=randomUUID();r=await run('PHRASE_RULES_SAVE',payload,request);assert.equal(r.status,'SUCCEEDED',r.errorMessage??'');assert.equal((await run('PHRASE_RULES_SAVE',payload,request)).id,r.id);
 const after=await head(id),afterContent=after.currentVersion!.content as any;
 assert.deepEqual(afterContent.customerDisplay,(before.currentVersion!.content as any).customerDisplay);
 const strip=(c:any)=>{const v={...c};delete v.phraseRules;return v;};assert.deepEqual(strip(afterContent),before.currentVersion!.content);
 assert.equal(after.draftCompleteness,before.draftCompleteness);assert.equal(after.temporaryApproval,before.temporaryApproval);assert.equal(after.usageStatus,before.usageStatus);
 assert.equal((await run('PHRASE_RULES_SAVE',payload)).status,'FAILED');
 assert.equal((await run('PHRASE_RULES_SAVE',{...payload,expectedVersionNumber:after.currentVersionNumber})).status,'UNCHANGED');
 const foreign=examplePhraseRules();foreign.rules[0]!.scope='foreign-group';assert.equal((await run('PHRASE_RULES_SAVE',{...payload,rules:foreign,expectedVersionNumber:after.currentVersionNumber})).status,'FAILED');
 const invalid=examplePhraseRules();invalid.rules[0]!.template='{{cost}}';assert.equal((await run('PHRASE_RULES_SAVE',{...payload,rules:invalid,expectedVersionNumber:after.currentVersionNumber})).status,'FAILED');
 assert.equal((await run('PHRASE_RULES_SAVE',{...payload,expectedVersionNumber:after.currentVersionNumber,trialContext:context})).status,'FAILED');
 const leafBefore=await head(lunch.entityId);r=await run('PHRASE_RULES_SAVE',{kind:'ELEMENT',entityId:lunch.entityId,expectedVersionNumber:leafBefore.currentVersionNumber,rules,defaultText:'점심식사'});assert.equal(r.status,'SUCCEEDED',r.errorMessage??'');
 const leafAfter=await head(lunch.entityId);assert.deepEqual((leafAfter.currentVersion!.content as any).elementDefinition,(leafBefore.currentVersion!.content as any).elementDefinition);
 const audit=await db.catalogCommandAudit.findMany({where:{targetKind:'ELEMENT',targetId:id,command:{operation:'PHRASE_RULES_SAVE'}}});assert.equal(audit.length,1);assert.equal(audit[0]!.employeeId,actor.id);assert.ok(audit[0]!.beforeState&&audit[0]!.afterState);
 for(const source of baseline.sources){const now=await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:source.kind,entityId:source.entityId}}});assert.deepEqual(now,source);}
 for(const v of baseline.versions)assert.deepEqual(await db.catalogContentVersion.findUniqueOrThrow({where:{id:v.id}}),v);
 assert.deepEqual(await db.catalogRootUse.findMany({include:{revisions:{include:{executions:true},orderBy:{number:'asc'}}},orderBy:{id:'asc'}}),baseline.uses);
 assert.deepEqual(await db.catalogTelemetryOccurrence.findMany({orderBy:{id:'asc'}}),baseline.gps);assert.deepEqual(await db.accommodation.findMany({include:{options:true},orderBy:{id:'asc'}}),baseline.hotels);
 assert.equal(await db.confirmedTrip.count(),baseline.trips);assert.equal(await db.confirmationDocument.count(),baseline.docs);
 fs.writeFileSync(new URL('../../tmp/artifacts/validation-db/p06-4-fixtures.json',import.meta.url),JSON.stringify({parentId:id,code:(await db.catalogElement.findUniqueOrThrow({where:{id}})).code,lunchId:lunch.entityId,lunchCode:(await db.catalogElement.findUniqueOrThrow({where:{id:lunch.entityId}})).code},null,2));
 console.log('PASS P06.4 rule save / read-only test and prepare / immutable customer display and internal values / lifecycle / idempotency / stale and invalid scope and unsafe variables / trial input rejected / single source rules / audit / all previous sources versions root uses GPS hotels trips documents unchanged');
}finally{await db.$disconnect();}

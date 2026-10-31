import type {Prisma,PrismaClient} from '@prisma/client';
import {z} from 'zod';
import {FORMULA_FIELD_LABELS,formulaDefinitionSchema,type FormulaSample,type ElementFields} from '@tour/validation';
import {CatalogPinnedService} from './catalog-pinned.service';
import {elementValueAnalysis} from './catalog-element-values';
import {DomainError} from '../../lib/errors';
const schema=z.object({kind:z.enum(['ELEMENT','BLOCK','JOURNEY']),entityId:z.string().min(1).max(191),number:z.number().int().positive(),placementPath:z.array(z.string().min(1).max(191)).min(1).max(12),formula:formulaDefinitionSchema}).strict();
/** Explicit pinned use only. Does not select a customer's itinerary or mutate any source. */
export async function catalogFormulaUseInputs(tx:Prisma.TransactionClient|PrismaClient,input:unknown){
 const parsed=schema.safeParse(input);if(!parsed.success)throw new DomainError('VALIDATION_FAILED','사용본의 원본 종류·ID·버전·배치 경로를 정확히 입력해주세요.');
 const {kind,entityId,number,placementPath,formula}=parsed.data,graph=await new CatalogPinnedService(tx).resolve(kind,entityId,number);
 const node=graph.nodes.find(n=>JSON.stringify(n.placementPath)===JSON.stringify(placementPath)&&n.kind==='ELEMENT');if(!node)throw new DomainError('NOT_FOUND','지정한 버전에 해당 요소 사용본이 없습니다.');
 const blocking=graph.issues.filter(issue=>issue.code!=='UNRESOLVED_FIELD');if(blocking.length)throw new DomainError('VALIDATION_FAILED','고정된 사용본의 참조 근거를 먼저 확인해주세요.');
 const content=node.content,definition=content.elementDefinition as {fields?:ElementFields}|undefined;
 if(!definition)throw new DomainError('REVIEW_REQUIRED','이 사용본은 정형 요소 정의를 먼저 검토해야 합니다.');
 let fields={...definition.fields};const appliedOrigins=new Map<string,string>();
 // A top-level adopted/overridden structured definition takes precedence; explicit quantity field overrides follow.
 const effectiveDefinition=node.fields.find(f=>f.fieldKey==='elementDefinition');
 if(effectiveDefinition){if(effectiveDefinition.state==='UNRESOLVED')throw new DomainError('VALIDATION_FAILED','사용본 정의의 적용값이 미정입니다.');fields={...(effectiveDefinition.value as {fields?:ElementFields}|null)?.fields};}
 for(const field of node.fields){const key=({DURATION:'duration',COST:'fuelCost'} as Record<string,string>)[field.fieldKey]??field.fieldKey;if(!Object.hasOwn(FORMULA_FIELD_LABELS,key))continue;
  appliedOrigins.set(key,field.origin==='OVERRIDE'?`개별 적용값 · 소유 v${number}`:`채택값 · 요소 v${field.adoptedVersionNumber??node.versionNumber}`);
  const value=field.value;if(field.state==='UNRESOLVED'||value===null)fields[key]={mode:'UNSET'};
  else if(value&&typeof value==='object'&&'mode'in value)fields[key]=value;
  else if(value&&typeof value==='object'&&'amount'in value&&'unit'in value)fields[key]={mode:'FIXED',amount:value.amount,unit:value.unit};
  else fields[key]={mode:'UNSET'}; // Unitless legacy strings/numbers are not guessed.
 }
 // Analyze with the child's pinned version, never its current pointer.
 const analysis=await elementValueAnalysis(tx,{entityId:node.entityId,expectedVersionNumber:node.versionNumber,definition:{...definition,fields}},{pinned:true});
 const samples:Record<string,FormulaSample>={};
 for(const variable of formula.variables){if(variable.source.mode!=='REFERENCE')continue;if(variable.source.target==='PARTICIPANT_COUNT'){const entry=node.fields.find(f=>f.fieldKey==='PARTICIPANTS'),value=entry?.value as {kind?:string;count?:number}|null;if(entry?.state!=='UNRESOLVED'&&value?.kind==='COUNT'&&typeof value.count==='number'&&Number.isInteger(value.count)&&value.count>=0)samples[variable.id]={amount:value.count,unit:'PERSON',origin:`참조 복사 · ${kind} ${entityId} v${number} / ${placementPath.join('/')} · 참여 인원`};continue;}const key=variable.source.fieldKey;const row=analysis.rows.find(r=>r.key===key);if(row?.unit&&row.amount!==null&&['VALUE','ZERO'].includes(row.state))samples[variable.id]={amount:row.amount,unit:row.unit,origin:`참조 복사 · ${kind} ${entityId} v${number} / ${placementPath.join('/')} · ${appliedOrigins.get(row.key)??`${row.origin?.field??row.key}${row.origin?.version?` v${row.origin.version}`:''}`}`};}
 return {samples,context:{kind,entityId,number,placementPath,elementId:node.entityId,elementVersion:node.versionNumber},message:'지정한 사용본의 확인된 수치만 시험값으로 복사했습니다. 없는 값은 미정으로 남깁니다.'};
}
export async function catalogFormulaUses(tx:Prisma.TransactionClient|PrismaClient){
 const sources=await tx.catalogContentSource.findMany({where:{kind:{in:['ELEMENT','BLOCK','JOURNEY']},currentVersionNumber:{not:null}},orderBy:{updatedAt:'desc'},take:200});
 if(!sources.length)return [];
 const rows=await tx.catalogVersionPlacement.findMany({where:{childKind:'ELEMENT',OR:sources.map(s=>({ownerKind:s.kind,ownerEntityId:s.entityId,parentVersionNumber:s.currentVersionNumber!}))},include:{parentVersion:true,childVersion:true},orderBy:{orderIndex:'asc'},take:500});
 return rows.map(row=>({kind:row.ownerKind,entityId:row.ownerEntityId,number:row.parentVersionNumber,placementPath:[row.placementId],label:`${String((row.parentVersion.content as {name?:string}).name??row.ownerKind)} · v${row.parentVersionNumber} / ${row.orderIndex+1}. ${String((row.childVersion.content as {name?:string}).name??'일정요소')} · 요소 v${row.childVersionNumber}`}));
}

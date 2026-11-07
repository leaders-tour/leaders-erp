import {z} from 'zod';
import {parseCatalogCsv,CSV_MAX_BYTES} from './catalog-csv';
export const COMPOSITION_VERSION='COMPOSITION1';
export const compositionColumns=['formatVersion','record','key','kind','mode','id','version','revision','name','dayCount','nightCount','parentKey','action','placementId','path','childKey','childKind','childId','childVersion','position','dayOffset','executionId','startDay','startTime','endDay','endTime','durationMinutes','participation','repeatAccepted','duplicateAccepted','definition'] as const;
const parentKind=z.enum(['SET','BLOCK','JOURNEY']);
export const compositionScopeSchema=z.object({
 kind:parentKind,
 parents:z.array(z.object({id:z.string().min(1).max(191),version:z.number().int().positive(),revision:z.number().int().positive()}).strict()).min(1).max(10)
}).strict().refine(scope=>new Set(scope.parents.map(p=>p.id)).size===scope.parents.length,'부모 ID는 한 번씩만 선택해주세요.');
export const compositionInputSchema=z.object({filename:z.string().min(1).max(200),text:z.string().max(CSV_MAX_BYTES),reason:z.string().trim().min(1).max(500),excluded:z.array(z.number().int().min(2)).max(100).default([]),scope:compositionScopeSchema.optional()}).strict();
export type CompositionInput=z.infer<typeof compositionInputSchema>;
export type CompositionRow={rowNumber:number;line:number;values:Record<string,string>};
/** Deliberate operations only. Missing records never mean deletion. */
export function compositionRecords(raw:unknown){
 const input=compositionInputSchema.parse(raw),parsed=parseCatalogCsv(input.text),header=parsed.rows[0];
 if(!header?.length||new Set(header).size!==header.length||header.some(k=>!compositionColumns.includes(k as typeof compositionColumns[number])))throw Error('COMPOSITION1 제목 열은 양식의 고유 항목명을 사용해주세요.');
 for(const k of ['formatVersion','record','key'])if(!header.includes(k))throw Error(`${k} 제목 열이 필요합니다.`);
 const rows:CompositionRow[]=parsed.rows.slice(1).flatMap((cells,i)=>{if(cells.every(c=>!c.trim()))return [];if(cells.length!==header.length)throw Error(`레코드 ${i+2}: 제목과 열 수가 다릅니다.`);return [{rowNumber:i+2,line:parsed.lines[i+1]!,values:Object.fromEntries(header.map((k,n)=>[k,cells[n]??'']))}];});
 if(!rows.length||rows.length>100)throw Error('중첩 구성 파일은 1~100개 레코드로 나눠주세요.');
 if(new Set(input.excluded).size!==input.excluded.length||input.excluded.some(n=>!rows.some(r=>r.rowNumber===n)))throw Error('실제 레코드만 한 번씩 제외할 수 있습니다.');
 const selected=rows.filter(r=>!input.excluded.includes(r.rowNumber)),keys=new Set<string>();
 for(const r of selected){const v=r.values;if(v.formatVersion!==COMPOSITION_VERSION)throw Error(`레코드 ${r.rowNumber}: COMPOSITION1 양식을 사용해주세요.`);if(!/^[A-Za-z0-9_-]{1,64}$/.test(v.key??'')||keys.has(v.key!))throw Error('레코드 키는 영문·숫자·밑줄·하이픈의 고유 키여야 합니다.');keys.add(v.key!);if(!['SOURCE','PARENT','PLACEMENT'].includes(v.record??''))throw Error('행 구분은 SOURCE/PARENT/PLACEMENT입니다.');}
 const common=['formatVersion','record','key'];for(const r of selected){const allowed=r.values.record==='SOURCE'?[...common,'kind','mode','name','definition','duplicateAccepted']:r.values.record==='PARENT'?[...common,'kind','mode','id','version','revision','name','dayCount','nightCount','definition','participation','duplicateAccepted']:[...common,'parentKey','action','placementId','path','childKey','childKind','childId','childVersion','position','dayOffset','executionId','startDay','startTime','endDay','endTime','durationMinutes','participation','repeatAccepted'];const unsupported=Object.entries(r.values).find(([k,v])=>v&&!allowed.includes(k));if(unsupported)throw Error(`레코드 ${r.rowNumber}: ${unsupported[0]} 항목은 이 행 구분에서 사용할 수 없습니다.`);}
 const owners=selected.filter(r=>r.values.record!=='PLACEMENT');if(!owners.length||owners.length>10)throw Error('한 파일의 원본·부모는 1~10개로 나눠주세요.');
 const seenIds=new Set<string>();for(const r of owners){const v=r.values;if(v.record==='SOURCE'?(v.kind!=='ELEMENT'||v.mode!=='NEW'):!['SET','BLOCK','JOURNEY'].includes(v.kind??''))throw Error('SOURCE는 신규 단일 ELEMENT, PARENT는 SET/BLOCK/JOURNEY입니다.');if(!['NEW','UPDATE'].includes(v.mode??''))throw Error('부모의 NEW/UPDATE를 명시해주세요.');if(v.mode==='NEW'?(!!v.id||!!v.version||!!v.revision||!v.name):(!v.id||!/^\d+$/.test(v.version??'')||!/^\d+$/.test(v.revision??'')))throw Error('신규는 이름과 빈 ID·버전, 수정은 실제 ID·내용/관리 버전이 필요합니다.');if(v.mode==='UPDATE'){const k=JSON.stringify([v.kind,v.id]);if(seenIds.has(k))throw Error('같은 부모 ID를 파일 안에서 두 번 선언할 수 없습니다.');seenIds.add(k);}}
 const placements=selected.filter(r=>r.values.record==='PLACEMENT');for(const r of placements){const v=r.values;if(!owners.some(p=>p.values.key===v.parentKey&&p.values.record==='PARENT'))throw Error(`레코드 ${r.rowNumber}: 선언된 부모 키가 없습니다.`);if(!['KEEP','ADD','REPLACE','EXCLUDE','REORDER','UPDATE'].includes(v.action??''))throw Error('구성 작업은 KEEP/ADD/REPLACE/EXCLUDE/REORDER/UPDATE로 명시해주세요.');if(v.action==='ADD'?!!v.placementId:!v.placementId)throw Error('추가는 빈 배치 ID, 기존 구성 작업은 실제 배치 ID가 필요합니다.');if(v.childKey&&!owners.some(p=>p.values.key===v.childKey))throw Error('파일의 하위 신규키·부모키가 없습니다.');if(v.childKey&&(v.childId||v.childVersion||v.childKind))throw Error('파일 내부 키와 외부 하위 ID·종류·버전을 혼합할 수 없습니다.');}
 if(input.scope){
  const {kind,parents}=input.scope;
  const matches=owners.length===parents.length&&owners.every(({values:v})=>
   v.record==='PARENT'&&v.mode==='UPDATE'&&v.kind===kind&&
   parents.some(p=>p.id===v.id&&p.version===Number(v.version)&&p.revision===Number(v.revision))
  );
  if(!matches||placements.some(r=>r.values.childKey))throw Error('선택한 부모 ID·내용/관리 버전 안에서만 구성할 수 있습니다. 하위 원본은 저장된 ID·버전을 사용해주세요.');
 }
 const pending=new Set(owners.map(r=>r.values.key!)),order:string[]=[];while(pending.size){let progress=false;for(const key of pending){const deps=placements.filter(r=>r.values.parentKey===key&&r.values.action!=='EXCLUDE'&&r.values.childKey).map(r=>r.values.childKey!);if(deps.every(d=>order.includes(d))){order.push(key);pending.delete(key);progress=true;}}if(!progress)throw Error('부모·하위 의존 관계가 순환합니다.');}
 return {input,rows,selected,owners,placements,order};
}

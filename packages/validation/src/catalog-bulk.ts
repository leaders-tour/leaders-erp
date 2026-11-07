import {z} from 'zod';
export const bulkKinds=z.enum(['PLACE','REGION','ROUTE','ELEMENT','SET','BLOCK','JOURNEY']);
export type BulkKind=z.infer<typeof bulkKinds>;
export const bulkKindLabels:Record<BulkKind,string>={PLACE:'장소',REGION:'지역·권역',ROUTE:'경로',ELEMENT:'단일 요소',SET:'요소 세트',BLOCK:'일정 블록',JOURNEY:'여정 템플릿'};
export const bulkSourceKind=(kind:BulkKind)=>kind==='SET'?'ELEMENT':kind;
export const bulkScopes={SOURCE_DEFAULTS:'원본 기본값',PARENT_CONTENT:'선택 부모 안의 구성·적용값',ADOPTION:'최신 원본값 선택 반영'};
export const bulkFields:Record<BulkKind,Array<{key:string;label:string;type:'text'|'number';clear:boolean}>>={
 PLACE:[{key:'name',label:'내부 명칭',type:'text',clear:false},{key:'displayName',label:'표시 이름',type:'text',clear:true},{key:'internalNote',label:'내부 메모',type:'text',clear:true}],
 REGION:[{key:'name',label:'지역 이름',type:'text',clear:false},{key:'description',label:'설명',type:'text',clear:true}],
 ROUTE:[{key:'name',label:'경로 이름',type:'text',clear:false},{key:'averageDistanceKm',label:'계획용 기본 거리 (km)',type:'number',clear:true},{key:'averageTravelHours',label:'계획용 기본 시간 (시간)',type:'number',clear:true}],
 ELEMENT:[{key:'name',label:'내부 명칭',type:'text',clear:false},{key:'customerText',label:'고객 기본문구',type:'text',clear:true},{key:'durationMinutes',label:'고정 기본 소요시간 (분)',type:'number',clear:false}],
 SET:[{key:'name',label:'세트 명칭',type:'text',clear:false},{key:'customerText',label:'고객 기본문구',type:'text',clear:true}],
 BLOCK:[{key:'name',label:'블록 명칭',type:'text',clear:false},{key:'fromLabel',label:'시작 표시 이름',type:'text',clear:true},{key:'toLabel',label:'종료 표시 이름',type:'text',clear:true}],
 JOURNEY:[{key:'name',label:'여정 명칭',type:'text',clear:false}],
};
const id=z.string().min(1).max(191),positive=z.number().int().positive();
export const bulkSelectionContextSchema=z.object({search:z.string().max(500).default(''),country:z.string().max(60).default(''),regionId:z.string().max(191).default(''),type:z.string().max(80).default(''),activity:z.string().max(80).default(''),mode:z.string().max(20).default(''),status:z.string().max(20).default('')}).strict();
export const bulkConditionSchema=z.object({usageStatus:z.enum(['ACTIVE','INACTIVE']).optional(),durationMode:z.enum(['FIXED','REFERENCE','VARIABLE','FORMULA','UNSET']).optional()}).strict();
export const bulkInputSchema=z.object({kind:bulkKinds,scope:z.literal('SOURCE_DEFAULTS'),action:z.enum(['CREATE','UPDATE','DEACTIVATE','DISCONNECT_REGIONS','DISCONNECT_LODGING']),condition:bulkConditionSchema.default({}),selectionContext:bulkSelectionContextSchema.default({}),targets:z.array(z.object({id,version:positive,revision:positive}).strict()).max(100).default([]),changes:z.array(z.object({key:z.string().min(1).max(80),value:z.union([z.string().max(2000),z.number().finite(),z.null()])}).strict()).max(10).default([]),creates:z.array(z.object({rowKey:z.string().min(1).max(80),name:z.string().trim().min(1).max(120)}).strict()).max(100).default([]),createValues:z.record(z.unknown()).default({}),reason:z.string().trim().max(500).default('')}).strict().superRefine((v,c)=>{
 const issue=(message:string)=>c.addIssue({code:'custom',message});
 if(v.action==='CREATE'&&Object.keys(v.condition).length)issue('신규 행에는 현재 값 조건을 적용할 수 없습니다.');
 if(v.condition.durationMode&&v.kind!=='ELEMENT')issue('현재 시간 방식 조건은 단일 요소에만 적용합니다.');
 if(v.action==='CREATE'?!v.creates.length||!!v.targets.length||!!v.changes.length:!v.targets.length||!!v.creates.length||Object.keys(v.createValues).length>0)issue('신규 등록과 기존 원본 수정 대상을 분리해주세요.');
 if(v.action==='UPDATE'?!v.changes.length:!!v.changes.length)issue('수정할 필드를 명시적으로 선택해주세요.');
 if(new Set(v.targets.map(t=>t.id)).size!==v.targets.length||new Set(v.creates.map(t=>t.rowKey)).size!==v.creates.length||new Set(v.changes.map(t=>t.key)).size!==v.changes.length)issue('대상·신규 행·수정 필드를 중복 지정할 수 없습니다.');
 if(v.action.startsWith('DISCONNECT_')&&v.kind!=='PLACE')issue('분류·숙소 연결 해제는 장소 원본에만 적용합니다.');
 for(const change of v.changes){const field=bulkFields[v.kind].find(f=>f.key===change.key);if(!field){issue('이 범위에서 수정할 수 없는 필드입니다.');continue;}if(change.value===null){if(!field.clear)issue('필수 필드는 비울 수 없습니다.');}else if(field.type==='number'?(typeof change.value!=='number'||change.value<0):typeof change.value!=='string')issue('필드의 값과 단위를 확인해주세요.');else if(field.key==='name'&&(!String(change.value).trim()||String(change.value).length>120))issue('명칭은1~120자로 입력해주세요.');}
});
export type BulkInput=z.infer<typeof bulkInputSchema>;
export function bulkEditorHref(kind:BulkKind,id:string){const source=bulkSourceKind(kind);return kind==='PLACE'?`/dataset/places/${id}/edit`:kind==='REGION'?`/dataset/places?${new URLSearchParams({tab:'regions',regionId:id})}`:kind==='ELEMENT'||kind==='SET'?`/dataset/elements/${id}`:kind==='BLOCK'?`/dataset/blocks?editor=${id}`:kind==='JOURNEY'?`/dataset/templates?editor=${id}`:`/dataset/workspace?kind=${source}&entityId=${id}`;}

export interface BulkSearchRow {id:string;name:string;version:number;revision:number;country:string|null;status:string;type:string|null;activity:string|null;mode:string|null;regions:Array<{id:string;name:string}>;}
export function bulkMatches(row:BulkSearchRow,filters:z.infer<typeof bulkSelectionContextSchema>){
 return (!filters.search||[row.name,row.id,row.country??''].join(' ').toLocaleLowerCase().includes(filters.search.toLocaleLowerCase()))&&(!filters.country||row.country===filters.country)&&(!filters.regionId||row.regions.some(r=>r.id===filters.regionId))&&(!filters.type||row.type===filters.type)&&(!filters.activity||row.activity===filters.activity)&&(!filters.mode||(row.mode??'UNSET')===filters.mode)&&(!filters.status||row.status===filters.status);
}
/** Explicit selection captures versions once; reads and search never refresh those bases. */
export function bulkPick(previous:BulkInput['targets'],rows:Pick<BulkSearchRow,'id'|'version'|'revision'>[]):BulkInput['targets']{
 const ids=new Set(previous.map(t=>t.id));return [...previous,...rows.filter(r=>{if(ids.has(r.id))return false;ids.add(r.id);return true;}).map(({id,version,revision})=>({id,version,revision}))];
}

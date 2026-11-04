import {z} from 'zod';
const id=z.string().min(1).max(191),count=z.number().int().min(0).max(10000),minute=z.number().int().min(0).max(43200);
export const blockResourceKindSchema=z.enum(['GUIDE','DRIVER','VEHICLE','SEAT','ROOM','EQUIPMENT','COMMON_COST']);
export const blockResourceProfileSchema=z.object({
 capacity:count.nullable(),units:count.nullable(),sharing:z.enum(['EXCLUSIVE','SHARED','UNKNOWN']),
 availabilityKnown:z.boolean(),availability:z.array(z.object({start:minute,end:minute}).strict()).max(60),
 booking:z.enum(['UNKNOWN','REQUESTED','CONFIRMED','UNAVAILABLE']),
}).strict().superRefine((v,ctx)=>{if(v.availability.some(w=>w.end<=w.start))ctx.addIssue({code:'custom',message:'가용 구간의 종료는 시작 이후여야 합니다.'});});
export const blockResourceItemSchema=z.object({id,label:z.string().trim().min(1,'자원 이름을 입력해주세요.').max(120),kind:blockResourceKindSchema,profile:blockResourceProfileSchema,memberId:id.nullable(),operationKind:z.enum(['GUIDE','DRIVER','INSTRUCTOR','VEHICLE','ATV','HELMET','HORSE','CAMEL','BOAT']).nullable(),costReference:z.string().trim().min(1).max(191).nullable()}).strict();
export const blockResourcePlanSchema=z.object({schemaVersion:z.literal(1),
 items:z.array(blockResourceItemSchema).max(100),
 assignments:z.array(z.object({id,resourceId:id,executionId:z.string().uuid().nullable(),start:minute.nullable(),end:minute.nullable(),scope:z.enum(['PARTICIPANTS','ALL','MEMBERS']),memberIds:z.array(id).max(200),extraStaffIds:z.array(id).max(200),quantity:count.nullable(),sharingKey:id.nullable()}).strict()).max(500),
 transfers:z.array(z.object({id,fromExecutionId:z.string().uuid(),toExecutionId:z.string().uuid(),memberIds:z.array(id).max(200),resourceIds:z.array(id).max(100),minutes:z.number().int().min(0).max(43200).nullable(),basis:z.enum(['UNKNOWN','MANUAL','ROUTE']),source:z.string().max(300),routeId:id.nullable(),routeVersion:z.number().int().positive().nullable()}).strict()).max(300),
}).strict().superRefine((v,ctx)=>{const fail=(message:string)=>ctx.addIssue({code:'custom',message}),unique=(a:string[],name:string)=>{if(new Set(a).size!==a.length)fail(`${name} 식별자가 중복됐습니다.`);};unique(v.items.map(i=>i.id),'자원');unique(v.assignments.map(i=>i.id),'배정');unique(v.transfers.map(i=>i.id),'이동 근거');
 for(const r of v.items)if(['GUIDE','DRIVER','VEHICLE','ROOM'].includes(r.kind)&&r.profile.units!==null&&r.profile.units>1)fail('개별 가이드·기사·차량·객실은 ID별로 한 개씩 등록해주세요.');
 for(const a of v.assignments){if(!v.items.some(i=>i.id===a.resourceId))fail('현재 계획에 없는 자원입니다.');if(a.start!==null&&a.end!==null&&a.end<=a.start)fail('배정 종료는 시작 이후여야 합니다.');if(a.executionId===null&&(a.start===null||a.end===null))fail('별도 자원 업무는 적용 구간을 지정해주세요.');if(a.scope!=='MEMBERS'&&a.memberIds.length)fail('개별 멤버 지정은 선택 멤버 범위에서 사용해주세요.');unique(a.memberIds,'배정 멤버');unique(a.extraStaffIds,'추가 직원');}
 for(const t of v.transfers){unique(t.memberIds,'이동 멤버');unique(t.resourceIds,'이동 자원');if(t.fromExecutionId===t.toExecutionId)fail('이동 근거는 서로 다른 선후 실행을 연결해주세요.');if(t.resourceIds.some(id=>!v.items.some(i=>i.id===id)))fail('이동 근거에 없는 자원이 포함됐습니다.');if(t.basis==='UNKNOWN'&&(t.minutes!==null||t.routeId!==null||t.routeVersion!==null))fail('미확인 이동시간에 숫자·경로를 넣지 않습니다.');if(t.minutes!==null&&(t.basis==='UNKNOWN'||!t.source.trim()))fail('이동시간의 확인 근거를 입력해주세요.');if(t.basis==='ROUTE'&&(!t.routeId||!t.routeVersion))fail('경로 근거에는 고정 경로 버전이 필요합니다.');if(t.basis!=='ROUTE'&&(t.routeId!==null||t.routeVersion!==null))fail('등록 경로는 경로 참조 방식으로 연결해주세요.');}
});
export type BlockResourcePlan=z.infer<typeof blockResourcePlanSchema>;
export type BlockResourceItem=z.infer<typeof blockResourceItemSchema>;
export type BlockResourceProfile=z.infer<typeof blockResourceProfileSchema>;
export const newBlockResourceProfile=():BlockResourceProfile=>({capacity:null,units:null,sharing:'UNKNOWN',availabilityKnown:false,availability:[],booking:'UNKNOWN'});
export const newBlockResourcePlan=():BlockResourcePlan=>({schemaVersion:1,items:[],assignments:[],transfers:[]});

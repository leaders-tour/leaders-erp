import {z} from 'zod';
const id=z.string().min(1).max(191),ids=z.array(id).max(200);
export const blockMemberKindSchema=z.enum(['TRAVELER','GUIDE','EMPLOYEE']);
export const blockGroupsSchema=z.object({
 schemaVersion:z.literal(1),
 members:z.array(z.object({id,kind:blockMemberKindSchema,label:z.string().trim().min(1).max(120),condition:z.string().max(300)}).strict()).max(200),
 segments:z.array(z.object({id,label:z.string().trim().min(1).max(100),start:z.number().int().min(0).max(43200),end:z.number().int().min(1).max(43200),meetingPlaceId:id.nullable(),groups:z.array(z.object({id,label:z.string().trim().min(1).max(80),memberIds:ids}).strict()).min(2).max(8)}).strict()).max(100),
 targets:z.array(z.object({executionId:z.string().uuid(),segmentId:id,groupId:id}).strict()).max(1000),
 nonParticipants:z.array(z.object({executionId:z.string().uuid(),memberIds:ids}).strict()).max(200),
 locations:z.array(z.object({executionId:z.string().uuid(),startPlaceId:id.nullable(),endPlaceId:id.nullable()}).strict()).max(200),
}).strict().superRefine((v,ctx)=>{
 const fail=(message:string)=>ctx.addIssue({code:'custom',message}),unique=(values:string[],label:string)=>{if(new Set(values).size!==values.length)fail(`${label} 중복 배정입니다.`);};
 unique(v.members.map(m=>m.id),'멤버');unique(v.segments.map(s=>s.id),'분리 구간');unique(v.targets.map(t=>t.executionId+':'+t.segmentId),'실행 참여');unique(v.nonParticipants.map(t=>t.executionId),'계획미참여');unique(v.locations.map(t=>t.executionId),'위치 근거');
 const members=new Set(v.members.map(m=>m.id));
 for(const s of v.segments){if(s.end<=s.start)fail('합류는 분리 시각 이후여야 합니다.');unique(s.groups.map(g=>g.id),'조');unique(s.groups.map(g=>g.label),'조 이름');const assigned=s.groups.flatMap(g=>g.memberIds);unique(assigned,'같은 구간의 멤버');if(assigned.length!==members.size||assigned.some(id=>!members.has(id)))fail('분리 구간의 모든 멤버를 한 조에 정확히 배정해주세요.');if(s.groups.some(g=>!g.memberIds.length))fail('빈 조 대신 멤버가 있는 조를 구성해주세요.');}
 const sorted=[...v.segments].sort((a,b)=>a.start-b.start);if(sorted.some((s,i)=>i>0&&s.start<sorted[i-1]!.end))fail('분리 구간끼리는 겹칠 수 없습니다.');
 for(const t of v.targets){const s=v.segments.find(s=>s.id===t.segmentId);if(!s?.groups.some(g=>g.id===t.groupId))fail('현재 구간에 없는 조입니다.');}
 for(const p of v.nonParticipants){unique(p.memberIds,'계획미참여 멤버');if(p.memberIds.some(id=>!members.has(id)))fail('전체 팀에 없는 계획미참여 멤버입니다.');}
});
export type BlockGroups=z.infer<typeof blockGroupsSchema>;
export type BlockGroupSegment=BlockGroups['segments'][number];
export const newBlockGroups=():BlockGroups=>({schemaVersion:1,members:[],segments:[],targets:[],nonParticipants:[],locations:[]});

import {describe,it,expect} from 'vitest';
import {journeyMovementCandidates,journeyConnectionInsertionIssues,journeyConnectionReview,journeyConnectionSchema,type JourneyMovementEvent} from './catalog-journey-movement';
import type {BlockMovementEstimate} from './catalog-block-movement-schema';
const event=(block:string,key:string,start:number|null,end:number|null,from:string|null,to=from):JourneyMovementEvent=>({path:[block,key],name:key,start,end,from,to,members:['a'],resources:['car'],memberSlots:{a:'slot'},resourceSlots:{car:'v1'},movement:false,manual:false});
const estimate:BlockMovementEstimate={routeId:'route',routeVersion:1,routeName:'A→B',fromPlaceId:'A',toPlaceId:'B',policyVersion:null,method:'MANUAL',timeBasis:'ELAPSED',timeSource:'MANUAL_FIXED',range:{min:30,max:30},bufferMinutes:0,basisHash:'a'.repeat(64),samples:[]};
const fixture=()=>[event('first','a',540,600,'A'),event('second','b',660,720,'B')];
const link=()=>journeyConnectionSchema.parse({id:'00000000-0000-4000-8000-000000000001',executionId:'00000000-0000-4000-8000-000000000002',placementKey:'move',fromPath:['first','a'],toPath:['second','b'],members:[{from:'slot',to:'slot'}],resources:[{from:'v1',to:'v1'}],estimate,chosenMinutes:30,originalStart:600,confirmed:true});
describe('P08.6 journey boundary movement',()=>{
 it('실제 사람·차량 흐름별 필요한 위치만 하나의 후보로 묶는다',()=>{const f=fixture(),c=journeyMovementCandidates(f);expect(c).toHaveLength(1);expect(c[0]).toMatchObject({state:'NEEDED',start:600,end:660,memberIds:['a'],resourceIds:['car']});});
 it('같은 장소에는 공백이 있어도 이동을 만들지 않는다',()=>{const f=fixture();f[1]!.from='A';expect(journeyMovementCandidates(f)).toEqual([]);});
 it('다른 고객·다른 차량의 별도 흐름은 한 팀으로 확대하지 않는다',()=>{const f=fixture();f[1]!.members=['b'];f[1]!.resources=['other'];expect(journeyMovementCandidates(f)).toEqual([]);});
 it('같은 블록 내부 구간은 P07 처리에 맡긴다',()=>{const f=fixture();f[1]!.path[0]='first';expect(journeyMovementCandidates(f)).toEqual([]);});
 it('장소 미정은 계산 대기이고 시각 미정 실행을 건너뛰지 않는다',()=>{const f=fixture();f[1]!.from=null;expect(journeyMovementCandidates(f)[0]!.state).toBe('PENDING');f[1]!.start=null;expect(journeyMovementCandidates(f).every(c=>c.state==='PENDING')).toBe(true);});
 it('중간 미정 활동을 건너뛰어 잘못된 이동을 만들지 않는다',()=>{const f=fixture();f.push(event('unknown','u',null,null,null));expect(journeyMovementCandidates(f).every(c=>c.state==='PENDING')).toBe(true);});
 it('충돌한 후속 고정 시각을 자동으로 밀지 않는다',()=>{const f=fixture();f[1]!.start=590;expect(journeyMovementCandidates(f)[0]!.state).toBe('CONFLICT');});
 it('기존 내부 이동도 동일 범위면 중복 생성하지 않는다',()=>{const f=fixture();f.push({...event('second','explicit',600,630,'A','B'),movement:true,connector:true});expect(journeyMovementCandidates(f)[0]!.state).toBe('EXISTING');});
 it('다른 차량의 기존 이동으로 현재 차량까지 완료했다고 판단하지 않는다',()=>{const f=fixture();f.push({...event('first','move',600,630,'A','B'),resources:['other'],movement:true,connector:true});expect(journeyMovementCandidates(f)[0]!.state).toBe('NEEDED');});
 it('수동 연결 근거를 자동 예상값으로 덮어쓰지 않는다',()=>{const f=fixture();f[0]!.manual=true;expect(journeyMovementCandidates(f)[0]!.state).toBe('PENDING');});
 it('30분만 삽입하고60분 간격 전체를 이동으로 쓰지 않는다',()=>{const c=journeyMovementCandidates(fixture())[0]!;expect(journeyConnectionInsertionIssues(c,estimate,30)).toEqual([]);expect(journeyConnectionInsertionIssues(c,estimate,60).length).toBeGreaterThan(0);expect(journeyConnectionInsertionIssues({...c,end:620},estimate,30).join()).toContain('후속 고정');});
 it('역방향·미정·별도 정차를 조용히 확정하지 않는다',()=>{const c=journeyMovementCandidates(fixture())[0]!;expect(journeyConnectionInsertionIssues(c,{...estimate,toPlaceId:'C'},30).length).toBeGreaterThan(0);expect(journeyConnectionInsertionIssues(c,{...estimate,range:null,timeSource:'UNKNOWN'},0).length).toBeGreaterThan(0);expect(journeyConnectionInsertionIssues(c,{...estimate,timeBasis:'MOVING',samples:[{id:'s',revision:1,policyVersion:1,stopReviewRequired:true,stops:[]}]},30).length).toBeGreaterThan(0);});
 it('자정 사이 경계도 한 이동의 시각·대상을 유지한다',()=>{const f=fixture();f[0]!.end=1430;f[1]!.start=1480;const c=journeyMovementCandidates(f)[0]!;expect(journeyConnectionInsertionIssues(c,estimate,30)).toEqual([]);});
 it('저장 이동의 수동35분을 근거30분으로 자동 되돌리지 않는다',()=>{const f=fixture(),l=link();f.push({...event('first','move',600,635,'A','B'),movement:true,connector:true});expect(journeyConnectionReview(l,f)).toEqual([]);expect(f[2]!.end).toBe(635);});
 it('순서·위치·참여·차량 변경과 실행 삭제를 확인 항목으로 남긴다',()=>{const f=fixture(),l=link();f.push({...event('first','move',600,630,'A','B'),movement:true,connector:true});f[1]!.start=620;expect(journeyConnectionReview(l,f).join()).toContain('시각');f[1]!.from='C';expect(journeyConnectionReview(l,f).join()).toContain('장소');f[1]!.memberSlots={b:'slot'};expect(journeyConnectionReview(l,f).join()).toContain('참여');f[1]!.resourceSlots={other:'v1'};expect(journeyConnectionReview(l,f).join()).toContain('차량');expect(journeyConnectionReview(l,f.slice(0,2)).join()).toContain('제외');});
 it('잘못된 대상 중복·같은 블록 연결·빈 대상을 거절한다',()=>{const l=link();expect(journeyConnectionSchema.safeParse({...l,members:[...l.members,...l.members]}).success).toBe(false);expect(journeyConnectionSchema.safeParse({...l,toPath:['first','b']}).success).toBe(false);expect(journeyConnectionSchema.safeParse({...l,members:[],resources:[]}).success).toBe(false);});
 it('야간열차가 마지막 실제 이동이어도 도착역에서 다음 블록 연결을 제안한다',()=>{const f=fixture();f[0]!.movement=true;f[0]!.from='departure';f[0]!.to='A';expect(journeyMovementCandidates(f)[0]).toMatchObject({fromPath:['first','a'],fromPlaceId:'A',toPlaceId:'B',state:'NEEDED'});});

 it('이동을 비이동 원본으로 교체한 경우 기존 연결 완료로 취급하지 않는다',()=>{const f=fixture();f.push(event('first','move',600,630,'A','B'));expect(journeyConnectionReview(link(),f).join()).toContain('이동 요소');});

 it('차량 수량 미정·불일치는 전체 차량이 이동한 것으로 확대하지 않는다',()=>{const f=fixture();f[0]!.resourceQuantities={car:2};f[1]!.resourceQuantities={car:1};expect(journeyMovementCandidates(f)[0]!.state).toBe('PENDING');f[1]!.resourceQuantities={car:null};expect(journeyMovementCandidates(f)[0]!.state).toBe('PENDING');});

});

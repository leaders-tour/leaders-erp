import {renderCustomerTemplate,type CustomerVariable} from './catalog-customer-template';
import {z} from 'zod';
import {setSourceMinutes,effectiveSetApplications,setPathKey,type SetCalculationNode} from './catalog-set-values';
export const PHRASE_FIELDS={relation:'식사의 연결 관계',participants:'참여자 관계',destination:'이동 도착지',meal:'식사 구분',duration:'소요시간 · 분',arrival:'이동 도착 · 분',start:'식사 시작 · 분',end:'식사 종료 · 분'} as const;
export type PhraseField=keyof typeof PHRASE_FIELDS;
export const PHRASE_VARIABLES={destination:'연결된 이동의 도착 장소명',meal:'해당 식사 배치의 구분',duration:'해당 배치의 소요시간 · 분'} as const;
const field=z.enum(['relation','participants','destination','meal','duration','arrival','start','end']);
const rowSchema=z.object({kind:z.literal('ROW'),field,op:z.enum(['EQ','IN','GT','GTE','LT','LTE','BETWEEN','EXISTS']),value:z.union([z.string().max(500),z.number().finite(),z.array(z.string().max(100)).max(30),z.tuple([z.number().finite(),z.number().finite()])]).optional()}).strict();
export type PhraseRow=z.infer<typeof rowSchema>;
export type PhraseCondition=PhraseRow|{kind:'ALL'|'ANY';children:PhraseCondition[]};
const condition:z.ZodType<PhraseCondition>=z.lazy(()=>z.union([rowSchema,z.object({kind:z.enum(['ALL','ANY']),children:z.array(condition).min(1).max(20)}).strict()]));
export const phraseRuleSchema=z.object({id:z.string().min(1).max(80),name:z.string().max(200),enabled:z.boolean(),scope:z.string().max(80).nullable(),when:condition,template:z.string().max(2000)}).strict();
export const phraseRulesSchema=z.object({schemaVersion:z.literal(1),priority:z.literal('FIRST_MATCH'),rules:z.array(phraseRuleSchema).max(100)}).strict().superRefine((v,ctx)=>{
 const ids=new Set<string>();for(const [i,r]of v.rules.entries()){
  if(ids.has(r.id))ctx.addIssue({code:'custom',path:['rules',i,'id'],message:'조건 ID가 중복되었습니다.'});ids.add(r.id);
  let count=0;function check(c:PhraseCondition,depth:number){if(++count>100||depth>5){ctx.addIssue({code:'custom',path:['rules',i,'when'],message:'조건은 깊이 5단계·100행 이내로 구성해주세요.'});return;}if(c.kind!=='ROW'){c.children.forEach(c=>check(c,depth+1));return;}
   const numeric=['duration','arrival','start','end'].includes(c.field),bad=c.op==='EXISTS'?c.value!==undefined:c.op==='IN'?numeric||!Array.isArray(c.value)||!c.value.length||!c.value.every(x=>typeof x==='string'):c.op==='BETWEEN'?!numeric||!Array.isArray(c.value)||c.value.length!==2||!c.value.every(x=>typeof x==='number')||Number(c.value[0])>Number(c.value[1]):['GT','GTE','LT','LTE'].includes(c.op)?!numeric||typeof c.value!=='number':numeric?typeof c.value!=='number':typeof c.value!=='string'||!c.value.trim();
   if(bad)ctx.addIssue({code:'custom',path:['rules',i,'when'],message:'필드 자료형에 맞는 비교 방식과 기준값을 입력해주세요.'});
  }check(r.when,0);
  if(r.enabled&&(!r.name.trim()||!r.template.trim()))ctx.addIssue({code:'custom',path:['rules',i],message:'사용 중 조건에는 이름과 문구가 필요합니다.'});
  for(const m of r.template.matchAll(/\{\{([^{}]+)\}\}/g))if(!Object.hasOwn(PHRASE_VARIABLES,m[1]!))ctx.addIssue({code:'custom',path:['rules',i,'template'],message:'허용된 고객 문구 변수만 삽입해주세요.'});
  if(/[{}]/.test(r.template.replace(/\{\{(destination|meal|duration)\}\}/g,'')))ctx.addIssue({code:'custom',path:['rules',i,'template'],message:'변수 토큰 형식을 확인해주세요.'});
 }
});
export type PhraseRules=z.infer<typeof phraseRulesSchema>;
export type PhraseRule=z.infer<typeof phraseRuleSchema>;
export type PhraseContext=Partial<Record<PhraseField|CustomerVariable,string|number|null>>;
export type PhraseState='MATCH'|'NO_MATCH'|'UNKNOWN';
export function phraseCondition(c:PhraseCondition,context:PhraseContext):{state:PhraseState;details:string[]}{
 if(c.kind!=='ROW'){const rs=c.children.map(x=>phraseCondition(x,context)),states=rs.map(r=>r.state);return {state:c.kind==='ALL'?(states.includes('NO_MATCH')?'NO_MATCH':states.includes('UNKNOWN')?'UNKNOWN':'MATCH'):(states.includes('MATCH')?'MATCH':states.includes('UNKNOWN')?'UNKNOWN':'NO_MATCH'),details:rs.flatMap(r=>r.details)};}
 const value=context[c.field],known=value!==undefined&&value!==null&&value!=='';
 if(!known)return {state:'UNKNOWN',details:[`${PHRASE_FIELDS[c.field]}: 미정`]};
 const v=c.value;let match=false;
 switch(c.op){case'EXISTS':match=true;break;case'EQ':match=value===v;break;case'IN':match=Array.isArray(v)&&v.includes(value as never);break;case'GT':match=Number(value)>Number(v);break;case'GTE':match=Number(value)>=Number(v);break;case'LT':match=Number(value)<Number(v);break;case'LTE':match=Number(value)<=Number(v);break;case'BETWEEN':match=Array.isArray(v)&&Number(value)>=Number(v[0])&&Number(value)<=Number(v[1]);}
 return {state:match?'MATCH':'NO_MATCH',details:[`${PHRASE_FIELDS[c.field]}: ${value} → ${match?'충족':'불충족'}`]};
}
export function testPhraseRules(raw:unknown,context:PhraseContext,fallback:string,scope:string|null=null,evidenceIssues:string[]=[]){
 const input=z.object({relation:z.enum(['AFTER','DURING','INDEPENDENT']).nullable().optional(),participants:z.enum(['SAME','PARTIAL','DIFFERENT']).nullable().optional(),destination:z.string().max(500).nullable().optional(),meal:z.string().max(100).nullable().optional(),duration:z.number().finite().min(0).max(100000).nullable().optional(),arrival:z.number().finite().min(0).max(100000).nullable().optional(),start:z.number().finite().min(0).max(100000).nullable().optional(),end:z.number().finite().min(0).max(100000).nullable().optional(),activity:z.string().max(500).nullable().optional(),startPlace:z.string().max(500).nullable().optional(),endPlace:z.string().max(500).nullable().optional(),place:z.string().max(500).nullable().optional(),lodging:z.string().max(500).nullable().optional(),distance:z.number().finite().min(0).nullable().optional(),nights:z.number().finite().min(0).nullable().optional()}).strict().safeParse(context);
 if(!input.success)return {status:'ERROR' as const,candidate:null,selected:null,results:[],issues:['시험 입력의 자료형·관계 코드·시각 범위를 확인해주세요.']};
 if(evidenceIssues.length)return {status:'UNKNOWN' as const,candidate:null,selected:null,results:[],issues:evidenceIssues};
 const parsed=phraseRulesSchema.safeParse(raw);if(!parsed.success)return {status:'ERROR' as const,candidate:null,selected:null,results:[],issues:parsed.error.issues.map(i=>i.message)};
 const conflict:string[]=[];
 if(context.relation==='AFTER'&&typeof context.arrival==='number'&&typeof context.start==='number'&&context.start<context.arrival)conflict.push('도착 후 관계와 식사 시작 시각이 충돌합니다.');
 if(context.relation==='DURING'&&typeof context.arrival==='number'&&typeof context.start==='number'&&context.start>context.arrival)conflict.push('이동 중 관계와 식사 시작 시각이 충돌합니다.');
 if(typeof context.start==='number'&&typeof context.end==='number'&&context.end<context.start)conflict.push('식사 종료가 시작보다 빠릅니다. 날짜를 포함한 분 기준을 확인해주세요.');
 const rules=parsed.data.rules.filter(r=>r.enabled&&(r.scope===null||r.scope===scope)),results=rules.map(r=>({id:r.id,name:r.name,...phraseCondition(r.when,context)}));
 if(conflict.length)return {status:'UNKNOWN' as const,candidate:null,selected:null,results,issues:conflict};
 const first=results.find(r=>r.state!=='NO_MATCH');
 if(first?.state==='UNKNOWN')return {status:'UNKNOWN' as const,candidate:null,selected:null,results,issues:['상위 우선 조건이 미정입니다. '+first.details.filter(d=>d.endsWith('미정')).join(' · ')]};
 const selected=first?rules.find(r=>r.id===first.id)!:null,template=selected?.template??fallback,missing:string[]=[];
 const rendered=renderCustomerTemplate(template,context),candidate=rendered.text;missing.push(...rendered.missing);
 if(missing.length)return {status:'UNKNOWN' as const,candidate:null,selected:selected?.id??null,results,issues:['누락 변수: '+missing.join(', ')]};
 return {status:selected?'MATCH' as const:'FALLBACK' as const,candidate,selected:selected?.id??null,results,issues:[]};
}
export function emptyPhraseRules():PhraseRules{return {schemaVersion:1,priority:'FIRST_MATCH',rules:[]};}
export function examplePhraseRules():PhraseRules{return {schemaVersion:1,priority:'FIRST_MATCH',rules:[{id:'example-during',name:'이동 중 식사',enabled:true,scope:null,when:{kind:'ALL',children:[{kind:'ROW',field:'relation',op:'EQ',value:'DURING'},{kind:'ROW',field:'participants',op:'EQ',value:'SAME'}]},template:'이동 중 {{meal}}식사'},{id:'example-after',name:'도착 후 식사',enabled:true,scope:null,when:{kind:'ALL',children:[{kind:'ROW',field:'relation',op:'EQ',value:'AFTER'},{kind:'ROW',field:'participants',op:'EQ',value:'SAME'},{kind:'ROW',field:'destination',op:'EXISTS'}]},template:'{{destination}} 도착 후 {{meal}}식사'}]};}
// Only values of the selected pinned occurrence are imported. No adjacent trip or overlap inference.
export function phraseContextFromNode(node:SetCalculationNode,nodes:SetCalculationNode[]=[node]):PhraseContext{
 const definition=node.content.elementDefinition as {type?:string;action?:string;fields?:Record<string,unknown>}|undefined;
 const application=effectiveSetApplications(nodes,{})[setPathKey(node.path)]??{};
 const meals:Record<string,string>={BREAKFAST:'아침',LUNCH:'점심',DINNER:'저녁'};
 return {activity:typeof node.content.name==='string'?node.content.name:null,meal:definition?.type==='MEAL'?meals[definition.action??'']??null:null,duration:Object.hasOwn(application,'duration')?application.duration??null:setSourceMinutes(application.resetFields?.includes('duration')?{...node,fields:[]}:node),relation:null,participants:null,destination:null,arrival:null,start:null,end:null};
}

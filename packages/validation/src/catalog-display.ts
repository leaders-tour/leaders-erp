import {z} from 'zod';
import {effectiveSetApplications,setPathKey,type SetCalculationNode} from './catalog-set-values';
const path=z.array(z.string().min(1).max(191)).min(1).max(20);
const text=z.string().max(2000);
export const displayGroupSchema=z.object({id:z.string().min(1).max(80),format:z.enum(['SENTENCE','TITLE_ITEMS','INDIVIDUAL']),title:text,items:z.array(z.object({path,text}).strict()).min(1).max(1000),needsReview:z.boolean(),origin:z.enum(['MANUAL','SOURCE_PHRASES']),basisVersion:z.number().int().positive().nullable()}).strict();
export const catalogDisplaySchema=z.object({schemaVersion:z.literal(1),groups:z.array(displayGroupSchema).max(1000),retainedText:z.array(text).max(2000).optional(),visibility:z.array(z.object({path,hidden:z.boolean()}).strict()).max(2000)}).strict().superRefine((v,ctx)=>{
 const ids=new Set<string>(),paths=new Set<string>(),visibility=new Set<string>();
 for(const [i,g]of v.groups.entries()){if(g.origin==='SOURCE_PHRASES'&&g.basisVersion===null)ctx.addIssue({code:'custom',path:['groups',i,'basisVersion'],message:'기본문구 제안의 고정 구성 버전이 필요합니다.'});if(ids.has(g.id))ctx.addIssue({code:'custom',path:['groups',i],message:'표시 묶음 ID가 중복되었습니다.'});ids.add(g.id);for(const item of g.items){const k=setPathKey(item.path);if(paths.has(k))ctx.addIssue({code:'custom',path:['groups',i],message:'같은 배치 경로를 여러 묶음에 연결할 수 없습니다.'});paths.add(k);}}
 for(const entry of v.visibility){const k=setPathKey(entry.path);if(visibility.has(k))ctx.addIssue({code:'custom',path:['visibility'],message:'표시 여부의 배치 경로가 중복되었습니다.'});visibility.add(k);}
});
export type CatalogDisplay=z.infer<typeof catalogDisplaySchema>;
export type DisplayGroup=z.infer<typeof displayGroupSchema>;
export interface DisplayLeaf {path:string[];name:string;phrase:string;entityId:string;version:number;participants:string;sourceHidden:boolean;sourceTitle:string;}
export function displayLeaves(nodes:SetCalculationNode[]):DisplayLeaf[]{
 const apps=effectiveSetApplications(nodes,{});
 return nodes.filter(n=>n.path.length>0&&n.content.composition==='SINGLE').map(n=>{
  let hidden=false,participants:unknown='INHERIT';for(let i=1;i<=n.path.length;i++){const prefix=n.path.slice(0,i),ancestor=nodes.find(p=>setPathKey(p.path)===setPathKey(prefix)),field=ancestor?.fields?.find(f=>f.fieldKey==='PARTICIPANTS'),a=apps[setPathKey(prefix)];if(field?.value!==undefined&&field.value!==null&&field.value!=='INHERIT'&&!(typeof field.value==='object'&&(field.value as {kind?:string}).kind==='INHERIT'))participants=field.value;hidden=hidden||!!a?.hidden;if(a?.participants!==undefined)participants=a.participants;}
  const parent=nodes.find(p=>setPathKey(p.path)===setPathKey(n.path.slice(0,-1)));
  const override=n.fields?.find(f=>f.fieldKey==='CUSTOMER_TEXT');const phrase=override?override.value:n.content.customerText;
  return {path:n.path,name:String(n.content.name??'명칭 미확인'),phrase:typeof phrase==='string'?phrase:'',entityId:n.entityId??'',version:n.version??1,participants:displayContentBasis({participants}),sourceHidden:hidden,sourceTitle:typeof parent?.content.customerText==='string'?parent.content.customerText:''};
 });
}
export function initialDisplay(leaves:DisplayLeaf[],version:number):CatalogDisplay{return {schemaVersion:1,groups:leaves.map((l,i)=>({id:`initial-${i}`,format:'INDIVIDUAL',title:'',items:[{path:l.path,text:l.phrase}],needsReview:false,origin:'SOURCE_PHRASES',basisVersion:version})),visibility:[]};}
export function displayHidden(display:CatalogDisplay,leaf:DisplayLeaf){return display.visibility.find(v=>setPathKey(v.path)===setPathKey(leaf.path))?.hidden??leaf.sourceHidden;}
export function displayIssues(display:CatalogDisplay,leaves:DisplayLeaf[]){
 const valid=new Set(leaves.map(l=>setPathKey(l.path))),linked=new Set(display.groups.flatMap(g=>g.items.map(i=>setPathKey(i.path))));
 return {missing:leaves.filter(l=>!linked.has(setPathKey(l.path))&&!displayHidden(display,l)),orphan:display.groups.flatMap(g=>g.items.filter(i=>!valid.has(setPathKey(i.path))).map(i=>({groupId:g.id,path:i.path}))),review:display.groups.filter(g=>g.needsReview),hidden:leaves.filter(l=>displayHidden(display,l)),linked:leaves.filter(l=>linked.has(setPathKey(l.path)))};
}
export interface DisplayPreviewGroup {id:string;format:DisplayGroup['format'];title:string;items:string[];}
export function displayPreview(display:CatalogDisplay,leaves:DisplayLeaf[],selectedId?:string|null):DisplayPreviewGroup[]{
 const map=new Map(leaves.map(l=>[setPathKey(l.path),l]));
 return display.groups.filter(g=>selectedId===undefined||g.id===selectedId).flatMap(g=>{
  // Quarantine changed links: preserve text for review without publishing stale facts.
  if(displayGroupProblem(g,leaves))return [];
  const visible=g.items.filter(i=>!displayHidden(display,map.get(setPathKey(i.path))!));if(!visible.length)return [];
  // A sentence cannot safely subtract a hidden activity by parsing its free text.
  if(g.format==='SENTENCE'&&visible.length!==g.items.length)return [];
  return [{id:g.id,format:g.format,title:g.format==='INDIVIDUAL'?'':g.title,items:g.format==='SENTENCE'?[]:visible.map(i=>i.text)}];
 });
}
export function regroupDisplay(display:CatalogDisplay,leaves:DisplayLeaf[],paths:string[][],id:string){
 const selected=new Set(paths.map(setPathKey));if(!selected.size)throw Error('표시로 묶을 요소 배치를 선택해주세요.');
 const indexes=leaves.flatMap((l,i)=>selected.has(setPathKey(l.path))?[i]:[]);
 if(indexes.length!==selected.size||indexes.at(-1)!-indexes[0]!+1!==indexes.length)throw Error('내부 흐름에서 이어진 요소 배치를 선택해주세요. 사이의 다른 일정을 이동하지 않습니다.');
 const picked=indexes.map(i=>leaves[i]!);if(new Set(picked.map(l=>l.participants)).size>1)throw Error('참여 범위가 다른 요소는 한 묶음으로 합치기 전에 관계를 확인해주세요.');
 const existing=display.groups.find(g=>g.items.length===selected.size&&g.items.every(i=>selected.has(setPathKey(i.path))));if(existing)return {display,selectedId:existing.id,moved:[] as string[]};
 const oldItems=new Map(display.groups.flatMap(g=>g.items.map(i=>[setPathKey(i.path),i.text]as const)));
 const touched=display.groups.filter(g=>g.items.some(i=>selected.has(setPathKey(i.path))));
 const newGroup:DisplayGroup={id,format:'TITLE_ITEMS',title:'',items:picked.map(l=>({path:l.path,text:oldItems.get(setPathKey(l.path))??l.phrase})),needsReview:false,origin:'MANUAL',basisVersion:null};
 const groups:DisplayGroup[]=[],retainedText=[...(display.retainedText??[])];let inserted=false;
 for(const g of display.groups){if(!touched.includes(g)){groups.push(g);continue;}if(!inserted){groups.push(newGroup);inserted=true;}const remaining=g.items.filter(i=>!selected.has(setPathKey(i.path)));if(remaining.length)groups.push({...g,items:remaining,needsReview:true});else if(g.title)retainedText.push(g.title);}
 if(!inserted)groups.push(newGroup);
 return {display:{...display,groups,retainedText},selectedId:id,moved:touched.map(g=>g.id)};
}
export function ungroupDisplay(display:CatalogDisplay,id:string):CatalogDisplay{const title=display.groups.find(g=>g.id===id)?.title;return {...display,retainedText:[...(display.retainedText??[]),...(title?[title]:[])],groups:display.groups.flatMap(g=>g.id!==id?[g]:g.items.map((i,index)=>({...g,id:`${id.slice(0,55)}-split-${index}`,format:'INDIVIDUAL' as const,title:'',items:[i],needsReview:false,origin:'MANUAL' as const})))};}
export function setDisplayVisibility(display:CatalogDisplay,paths:string[][],hidden:boolean):CatalogDisplay{const keys=new Set(paths.map(setPathKey));return {...display,visibility:[...display.visibility.filter(v=>!keys.has(setPathKey(v.path))),...paths.map(path=>({path,hidden}))]};}
export function sourcePhraseProposal(group:DisplayGroup,leaves:DisplayLeaf[],version:number):DisplayGroup{
 const selected=group.items.map(i=>leaves.find(l=>setPathKey(l.path)===setPathKey(i.path)));if(selected.some(l=>!l?.phrase.trim()))throw Error('연결 요소의 기본 고객 문구가 없습니다. 직접 편집하거나 기본 문구를 먼저 확인해주세요.');
 const values=selected as DisplayLeaf[],titles=new Set(values.map(l=>l.sourceTitle).filter(Boolean)),parent=setPathKey(values[0]!.path.slice(0,-1)),coversParent=values.every(l=>setPathKey(l.path.slice(0,-1))===parent)&&leaves.filter(l=>setPathKey(l.path.slice(0,-1))===parent).every(l=>values.some(v=>setPathKey(v.path)===setPathKey(l.path)));
 return {...group,title:group.format==='SENTENCE'?values.map(l=>l.phrase).join(' · '):coversParent&&titles.size===1?[...titles][0]!:group.title,items:values.map(l=>({path:l.path,text:l.phrase})),origin:'SOURCE_PHRASES',basisVersion:version};
}
export function displayGroupProblem(group:DisplayGroup,leaves:DisplayLeaf[]){
 const keys=new Set(group.items.map(i=>setPathKey(i.path))),indexes=leaves.flatMap((l,i)=>keys.has(setPathKey(l.path))?[i]:[]);
 if(indexes.length!==keys.size)return '현재 구성에서 사라진 연결이 있습니다.';
 if(indexes.at(-1)!-indexes[0]!+1!==indexes.length)return '구성이 바뀌어 연결 요소 사이에 다른 일정이 있습니다.';
 if(new Set(indexes.map(i=>leaves[i]!.participants)).size>1)return '연결 요소의 참여 범위가 다릅니다.';
 if(group.needsReview)return '연결 이동 뒤 남은 문구를 다시 확인해주세요.';
 return null;
}
export function displayContentBasis(content:Record<string,unknown>):string{
 function stable(v:unknown):unknown{if(Array.isArray(v))return v.map(stable);if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>[k,stable(x)]));return v;}
 const {...internal}=content;delete internal.customerDisplay;return JSON.stringify(stable(internal));
}

export function separateMissingDisplay(display:CatalogDisplay,leaves:DisplayLeaf[],id:string):CatalogDisplay{
 const valid=new Set(leaves.map(l=>setPathKey(l.path))),retainedText=[...(display.retainedText??[])];
 const groups=display.groups.flatMap(g=>{if(g.id!==id)return [g];const remaining=g.items.filter(i=>valid.has(setPathKey(i.path)));for(const i of g.items)if(!valid.has(setPathKey(i.path)))retainedText.push(i.text);if(!remaining.length){if(g.title)retainedText.push(g.title);return [];}return [{...g,items:remaining,needsReview:true}];});
 return {...display,groups,retainedText};
}

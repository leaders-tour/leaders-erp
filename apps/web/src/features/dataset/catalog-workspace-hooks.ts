import {gql,useLazyQuery,useMutation,useQuery}from'@apollo/client';
import{useRef,useState}from'react';import{useAuth}from'../auth/context';import type{CatalogSourceKind}from'./catalog-version-hooks';
export interface SourceSummary{kind:CatalogSourceKind;entityId:string;currentVersionNumber:number;revision:number;usageStatus:string;draftCompleteness:string;temporaryApproval:string;content:Record<string,unknown>;}
export interface CommandReceipt{id:string;requestId:string;operation:string;status:string;result:any;errorCode:string|null;errorMessage:string|null;}
export const SOURCE_INDEX=gql`query CatalogSourceIndex($kind:CatalogSourceKind!){catalogSourceIndex(kind:$kind){kind entityId currentVersionNumber revision usageStatus draftCompleteness temporaryApproval content}}`;
export const PREPARE_COMMAND=gql`mutation PrepareCatalogCommand($operation:String!,$payload:JSON!){prepareCatalogCommand(operation:$operation,payload:$payload){id operation payload basis expiresAt}}`;
export const EXECUTE_COMMAND=gql`mutation ExecuteCatalogCommand($input:CatalogExecuteInput!){executeCatalogCommand(input:$input){id requestId operation status result errorCode errorMessage retryOfId}}`;
export const RUN_JOB=gql`mutation RunCatalogJob($id:ID!,$requestId:ID!){runCatalogJob(id:$id,requestId:$requestId)}`;
export const GET_ROOT_USE=gql`query CatalogRootUse($id:ID!,$number:Int){catalogRootUse(id:$id,number:$number)}`;
export const GET_JOB=gql`query CatalogJob($id:ID!){catalogJob(id:$id)}`;
export const MIGRATION_REVIEW=gql`query CatalogMigrationReview{catalogMigrationReview}`;
export function useCatalogSourceIndex(kind:CatalogSourceKind){return useQuery<{catalogSourceIndex:SourceSummary[]}>(SOURCE_INDEX,{variables:{kind},fetchPolicy:'network-only'});}
function stable(value:unknown):string{if(Array.isArray(value))return '['+value.map(stable).join(',')+']';if(value&&typeof value==='object')return '{'+Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+stable(v)).join(',')+'}';return JSON.stringify(value);}
export function useCatalogWorkspaceCommands(){
 const {employee}=useAuth();const [prepare]=useMutation(PREPARE_COMMAND),[execute]=useMutation<{executeCatalogCommand:CommandReceipt}>(EXECUTE_COMMAND),[drive]=useMutation(RUN_JOB);
 const [readUse]=useLazyQuery(GET_ROOT_USE,{fetchPolicy:'network-only'}),[readJob]=useLazyQuery(GET_JOB,{fetchPolicy:'network-only'}),[readReview]=useLazyQuery(MIGRATION_REVIEW,{fetchPolicy:'network-only'});
 const [preview,setPreview]=useState<{id:string;operation:string;payload:Record<string,unknown>;basis:unknown}|null>(null);
 const [loading,setLoading]=useState(false),[message,setMessage]=useState<string|null>(null);const busy=useRef(false);const pendingMemory=useRef(new Map<string,{requestId:string;previewId?:string;retryOfId?:string}>());
 const signature=async(operation:string,payload:unknown)=>{const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(stable([operation,payload])));return `catalog.pending:${employee?.id??'unknown'}:`+Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');};
 async function plan(operation:string,payload:Record<string,unknown>){if(busy.current)return;busy.current=true;setLoading(true);setMessage(null);try{const result=await prepare({variables:{operation,payload}});setPreview(result.data.prepareCatalogCommand);return result.data.prepareCatalogCommand as NonNullable<typeof preview>;}catch(error){setMessage((error as Error).message);}finally{busy.current=false;setLoading(false);}}
 async function applyPrepared(previewToApply:typeof preview){const preview=previewToApply;if(!preview||busy.current)return null;busy.current=true;setLoading(true);setMessage(null);let storageKey='';
  try{
   storageKey=await signature(preview.operation,preview.payload);let pending:{requestId:string;previewId?:string;retryOfId?:string}|null=null;
   pending=pendingMemory.current.get(storageKey)??null;try{pending=JSON.parse(sessionStorage.getItem(storageKey)??'null')??pending;}catch{/* Keep the same request in memory when storage is unavailable. */}
   const input={requestId:pending?.requestId??crypto.randomUUID(),operation:preview.operation,payload:preview.payload,previewId:pending?.previewId??preview.id,...(pending?.retryOfId?{retryOfId:pending.retryOfId}:{})};
   const pendingInput={requestId:input.requestId,previewId:input.previewId,...(input.retryOfId?{retryOfId:input.retryOfId}:{})};pendingMemory.current.set(storageKey,pendingInput);try{sessionStorage.setItem(storageKey,JSON.stringify(pendingInput));}catch{/* No payload/PII is stored in the pending receipt key. */}
   const result=await execute({variables:{input}});const receipt=result.data!.executeCatalogCommand;
   if(receipt.status==='FAILED'){
    setMessage(receipt.errorMessage??'저장하지 못했습니다.');
    const retry={requestId:crypto.randomUUID(),retryOfId:receipt.id};pendingMemory.current.set(storageKey,retry);try{sessionStorage.setItem(storageKey,JSON.stringify(retry));}catch{}
   }else{setMessage(receipt.status==='UNCHANGED'?'변경 내용이 같아 새 버전을 만들지 않았습니다.':receipt.status==='CONDITION_SKIPPED'?'검토가 필요한 자료를 기록했습니다.':'저장했습니다.');setPreview(null);pendingMemory.current.delete(storageKey);try{sessionStorage.removeItem(storageKey);}catch{}}
   return receipt;
  }catch(error){setMessage('결과 확인이 필요합니다. 같은 미리보기로 재시도하면 동일 요청ID로 확인합니다. '+(error as Error).message);return null;}
  finally{busy.current=false;setLoading(false);}
 }
 async function runJob(id:string){if(busy.current)return null;busy.current=true;setLoading(true);try{const result=await drive({variables:{id,requestId:crypto.randomUUID()}});return result.data.runCatalogJob;}catch(error){setMessage((error as Error).message);return null;}finally{busy.current=false;setLoading(false);}}
 return {clearMessage:()=>setMessage(null),discardPreview:()=>{if(!busy.current)setPreview(null);},preview,loading,message,plan,apply:()=>applyPrepared(preview),applyPrepared,runJob,readUse,readJob,readReview};
}

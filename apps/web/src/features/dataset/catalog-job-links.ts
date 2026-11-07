import {bulkKinds} from '@tour/validation';
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
/** Keep CSV/source jobs out of the adoption editor, including the separate SET UI scope. */
export function catalogJobHref(operation:string,payload:Record<string,unknown>,id:string){
 const raw=record(payload.row).kind??record(payload.input).kind??payload.kind,parsed=bulkKinds.safeParse(raw),kind=parsed.success?parsed.data:'ELEMENT';
 if(operation.startsWith('FIELD_')||['TELEMETRY_JOB_CREATE','GPS_IMPORT','GPS_SAMPLE_PLACE','JOB_RESULT_RETRY'].includes(operation))return '/dataset/jobs?'+new URLSearchParams({jobId:id});
 if(operation.startsWith('COMPOSITION_'))return '/dataset/composition-import?'+new URLSearchParams({jobId:id});
 if(operation.startsWith('CSV_'))return '/dataset/import?'+new URLSearchParams({kind,jobId:id});
 if(operation.startsWith('BULK_'))return '/dataset/bulk?'+new URLSearchParams({kind,jobId:id});
 return '/dataset/adoption?'+new URLSearchParams({jobId:id});
}

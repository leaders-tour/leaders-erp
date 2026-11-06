import {z} from 'zod';
import {bulkKinds,bulkFields,type BulkKind} from './catalog-bulk';
export const CSV_VERSION='CSV1';
export const CSV_MAX_BYTES=200000;
export const csvFieldLabels:Record<string,string>={formatVersion:'양식 버전',kind:'원본 종류 코드',mode:'처리유형 NEW/UPDATE',id:'원본 ID',newKey:'임시 신규키',version:'기준 내용 버전',revision:'기준 관리 버전',name:'내부 명칭',customerText:'고객 기본문구',defaultPlaceId:'기본 장소 ID',type:'요소 유형 코드',action:'세부 행동 코드',durationMode:'시간 입력 방식',durationAmount:'시간 수치',durationUnit:'시간 단위 MIN/HOUR',durationRule:'시간 참조 규칙',durationFormula:'ERP 시간 수식 정의 JSON',country:'국가',placeType:'장소 유형 코드',otherTypeLabel:'기타 유형 이름',fromPlaceId:'출발 장소 ID',toPlaceId:'도착 장소 ID',dayCount:'전체 일수',nightCount:'숙박 수',distanceUnit:'거리 단위 KM',travelTimeUnit:'계획 시간 단위 HOUR',__IGNORE__:'가져오지 않음'};
const identity=['formatVersion','kind','mode','id','newKey','version','revision'];
export function csvFields(kind:BulkKind){const values=bulkFields[kind].map(f=>f.key).filter(k=>k!=='durationMinutes');return [...identity,...values,...({PLACE:['country','placeType','otherTypeLabel'],REGION:['country'],ROUTE:['fromPlaceId','toPlaceId','distanceUnit','travelTimeUnit'],ELEMENT:['type','action','defaultPlaceId','durationMode','durationAmount','durationUnit','durationRule','durationFormula'],SET:[],BLOCK:['dayCount'],JOURNEY:['dayCount','nightCount']}[kind])];}
export function csvEncode(value:unknown){let s=value==null?'':String(value);if(/^[=+\-@'\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
export function csvWrite(rows:unknown[][],delimiter=','){return '\uFEFF'+rows.map(r=>r.map(csvEncode).join(delimiter)).join('\r\n')+'\r\n';}
export function csvDecodeCell(s:string){return /^'[=+\-@'\t\r]/.test(s)?s.slice(1):s;}
/** Bounded RFC-style CSV records: quotes/delimiters/newlines are data, never executable expressions. */
export function parseCatalogCsv(text:string,delimiter= ','){
 if(new TextEncoder().encode(text).length>CSV_MAX_BYTES)throw Error('CSV는 200,000바이트 이하로 나눠주세요.');
 text=text.replace(/^\uFEFF/,'');if(text.includes('\uFFFD')||text.includes('\0'))throw Error('UTF-8 CSV로 다시 저장해주세요.');
 const rows:string[][]=[],lines:number[]=[];let row:string[]=[],cell='',quoted=false,closed=false,line=1,start=1;
 const pushCell=()=>{if(cell.length>2000)throw Error('셀은 2,000자 이하로 입력해주세요.');row.push(csvDecodeCell(cell));cell='';closed=false;if(row.length>64)throw Error('CSV 열은64개 이하입니다.');};
 const pushRow=()=>{pushCell();rows.push(row);lines.push(start);row=[];if(rows.length>121)throw Error('제목/안내를 포함해121개 레코드 이하로 나눠주세요.');};
 for(let i=0;i<text.length;i++){const c=text[i]!;if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else{cell+=c;if(c==='\r'||c==='\n'&&text[i-1]!=='\r')line++;}continue;}
  if(c===delimiter){pushCell();continue;}if(c==='\n'||c==='\r'){pushRow();if(c==='\r'&&text[i+1]==='\n')i++;line++;start=line;continue;}
  if(closed)throw Error(`${line}행: 닫힌 따옴표 뒤에는 구분자나 줄바꿈만 둘 수 있습니다.`);if(c==='"'){if(cell)throw Error(`${line}행: 셀 전체를 따옴표로 감싸주세요.`);quoted=true;}else cell+=c;
 }
 if(quoted)throw Error('닫히지 않은 따옴표가 있습니다.');if(cell||row.length||closed)pushRow();return {rows,lines};
}
export const csvImportSchema=z.object({kind:bulkKinds,formatVersion:z.literal(CSV_VERSION),filename:z.string().min(1).max(200),text:z.string().max(CSV_MAX_BYTES),originalText:z.string().max(CSV_MAX_BYTES).optional(),delimiter:z.enum([',',';','\t']).default(','),headerRow:z.number().int().min(1).max(20).default(1),mapping:z.array(z.string().max(80)).min(1).max(64),mode:z.enum(['MIXED','NEW','UPDATE']).default('MIXED'),excluded:z.array(z.number().int().positive()).max(100).default([]),clears:z.record(z.array(z.string().max(80)).max(20)).default({}),duplicateAccepted:z.array(z.number().int().positive()).max(100).default([]),modeChangeAccepted:z.array(z.number().int().positive()).max(100).default([]),reason:z.string().max(500).default('')}).strict();
export type CsvImportInput=z.infer<typeof csvImportSchema>;
export function csvMappedRows(input:CsvImportInput){const parsed=parseCatalogCsv(input.text,input.delimiter),header=parsed.rows[input.headerRow-1];if(!header||header.every(v=>!v.trim()))throw Error('제목 레코드를 확인해주세요.');if(header.some(v=>!v.trim())||new Set(header).size!==header.length)throw Error('열 제목은 비어 있거나 중복될 수 없습니다.');if(input.mapping.length!==header.length)throw Error('모든 파일 열의 연결 또는 가져오지 않음을 확인해주세요.');const fields=input.mapping.filter(f=>f!=='__IGNORE__');if(fields.some(f=>!csvFields(input.kind).includes(f))||new Set(fields).size!==fields.length)throw Error('미지원·중복 열 연결입니다. 계산 참고 열은 가져오지 않음으로 지정해주세요.');for(const key of ['formatVersion','kind','mode'])if(!fields.includes(key))throw Error(`${csvFieldLabels[key]} 열을 연결해주세요.`);
 return parsed.rows.slice(input.headerRow).map((cells,i)=>({rowNumber:input.headerRow+i+1,line:parsed.lines[input.headerRow+i]!,cells,values:Object.fromEntries(input.mapping.flatMap((key,n)=>key==='__IGNORE__'?[]:[[key,cells[n]??'']]))})).filter(r=>r.cells.some(c=>c!==''));
}

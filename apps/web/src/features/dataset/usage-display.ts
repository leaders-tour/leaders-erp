import {ELEMENT_ACTION_TYPES, ELEMENT_FIELDS, POSITION_MODES, type UsageValue} from '@tour/validation';

const fields = new Map(ELEMENT_FIELDS.map(field => [field.key, field]));
const typeNames = new Map(Object.entries(ELEMENT_ACTION_TYPES).map(([key, type]) => [key, type.label]));
const actionNames = new Map(Object.values(ELEMENT_ACTION_TYPES).flatMap(type => Object.entries(type.actions)));
const captions: Record<string,string> = {
  durationText:'시간 설명', customerText:'고객 문구', name:'이름',
  'elementDefinition.type':'활동 종류', 'elementDefinition.action':'세부 활동',
  'elementDefinition.note':'직원 메모', elementReferenceEvidence:'참조 근거',
  '배치.실행 소요시간':'이 배치 실행시간 (분)',
};
const timeUnits: Record<string,string> = {MIN:'분', HOUR:'시간'};
const parts: Record<string,string> = {amount:'수치',unit:'단위',mode:'입력 방식',rule:'참조 기준',id:'ID'};

export const positionModeLabels = { ...POSITION_MODES, DEFERRED: '나중에 결정' };

function elementField(path:string) {
  const [root,group,key,part] = path.split('.');
  return {field:root==='elementDefinition' && group==='fields' && key ? fields.get(key) : undefined, part};
}

export function usageFieldLabel(path:string) {
  const {field,part} = elementField(path);
  if (field) return part ? field.label+' · '+(parts[part] ?? path.split('.').slice(3).join('.')) : field.label;
  return captions[path] ?? path;
}

export function usageDisplayValue(path:string, input:UsageValue):string {
  if (!input.present) return '미정·미등록';
  const v = input.value;
  if (v === null) return '값 비움';
  if (v === '') return '빈 문구';
  const {field,part} = elementField(path);
  if (typeof v === 'string') {
    if (path === 'elementDefinition.type') return typeNames.get(v) ?? v;
    if (path === 'elementDefinition.action') return actionNames.get(v) ?? v;
    if (part === 'unit') return field?.units?.[v] ?? v;
    if (part === 'rule') return field?.rules?.[v] ?? v;
    if (part === 'mode' && field?.kind === 'position') return positionModeLabels[v as keyof typeof POSITION_MODES] ?? v;
    if (!part && field?.kind === 'external') return v === 'UNINTEGRATED' ? '미연동 · 기준정보 없음' : v === 'DEFERRED' ? '배치 후 결정' : v;
    return (!part && field?.options?.[v]) || v;
  }
  if (Array.isArray(v) && field?.kind === 'multi') return v.map(key => field.options?.[String(key)] ?? String(key)).join(', ') || '선택 없음';
  if (typeof v === 'object') {
    if (!part && field?.kind === 'position' && 'mode' in v && typeof v.mode === 'string' && Object.hasOwn(positionModeLabels, v.mode)) {
      const label = positionModeLabels[v.mode as keyof typeof POSITION_MODES];
      return 'id' in v && typeof v.id === 'string' && v.id ? `${label} · ${v.id}` : label;
    }
    if (path === 'elementReferenceEvidence' && Object.keys(v).length === 0) return '연결된 참조 없음';
    const q = v as {mode?:string;amount?:number;unit?:string};
    if (q.mode === 'FIXED' && typeof q.amount === 'number') return [q.amount, q.unit && (field?.units?.[q.unit] ?? timeUnits[q.unit] ?? q.unit)].filter(x=>x!==undefined).join(' ');
    return JSON.stringify(v);
  }
  return String(v);
}

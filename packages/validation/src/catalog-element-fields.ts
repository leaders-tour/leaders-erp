import {elementOperationsSchema,operationDefinitionIssues} from './catalog-operations';
import {formulaFieldCycles} from './catalog-formula';
import { z } from 'zod';
import {elementQuantitySchema,evaluateCatalogQuantity} from './catalog-value';
export {elementQuantitySchema} from './catalog-value';
import type { ElementActionType } from './catalog-element-definition';
export type ElementFields = Record<string, unknown>;
export interface ElementField {
  key: string; label: string; section: 'location' | 'specific' | 'conditions';
  kind: 'choice' | 'multi' | 'quantity' | 'position' | 'reference' | 'external' | 'clock' | 'limits' | 'resources' | 'operations';
  types?: ElementActionType[]; options?: Record<string, string>; units?: Record<string, string>;
  target?: 'PLACE' | 'REGION' | 'ROUTE' | 'ACCOMMODATION' | 'ROOM_OPTION';
  rules?: Record<string, string>; when?: { field: string; values: string[] }; actions?: string[];
  integer?: boolean; min?: number; hint?: string;
}
const all = (key: string, label: string, kind: ElementField['kind'], extra: Partial<ElementField> = {}): ElementField => ({ key, label, kind, section: 'specific', ...extra });
const choice = (key: string, label: string, types: ElementActionType[] | undefined, options: Record<string, string>, extra: Partial<ElementField> = {}) => all(key, label, 'choice', { types, options, ...extra });
const quantity = (key: string, label: string, types: ElementActionType[] | undefined, units: Record<string, string>, extra: Partial<ElementField> = {}) => all(key, label, 'quantity', { types, units, ...extra });
const ref = (key: string, label: string, target: ElementField['target'], types?: ElementActionType[], extra: Partial<ElementField> = {}) => all(key, label, 'reference', { types, target, ...extra });
const external = (key: string, label: string, types: ElementActionType[], extra: Partial<ElementField> = {}) => all(key, label, 'external', { types, hint: '아직 연결된 기준정보가 없습니다. 실제 업체·요금·상품을 임의로 만들지 않습니다.', ...extra });
const yesNo = { UNKNOWN: '미확인', YES: '필요', NO: '불필요', DEFERRED: '배치 후 결정' };
const minute = { MIN: '분', HOUR: '시간' }, distance = { KM: 'km', M: 'm' };
const transport = { VEHICLE: '차량', TRAIN: '열차', FLIGHT: '항공', VESSEL: '선박' };
export const POSITION_MODES = { UNSET: '미설정', DEFERRED: '배치 후 결정', FIXED: '고정 장소', PREVIOUS_END: '연결된 이전 일정의 종료 장소', NEXT_START: '연결된 다음 일정의 시작 장소', MOVEMENT_START: '연결 이동의 출발 장소', MOVEMENT_END: '연결 이동의 도착 장소', OVERNIGHT: '연결 숙박의 장소', ROUTE_START: '등록 경로의 출발 장소', ROUTE_END: '등록 경로의 도착 장소', SAME_START: '시작 장소와 같음', REGION: '허용 지역·권역' };
export const ELEMENT_FIELDS: ElementField[] = [
  all('operations','운영조건','operations',{section:'conditions'}),
  all('startLocation', '시작 위치', 'position', { section: 'location' }),
  all('endLocation', '종료 위치', 'position', { section: 'location' }),
  choice('countryRule', '국가 기준', undefined, { AUTO: '장소에서 자동 확인', PLACE: '고정 장소의 국가 참조', REGION: '지역·권역 조건의 국가 참조', DEFERRED: '배치 후 결정' }, { section: 'location' }),
  ref('regionCondition', '지역·권역 조건', 'REGION', undefined, { section: 'location', hint: '장소에서 가져온 국가·지역과 별도로 원본의 선택 조건을 지정합니다.' }),
  ref('parentDestination', '상위 목적지', 'PLACE', undefined, { section: 'location' }),
  choice('timezoneRule', '기본 시간대', undefined, { AUTO: '장소에서 자동 확인', PLACE: '선택 장소의 현지 시간대', ULAANBAATAR: 'Asia/Ulaanbaatar', HOVD: 'Asia/Hovd', SEOUL: 'Asia/Seoul', UTC: 'UTC', DEFERRED: '배치 후 결정' }, { section: 'location' }),
  quantity('duration', '예상 소요시간', undefined, minute, { rules: { ROUTE_DURATION: '연결 경로의 소요시간', CONNECTED_END: '연결 일정의 종료조건' }, section: 'location' }),
  quantity('distance', '예상 거리', ['MOVEMENT', 'EXPERIENCE', 'SIGHTSEEING'], distance, { rules: { ROUTE_DISTANCE: '연결 경로의 거리' }, when: { field: 'locationShape', values: ['PATH'] }, section: 'location' }),
  choice('counterpartRole', '미팅 상대 역할', ['MEETING'], { GUIDE: '가이드', DRIVER: '기사', LOCAL_STAFF: '현지 담당자' }),
  all('meetingTasks', '필요한 진행 항목', 'multi', { types: ['MEETING'], options: { HEADCOUNT: '인원 확인', ORIENTATION: '안내' } }),
  choice('transport', '교통수단', ['BOARDING'], transport),
  all('boardingSupport', '승하차 지원', 'multi', { types: ['BOARDING'], options: { LUGGAGE: '수하물 적재', MOBILITY: '이동 지원' } }),
  choice('routeMode', '경로 선택 방식', ['MOVEMENT', 'EXPERIENCE'], { DEFERRED: '배치 후 결정', REGISTERED: '등록 경로', MATCH: '위치·수단·조건에 맞는 경로 참조' }, { when: { field: 'locationShape', values: ['PATH'] } }),
  ref('routeId', '등록 경로', 'ROUTE', ['MOVEMENT', 'EXPERIENCE'], { when: { field: 'routeMode', values: ['REGISTERED'] } }),
  external('vehicleClass', '차종 기준', ['MOVEMENT'], { actions: ['VEHICLE'] }),
  quantity('vehicleCount', '차량 수', ['MOVEMENT'], { VEHICLE: '대' }, { integer: true, actions: ['VEHICLE'] }),
  quantity('fuelEfficiency', '연비', ['MOVEMENT'], { KM_PER_L: 'km/L', L_PER_100KM: 'L/100km' }, { actions: ['VEHICLE'] }),
  choice('fuelType', '유종', ['MOVEMENT'], { GASOLINE: '휘발유', DIESEL: '경유', LPG: 'LPG', ELECTRIC: '전기' }, { actions: ['VEHICLE'] }),
  quantity('fuelCost', '유류비', ['MOVEMENT'], { MNT:'MNT',USD:'USD',KRW:'KRW' }, {actions:['VEHICLE'],section:'conditions',hint:'유류비 규칙 예시입니다. 차량 계약에 포함된 원가와 중복 합산하지 않습니다.'}),
  quantity('fuelUnitPrice', '유류 단가', ['MOVEMENT'], { MNT_PER_L: 'MNT/L', USD_PER_L: 'USD/L' }, { actions: ['VEHICLE'], hint: '수식에 필요한 경우만 설정하며 유류비 포함 여부는 별도로 확인합니다.' }),
  external('scheduledService', '운행편 기준', ['MOVEMENT'], { actions: ['TRAIN', 'FLIGHT', 'VESSEL'] }),
  external('serviceClass', '운행편 등급·좌석 조건', ['MOVEMENT'], { actions: ['TRAIN', 'FLIGHT', 'VESSEL'] }),
  quantity('departureDay', '출발 상대 일차', ['MOVEMENT'], { DAY: '일' }, { actions: ['TRAIN', 'FLIGHT', 'VESSEL'], integer: true, min: -30 }),
  all('departureClock', '출발 현지 예정시각', 'clock', { types: ['MOVEMENT'], actions: ['TRAIN', 'FLIGHT', 'VESSEL'] }),
  quantity('arrivalDay', '도착 상대 일차', ['MOVEMENT'], { DAY: '일' }, { actions: ['TRAIN', 'FLIGHT', 'VESSEL'], integer: true, min: -30 }),
  choice('departureTimezone', '출발 시각 시간대', ['MOVEMENT'], { PLACE: '출발 장소 기준', ULAANBAATAR: 'Asia/Ulaanbaatar', HOVD: 'Asia/Hovd', SEOUL: 'Asia/Seoul', UTC: 'UTC', DEFERRED: '배치 후 결정' }, { actions: ['TRAIN', 'FLIGHT', 'VESSEL'] }),
  choice('arrivalTimezone', '도착 시각 시간대', ['MOVEMENT'], { PLACE: '도착 장소 기준', ULAANBAATAR: 'Asia/Ulaanbaatar', HOVD: 'Asia/Hovd', SEOUL: 'Asia/Seoul', UTC: 'UTC', DEFERRED: '배치 후 결정' }, { actions: ['TRAIN', 'FLIGHT', 'VESSEL'] }),
  all('arrivalClock', '도착 현지 예정시각', 'clock', { types: ['MOVEMENT'], actions: ['TRAIN', 'FLIGHT', 'VESSEL'] }),
  all('movementCosts', '필요한 비용 항목', 'multi', { types: ['MOVEMENT'], options: { FUEL: '유류비', RENTAL: '차량비', TOLL: '통행료', TICKET: '승차권' } }),
  choice('mealStyle', '제공 형태', ['MEAL'], { LOCAL: '현지식', CAMP: '캠프식', SPECIAL: '특식', PACKED: '도시락', CUSTOMER_CHOICE: '고객 자율 선택' }),
  choice('mealExecution', '식사 진행 방식', ['MEAL'], { INDEPENDENT: '독립 진행', ON_BOARD: '차내에서 이동과 동시', STOP: '이동 도중 정차', AFTER_ARRIVAL: '도착 후' }, { hint: '실제 연결 이동·참여자는 배치에서 지정합니다. 시간 겹침만으로 관계를 만들지 않습니다.' }),
  external('menu', '등록 메뉴', ['MEAL']), external('diet', '식단 조건', ['MEAL']), external('mealProvider', '식사 제공처', ['MEAL']), external('mealTariff', '식사 단가표', ['MEAL']),
  all('entrance', '입구', 'position', { types: ['SIGHTSEEING'] }), all('exit', '출구', 'position', { types: ['SIGHTSEEING'] }),
  choice('ticketRequired', '입장권 필요', ['SIGHTSEEING'], yesNo), external('ticketType', '권종·단가', ['SIGHTSEEING'], { when: { field: 'ticketRequired', values: ['YES'] } }),
  choice('guideLanguage', '해설 언어', ['SIGHTSEEING'], { KO: '한국어', EN: '영어', MN: '몽골어', RU: '러시아어', ZH: '중국어' }, { actions: ['GUIDED'] }),
  choice('guideRole', '해설 역할', ['SIGHTSEEING'], { GUIDE: '가이드', LOCAL_GUIDE: '현지 해설사' }, { actions: ['GUIDED'] }),
  all('admissionClosing', '입장 마감 현지시각', 'clock', { types: ['SIGHTSEEING'] }),
  choice('locationShape', '진행 위치 형태', ['EXPERIENCE', 'SIGHTSEEING'], { FIXED: '고정 장소', PATH: '경로형' }),
  external('experienceProvider', '체험 제공 업체', ['EXPERIENCE']), external('experienceProduct', '상품·코스', ['EXPERIENCE']),
  all('participationLimits', '참여 제한조건', 'limits', { types: ['EXPERIENCE'] }),
  choice('sessionMode', '회차·체험량 방식', ['EXPERIENCE'], { SINGLE: '단일 진행', ROTATION: '회차형', QUANTITY: '수량형' }),
  quantity('capacity', '동시 참여 정원', ['EXPERIENCE'], { PERSON: '명' }, { integer: true, when: { field: 'sessionMode', values: ['ROTATION'] } }),
  quantity('sessionDuration', '회차 소요시간', ['EXPERIENCE'], minute, { when: { field: 'sessionMode', values: ['ROTATION'] } }),
  quantity('experienceAmount', '체험량', ['EXPERIENCE'], { COUNT: '회', KM: 'km' }, { when: { field: 'sessionMode', values: ['QUANTITY'] } }),
  all('timeIncluded', '기본 시간에 포함된 진행', 'multi', { types: ['EXPERIENCE'], options: { BRIEFING: '브리핑', PREPARATION: '준비', WAIT: '대기', ACTIVITY: '본 체험' } }),
  all('stopConditions', '중단 조건', 'multi', { types: ['EXPERIENCE'], options: { WEATHER: '기상 조건', SAFETY: '안전 조건', CAPACITY: '정원 조건' } }),
  choice('lodgingMode', '숙소 선택 방식', ['LODGING_PROCEDURE', 'OVERNIGHT'], { FIXED: '고정 숙소', LINKED: '연결 숙박 참조', CONDITIONS: '지역·등급 등 조건 선택', DEFERRED: '배치 후 결정' }),
  ref('accommodationId', '숙소 원본', 'ACCOMMODATION', ['LODGING_PROCEDURE', 'OVERNIGHT'], { when: { field: 'lodgingMode', values: ['FIXED'] } }),
  choice('procedureTime', '수속 가능 시각 기준', ['LODGING_PROCEDURE'], { ACCOMMODATION: '숙소 원본 조건 참조', DEFERRED: '배치 후 결정' }),
  choice('earlyProcedure', '조기 수속', ['LODGING_PROCEDURE'], { UNKNOWN: '미확인', YES: '가능', NO: '불가', REFERENCE: '숙소 조건 참조' }),
  choice('lateProcedure', '늦은 수속', ['LODGING_PROCEDURE'], { UNKNOWN: '미확인', YES: '가능', NO: '불가', REFERENCE: '숙소 조건 참조' }),
  external('procedureFee', '예외 수속 추가요금 규칙', ['LODGING_PROCEDURE']),
  choice('lodgingLevel', '숙소 등급 조건', ['OVERNIGHT'], { LV2: '2등급', LV3: '3등급', LV4: '4등급', LV5: '5등급' }, { when: { field: 'lodgingMode', values: ['CONDITIONS'] } }),
  ref('roomOptionId', '객실 조건', 'ROOM_OPTION', ['OVERNIGHT'], { when: { field: 'lodgingMode', values: ['FIXED'] } }),
  quantity('roomCapacity', '객실 수용인원 조건', ['OVERNIGHT'], { PERSON: '명' }, { integer: true }),
  choice('bathroom', '욕실 조건', ['OVERNIGHT'], { PRIVATE: '개별 욕실', SHARED: '공용 욕실', DEFERRED: '배치 후 결정' }),
  quantity('stayStartDay', '이용 시작 상대 일차', ['OVERNIGHT'], { DAY: '일' }, { integer: true, min: -30, when: { field: 'stayBoundary', values: ['RELATIVE'] } }), all('stayStartClock', '이용 시작 현지시각', 'clock', { types: ['OVERNIGHT'], when: { field: 'stayBoundary', values: ['RELATIVE'] } }),
  quantity('stayEndDay', '이용 종료 상대 일차', ['OVERNIGHT'], { DAY: '일' }, { integer: true, min: -30, when: { field: 'stayBoundary', values: ['RELATIVE'] } }), all('stayEndClock', '이용 종료 현지시각', 'clock', { types: ['OVERNIGHT'], when: { field: 'stayBoundary', values: ['RELATIVE'] } }),
  choice('stayBoundary', '숙박 구간 연결 기준', ['OVERNIGHT'], { RELATIVE: '상대 일차·현지시각', LINKED: '연결 수속·출발 일정 참조', DEFERRED: '배치 후 결정' }),
  choice('billingBasis', '과금 기준', ['OVERNIGHT'], { NIGHT: '박당', ROOM: '객실당', PERSON: '인당', SHORT_USE: '단기 이용', REFERENCE: '숙소 요금 규칙 참조', DEFERRED: '배치 후 결정' }),
  quantity('nights', '과금 박수', ['OVERNIGHT'], { NIGHT: '박' }, { integer: true }), quantity('rooms', '객실 수', ['OVERNIGHT'], { ROOM: '객실' }, { integer: true }), quantity('guests', '투숙 인원', ['OVERNIGHT'], { PERSON: '명' }, { integer: true }),
  all('includedServices', '포함 서비스', 'multi', { types: ['OVERNIGHT'], options: { BREAKFAST: '조식', DINNER: '석식', FACILITIES: '시설 이용' } }), external('lodgingTariff', '시즌·객실별 요금 규칙', ['OVERNIGHT']),
  choice('fatigueAggregation', '활동시간·피로도 집계', ['OVERNIGHT'], { EXCLUDED: '집계 제외', RULE: '별도 집계 규칙 참조', DEFERRED: '배치 후 결정' }),
  choice('endMode', '종료 방식', ['FREE_REST', 'WAITING'], { DURATION: '예상 소요시간', CLOCK: '지정 현지시각', CONNECTED: '연결 재집결·준비·도착 시점' }),
  all('endClock', '종료 현지시각', 'clock', { types: ['FREE_REST', 'WAITING'], when: { field: 'endMode', values: ['CLOCK'] } }),
  choice('rejoinRequired', '재집결 필요', ['FREE_REST'], yesNo), all('rejoinLocation', '재집결 장소', 'position', { types: ['FREE_REST'], when: { field: 'rejoinRequired', values: ['YES'] } }),
  quantity('delayThreshold', '예상 초과 확인 기준', ['WAITING'], minute),
  choice('reservationRequired', '예약 필요', undefined, yesNo, { section: 'conditions' }),
  all('resources', '필요 장비·진행 인력·지원 자원', 'resources', { section: 'conditions' }),
  choice('provision', '회사 제공 의무', undefined, { PROVIDED: '회사 제공', NOT_PROVIDED: '회사 미제공', DEFERRED: '배치 후 결정' }, { section: 'conditions' }),
  choice('customerCharge', '고객 비용 포함 처리', undefined, { INCLUDED: '기본 견적 포함', EXTRA: '별도 청구', DIRECT: '고객 직접 결제', NONE: '청구 없음', DEFERRED: '배치 후 결정' }, { section: 'conditions' }),
  choice('costMode', '원가 결정 방식', undefined, { ITEMIZED:'원가 항목별 처리', NONE: '원가 없음', DEFERRED: '미정', REFERENCE: '단가 참조', FORMULA: '계산 규칙' }, { section: 'conditions', hint: '제공 의무·고객 청구와 독립된 원가의 입력 방식입니다. 금액·수식은 비용 규칙에서 별도로 설정합니다.' }),
];
/** Placeholder integrations are retained as historical data, not editable requirements. */
export function isUnintegratedElementField(key:string){return ELEMENT_FIELDS.some(field=>field.key===key&&field.kind==='external');}
export function applicableElementFields(type: string, action: string, fields: ElementFields) {
  return ELEMENT_FIELDS.filter(field => (!field.types || field.types.includes(type as ElementActionType)) && (!field.actions || field.actions.includes(action)) && (!field.when || field.key === 'distance' && type === 'MOVEMENT' || field.key === 'routeMode' && type === 'MOVEMENT' || field.when.values.includes(String(fields[field.when.field] ?? ''))));
}
export function pruneElementFields(type: string, action: string, fields: ElementFields) {
  let current = { ...fields };
  for (let i = 0;i <= ELEMENT_FIELDS.length;i++) {
    const allowed = new Set(applicableElementFields(type, action, current).map(field => field.key));
    const next = Object.fromEntries(Object.entries(current).filter(([key]) => (allowed.has(key)||isUnintegratedElementField(key))));
    if (Object.keys(next).length === Object.keys(current).length) return next;
    current = next;
  }
  return current;
}
const id=z.string().min(1).max(191);
const position = z.object({ mode: z.enum(['UNSET', 'DEFERRED', 'FIXED', 'PREVIOUS_END', 'NEXT_START', 'MOVEMENT_START', 'MOVEMENT_END', 'OVERNIGHT', 'ROUTE_START', 'ROUTE_END', 'SAME_START', 'REGION']), id: id.optional() }).strict().superRefine((v, ctx) => {
  if (['FIXED', 'REGION'].includes(v.mode) ? !v.id : v.id !== undefined) ctx.addIssue({ code: 'custom', path: ['id'], message: '고정 위치·허용 지역의 참조 대상을 확인해주세요.' });
});
const limit = z.object({ metric: z.enum(['AGE', 'HEIGHT', 'WEIGHT']), operator: z.enum(['MIN', 'MAX']), amount: z.number().finite().nonnegative(), unit: z.enum(['YEAR', 'CM', 'KG']) }).strict();
const resources = z.array(z.object({ kind: z.enum(['GUIDE', 'DRIVER', 'INSTRUCTOR', 'VEHICLE', 'ATV', 'HELMET', 'HORSE', 'CAMEL', 'BOAT']), quantity: elementQuantitySchema }).strict()).max(20);
export function elementFieldIssues(type: string, action: string, fields: ElementFields) {
  const issues: Array<{ key: string; message: string }> = [], allowed = new Map(applicableElementFields(type, action, fields).map(field => [field.key, field]));
  const issue = (key: string, message: string) => issues.push({ key, message });
  for (const [key, value] of Object.entries(fields)) {
    const field = allowed.get(key)??ELEMENT_FIELDS.find(f=>f.key===key&&f.kind==='external'); if (!field) { issue(key, '현재 유형·조건에 해당하지 않는 항목입니다.'); continue; }
    let schema: z.ZodTypeAny;
    switch (field.kind) {
      case 'choice': schema = z.string().refine(v => Object.hasOwn(field.options ?? {}, v)); break;
      case 'multi': schema = z.array(z.string().refine(v => Object.hasOwn(field.options ?? {}, v))).max(30).refine(v => new Set(v).size === v.length); break;
      case 'quantity': schema = elementQuantitySchema; break;
      case 'position': schema = position; break;
      case 'reference': schema = id; break;
      case 'external': schema = z.enum(['DEFERRED', 'UNINTEGRATED']); break;
      case 'clock': schema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/); break;
      case 'limits': schema = z.array(limit).max(6); break;
      case 'resources': schema = resources; break;
      case 'operations': schema=elementOperationsSchema;break;
    }
    const parsed = schema.safeParse(value); if (!parsed.success) { issue(key, `${field.label}의 자료형·선택값을 확인해주세요.`); continue; }
    if(field.kind==='operations')for(const message of operationDefinitionIssues(value,fields))issue(key,message);
    if (field.kind === 'quantity') {
      const q = value as z.infer<typeof elementQuantitySchema>;
      const evaluated=evaluateCatalogQuantity(q,{units:field.units??{},rules:field.rules,min:field.min,integer:field.integer});
      if(evaluated.state==='CALCULATION_ERROR')issue(key,evaluated.message);
      if(q.mode==='FIXED'&&q.amount===undefined)issue(key,'고정 수치가 비어 있으면 null로 구분해주세요.');
      if(q.mode==='FORMULA'&&(!q.unit||!Object.hasOwn(field.units??{},q.unit)||q.amount!==undefined||q.rule!==undefined))issue(key,'수식 출력 단위와 입력 방식을 확인해주세요.');
    }
    if (field.key === 'startLocation' && (value as { mode?: string }).mode === 'SAME_START') issue(key, '시작 위치는 자기 자신을 참조할 수 없습니다.');
    if (field.kind === 'limits') {
      const rows = value as z.infer<typeof limit>[]; const keys = new Set<string>();
      for (const row of rows) { const k = `${row.metric}:${row.operator}`; if (keys.has(k) || row.unit !== ({ AGE: 'YEAR', HEIGHT: 'CM', WEIGHT: 'KG' } as const)[row.metric]) issue(key, '중복 제한조건 또는 잘못된 단위입니다.'); keys.add(k); }
      for (const metric of ['AGE', 'HEIGHT', 'WEIGHT']) { const min = rows.find(row => row.metric === metric && row.operator === 'MIN'), max = rows.find(row => row.metric === metric && row.operator === 'MAX'); if (min && max && min.amount > max.amount) issue(key, '최소 제한이 최대 제한보다 큽니다.'); }
    }
    if (field.kind === 'resources') {
      const rows = value as z.infer<typeof resources>; if (new Set(rows.map(row => row.kind)).size !== rows.length) issue(key, '같은 자원을 중복 입력할 수 없습니다.');
      for(const row of rows){const result=evaluateCatalogQuantity(row.quantity,{units:{COUNT:'개수'},rules:{PARTICIPANT_COUNT:'참여 인원'},integer:true});if(result.state==='CALCULATION_ERROR')issue(key,result.message);if(row.quantity.mode==='FIXED'&&row.quantity.amount!=null&&row.quantity.amount>100000)issue(key,'자원 수량 범위를 초과했습니다.');}

    }
  }
  if (fields.lodgingMode === 'LINKED' && type === 'OVERNIGHT') issue('lodgingMode', '숙박 원본은 다른 숙박 원본을 자기 조건으로 참조하지 않습니다.');
  if (fields.lodgingMode === 'CONDITIONS' && type === 'LODGING_PROCEDURE') issue('lodgingMode', '숙소 수속은 고정 숙소·연결 숙박·배치 후 결정 중 선택해주세요.');
  issues.push(...formulaFieldCycles(fields));
  return issues;
}
export function elementReferenceSelections(fields: ElementFields) {
  const result: Array<{ fieldPath: string; kind: NonNullable<ElementField['target']>; id: string }> = [];
  for (const field of ELEMENT_FIELDS) {
const value = fields[field.key]; if (field.kind === 'reference' && typeof value === 'string') result.push({ fieldPath: `elementDefinition.fields.${field.key}`, kind: field.target!, id: value });
    if (field.kind === 'position' && value && typeof value === 'object') { const p = value as { mode?: string; id?: string }; if (p.id && ['FIXED', 'REGION'].includes(p.mode ?? '')) result.push({ fieldPath: `elementDefinition.fields.${field.key}`, kind: p.mode === 'REGION' ? 'REGION' : 'PLACE', id: p.id }); }
}
  return result;
}

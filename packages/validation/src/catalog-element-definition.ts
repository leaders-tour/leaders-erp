import { z } from 'zod';
import {elementFieldIssues} from './catalog-element-fields';

/** Stable action codes; composition (SINGLE/SET) is deliberately independent. */
export const ELEMENT_ACTION_TYPES = {
  MEETING: { label: '미팅', actions: { START: '여행 시작 미팅', REJOIN: '재합류 미팅', END: '종료 미팅' } },
  BOARDING: { label: '승하차', actions: { BOARD: '탑승', ALIGHT: '하차' } },
  MOVEMENT: { label: '이동', actions: { VEHICLE: '차량', TRAIN: '열차', FLIGHT: '항공', WALK: '도보', VESSEL: '선박' } },
  MEAL: { label: '식사', actions: { BREAKFAST: '아침', LUNCH: '점심', DINNER: '저녁', SNACK: '간식' } },
  SIGHTSEEING: { label: '관람', actions: { FREE: '자유관람', GUIDED: '해설관람' } },
  EXPERIENCE: { label: '체험', actions: { ATV: 'ATV', CAMEL: '낙타', SAND_SLIDE: '모래썰매', HORSE: '승마', BOAT: '보트', HOT_SPRING: '온천', TREKKING: '트레킹' } },
  LODGING_PROCEDURE: { label: '숙소 수속', actions: { CHECK_IN: '체크인', CHECK_OUT: '체크아웃' } },
  OVERNIGHT: { label: '숙박', actions: { STAY: '숙박' } },
  FREE_REST: { label: '자유시간·휴식', actions: { FREE_TIME: '자유시간', REST: '휴식' } },
  WAITING: { label: '대기', actions: { IMMIGRATION: '입국 절차', GROUP_REJOIN: '다른 조 합류', CONNECTION: '환승', DEPARTURE: '운행 출발', OPENING: '운영 시작' } },
} as const;
export type ElementActionType = keyof typeof ELEMENT_ACTION_TYPES;
export const elementActionTypeSchema = z.enum(['MEETING', 'BOARDING', 'MOVEMENT', 'MEAL', 'SIGHTSEEING', 'EXPERIENCE', 'LODGING_PROCEDURE', 'OVERNIGHT', 'FREE_REST', 'WAITING']);
export const catalogElementDefinitionSchema = z.object({
  schemaVersion: z.literal(1), type: elementActionTypeSchema,
  action: z.string().min(1).max(40), participation: z.literal('INHERIT'),
  note: z.string().max(2000),
  fields:z.record(z.unknown()).optional(),
}).strict().superRefine((value, ctx) => {
  for(const issue of elementFieldIssues(value.type,value.action,value.fields??{}))ctx.addIssue({code:'custom',path:['fields',issue.key],message:issue.message});
  if (!Object.hasOwn(ELEMENT_ACTION_TYPES[value.type].actions, value.action)) ctx.addIssue({ code: 'custom', path: ['action'], message: '해당 유형의 세부 행동 하나를 선택해주세요.' });
});
export type CatalogElementDefinition = z.infer<typeof catalogElementDefinitionSchema>;
export const catalogElementSaveSchema = z.object({
  kind: z.literal('ELEMENT'), entityId: z.string().min(1).max(191).nullable(), expectedVersionNumber: z.number().int().positive().nullable(),
  reason: z.string().trim().min(1).max(500),
  values: z.object({
name: z.string().trim().min(1).max(120), customerText: z.string().max(500).nullable(),
    defaultPlaceId: z.string().min(1).max(191).nullable(), definition: catalogElementDefinitionSchema
}).strict(),
}).strict();

/** A suggestion is not a conversion: legacy TRANSFER/MIXED are ambiguous. Never parse names. */
export function legacyElementTypeSuggestion(kind: string): ElementActionType | null {
  return kind === 'MEETING' || kind === 'MEAL' || kind === 'EXPERIENCE' ? kind : null;
}
